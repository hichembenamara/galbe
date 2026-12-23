// Transaction sur les bases locales et les objets Galbe. Aucun accès aux fichiers.
function construireScene(scene,req){
  const refus=msg=>{throw Error('Construction refusée — '+msg)};
  const objet=o=>o&&Object.prototype.toString.call(o)==='[object Object]';
  const champs=(o,noms,quoi)=>{
    if(!objet(o))refus(quoi+' doit être un objet.');
    const inconnu=Object.keys(o).find(k=>!noms.includes(k));
    if(inconnu!==undefined)throw Object.assign(Error('Construction refusée — champ inconnu « '+inconnu.slice(0,60)+' » dans '+quoi+'.'),
      {diagnostic:{code:'CHAMP_INCONNU',champ:inconnu.slice(0,80)}});
  };
  const liste=(v,max,nom)=>{
    if(!Array.isArray(v)||v.length>max)refus(nom+' doit être une liste limitée à '+max+' entrées.');
    return v;
  };
  const nom=n=>{
    if(typeof n!=='string'||!n.trim()||n.length>80)refus('nom attendu, de 1 à 80 caractères.');
    return n;
  };
  const simulation=req?.action==='simuler';
  champs(req,['action','etapes','vue',...(simulation?['operation']:[])],'la requête');
  if(simulation?req.operation!=='construire':req.action!=='construire')refus('action construire attendue.');
  const etapes=liste(req.etapes,64,'etapes');
  if(!etapes.length)refus('au moins une étape attendue.');

  const reglages=['nom','groupe','visible','parent','p','r','s','rgb','rough','metal','opacite','emission','cles','pile','damier'];
  const maillage=['aplatir','circulariser','inserer','tournerArete','extruderBord','remplirGrille','deplacer','souder','biseauter','couper','glisser','relier','decouper','coutures','epingler','deplier','texturer'];
  const cible=['indices','ids','zone','tous','selection','attendu'];
  const cache=new Map(),bases=new WeakSet(),rapports=[];
  const origine=scene;
  if(Object.hasOwn(req,'vue')){
    champs(req.vue,['az','el','zoom','pan','mid','diam','t','soleil','largeur','fond'],'la vue');
    scene={...scene,vue:{...req.vue}};
  }
  const temps=[...new Set([0,scene?.vue?.t||0])];
  const verifierBases=s=>{
    for(const {base} of s.objets){
      if(bases.has(base))continue;
      verifierBaseScene(base);
      bases.add(base);
    }
  };
  verifierScene(scene);
  verifierBases(scene);

  let courant=scene,prochain=scene.prochainObjet??1+Math.max(0,...scene.objets.map(o=>o.id)),travail=0,cellules=0;
  const memo={bases:new Map(),octets:0};
  const grille=detail=>{
    if((cellules+=(detail+1)**3)>4000000)refus('trop de grilles dans ce lot. Réduire le détail.');
  };
  const attribuer=objets=>{
    if(objets.length>=64||prochain>1e9)refus('limite d’objets ou d’identifiants atteinte.');
    return prochain++;
  };
  const compter=n=>{
    travail+=n;
    if(travail>8_000_000)refus('budget de construction dépassé. Répartir les étapes en plusieurs requêtes.');
  };
  const taille=({pos,faces})=>(pos.length+faces.length)/3;
  const copierVecteurs=o=>{
    const copie={...o};
    for(const k of ['p','r','s','rgb','emission'])if(Object.hasOwn(o,k)){
      if(!Array.isArray(o[k])||o[k].length!==3)refus(k+' doit contenir trois nombres.');
      copie[k]=[...o[k]];
    }
    return copie;
  };
  for(let [i,etape] of etapes.entries())try{
    if(!objet(etape))refus('étape attendue sous forme d’objet.');
    const {action}=etape;
    let {objets,actif}=courant;
    const o=objets.find(x=>x.id===etape.objet);
    let id=etape.objet,rapport;
    compter(objets.reduce((n,x)=>n+taille(cache.get(x.id)?.mesh??x.base),0));
    if(courant.galbeScene>=14){
      const ids=action==='rigides'||action==='dynamique'?liste(etape.corps,16,'corps').map(c=>c?.objet):
        action==='cinematique'?[id,etape.coude,etape.bout]:action==='contraindre'?[id,etape.source]:
        ['tissu','particules','trajectoire'].includes(action)?[id]:[];
      if(ids.length&&objets.some(x=>x.pilotes&&ids.includes(x.id)))refus('retirer les pilotes avant de calculer les clés de ces objets.');
      compter(objets.reduce((n,x)=>n+(x.pilotes?.length??0),0));
    }
    if(action==='definirOrigine'||action==='deplacerGroupe'){
      ({objets,rapport}=deplacerObjets(courant,etape,champs,compter,cache));
    }else if(action==='calerCamera'||action==='cadrerCamera'){
      if(courant.plateau?.camera?.cles)refus('Le cadrage automatique exige une caméra fixe.');
      const res=action==='cadrerCamera'?cadrerCamera(courant,etape,compter,cache):
        calerCamera(courant.plateau?.camera,etape,compter);
      courant={...courant,plateau:{...courant.plateau,camera:res.camera}};
      rapport=res.rapport;
    }else if(action==='cuireSurface'){
      ({objets,actif,rapport}=cuireSurface(courant,etape,compter,cache,champs));
    }else if(action==='charniere'){
      ({objets,actif,rapport}=charniereScene(courant,etape,compter,champs));
    }else if(action==='plateau'){
      champs(etape,['action','plateau'],'le plateau');
      const p=etape.plateau;
      courant={...courant};
      if(p===null)delete courant.plateau;
      else{
        verifierPlateau(p);
        courant.plateau=JSON.parse(JSON.stringify(p));
        if(p.environnement?.hdr){
          const carte=lirePanorama(p.environnement);
          compter(carte.largeur*carte.hauteur+Math.ceil(carte.octets/8));
          cartesHDR.set(courant.plateau.environnement,carte);
        }
      }
      rapport={camera:p?.camera?.nom??null,lumieres:p?.lumieres?.length??0};
    }else if(action==='graphe'||action==='regenerer'){
      ({objets,actif,prochain,rapport}=construireGraphe(courant,etape,prochain,memo,compter,grille));
      id=actif;
    }else if(action==='retopologiser'){
      ({objets,actif,rapport}=retopologiser(courant,o,etape,attribuer,compter,champs));
      id=actif;
    }else if(action==='catmullClark'){
      champs(etape,['action','objet','nom','niveaux','plis','poidsPlis','plisSommets','attendu','masquerSource','ecartMaxMm'],action);
      if(!o)refus('objet à subdiviser introuvable.');
      const {niveaux=1,plis=[],attendu,masquerSource=true,ecartMaxMm}=etape;
      if(typeof masquerSource!=='boolean'||ecartMaxMm!==undefined&&(!Number.isFinite(ecartMaxMm)||ecartMaxMm<0))
        refus('visibilité ou écart maximal invalide.');
      if(o.pile.length)refus('appliquer la pile avant Catmull-Clark.');
      if(objets.some(x=>x.generateur?.ids.includes(id))||courant.actifs?.some(a=>a.liens.some(l=>l.objet===id)))
        refus('détacher le graphe ou l’actif avant Catmull-Clark.');
      const incompatible=['formes','pilotes','attache','epingles']
        .find(k=>o[k]!==undefined||o.base[k]!==undefined);
      if(incompatible)refus('Catmull-Clark ne transfère pas le champ '+incompatible+'.');
      const titre=etape.nom===undefined?(o.nom+' · Catmull-Clark').slice(0,80):nom(etape.nom);
      id=actif=attribuer(objets);
      if(!cache.size)evaluerScene(courant,0,0,cache);
      const budget={triangles:200000,sommets:300000};
      for(const x of objets){
        const m=cache.get(x.id).mesh;
        budget.triangles-=m.faces.length/3;
        budget.sommets-=m.pos.length/3;
      }
      const resultat=subdiviserCatmull(o.base,niveaux,plis,attendu,budget,o.squelette,o.affectation,etape.poidsPlis,etape.plisSommets);
      const {squelette,affectation,...base}=resultat.base;
      compter(3*taille(base));
      const ecart=bilanEcart(calculerSurface(o.base,base,'ecart').bilan,ecartMaxMm);
      const piece={...o,id,nom:titre,base,visible:true,...squelette?{squelette}:{},...affectation?{affectation}:{}};
      delete piece.prochainElement;
      objets=[...objets.map(x=>masquerSource&&x===o?{...o,visible:false}:x),piece];
      rapport={source:o.id,repere:'repos-local',niveaux,...resultat.rapport,ecart,
        trianglesSource:o.base.faces.length/3,triangles:base.faces.length/3,sommets:base.pos.length/3};
    }else if(['booleen','enveloppe','solidifier','couperPlan','reparer','remailler','reduire','niveaux','projeterSurface'].includes(action)){
      ({objets,actif,rapport}=construireSurface(courant,etape,attribuer,compter,grille,cache,champs));
      id=actif;
    }else if(action==='liquide'||action==='fumee'){
      id=actif=attribuer(objets);
      const titre=Object.hasOwn(etape,'nom')?nom(etape.nom):action==='liquide'?'Liquide':'Fumée';
      const resultat=construireFluide(etape,id,titre,champs,compter);
      objets=[...objets,resultat.objet];rapport=resultat.rapport;
    }else if(action==='rigides'){
      ({objets,rapport}=rigidesScene(courant,etape,compter));
    }else if(action==='tissu'){
      ({objets,rapport}=tissuScene(courant,etape,compter));
    }else if(action==='garnir'){
      ({objets,rapport}=garnirScene(courant,etape,attribuer,compter,champs));
      id=actif=rapport.ids[0];
    }else if(action==='particules'){
      ({objets,rapport}=particulesScene(courant,etape,attribuer,compter));
      actif=rapport.ids[0];
    }else if(action==='dynamique'){
      if(Array.isArray(etape.corps))compter(etape.corps.length**2*4*2700);
      ({objets,rapport}=dynamiqueScene(courant,etape));
    }else if(action==='extruderSVG'){
      id=actif=attribuer(objets);
      const titre=Object.hasOwn(etape,'nom')?nom(etape.nom):'Profil '+id;
      const resultat=extruderSVG(etape,compter,champs);
      rapport=resultat.rapport;
      objets=[...objets,objetScene(id,titre,resultat.base)];
    }else if(action==='fabriquer'){
      champs(etape,['action','nom','recette','detail'],'la recette');
      const {recette,detail=36}=etape;
      if(typeof recette!=='string'||recette.length>16384||!Number.isInteger(detail)||detail<12||detail>96)
        refus('recette texte de 16 Kio maximum et détail de 12 à 96 attendus.');
      grille(detail);
      id=actif=attribuer(objets);
      const titre=Object.hasOwn(etape,'nom')?nom(etape.nom):'Pièce '+id;
      objets=[...objets,objetScene(id,titre,fabriquer(recette,detail))];
    }else if(action==='ajouter'){
      champs(etape,['action','forme','segments','nom'],'l’ajout');
      const {forme}=etape;
      if(Object.hasOwn(etape,'segments')&&(!['sphere','tore','cylindre','cone','disque'].includes(forme)||
         !Number.isInteger(etape.segments)||etape.segments<6||etape.segments>128))
        refus('segments attendus uniquement pour une primitive ronde, de 6 à 128.');
      id=actif=attribuer(objets);
      objets=[...objets,objetScene(id,Object.hasOwn(etape,'nom')?nom(etape.nom):forme,primitiveScene(forme,etape.segments))];
    }else{
      if(!o)refus('objet introuvable (identifiant entier attendu).');
      if(['matiere','extruder','inverser','supprimerFaces','projeterUV','transformerUV','deplier'].includes(action)&&
         (Object.hasOwn(etape,'selection')||Object.hasOwn(etape,'ids'))){
        if(Object.hasOwn(etape,'faces'))refus('faces et référence persistante incompatibles.');
        const faces=indicesAttributs(o.base,'faces',etape);
        const {selection,ids,attendu,...reste}=etape;
        etape={...reste,faces};
      }
      if(action==='deplacerPolygones'||action==='extruderPolygone'){
        const extrusion=action==='extruderPolygone';
        champs(etape,['action','objet',extrusion?'polygone':'polygones','delta'],'l’édition de polygones');
        if(extrusion&&(o.pile.some(p=>p.actif)||o.formes||o.squelette||o.pilotes))
          refus('appliquer la pile et retirer les formes, le squelette et les pilotes avant d’extruder.');
        if(objets.some(x=>x.generateur?.ids.includes(id))||courant.actifs?.some(a=>a.liens.some(l=>l.objet===id)))
          refus('détacher le graphe ou l’actif avant de modifier les polygones.');
        compter((extrusion?5:2)*taille(o.base));
        const res=extrusion?extruderPolygone(o.base,etape.polygone,etape.delta):
          deplacerPolygones(o.base,etape.polygones,etape.delta);
        objets=objets.map(x=>x===o?{...x,base:res.base}:x);
        rapport=res.rapport;
      }else if(action==='separer'){
        champs(etape,['action','objet','faces','selection','ids','attendu','nom'],'la séparation');
        if(o.pile.some(p=>p.actif)||o.formes||o.squelette||o.pilotes)
          refus('appliquer la pile et retirer les formes, le squelette et les pilotes avant de séparer.');
        if(objets.some(x=>x.generateur?.ids.includes(id))||courant.actifs?.some(a=>a.liens.some(l=>l.objet===id)))
          refus('détacher le graphe ou l’actif avant de séparer.');
        const titre=Object.hasOwn(etape,'nom')?nom(etape.nom):o.nom.slice(0,70)+' · extrait';
        const cible=Object.hasOwn(etape,'faces')?{...etape,indices:etape.faces}:etape;
        const faces=indicesAttributs(o.base,'faces',cible);
        compter(2*taille(o.base));
        id=actif=attribuer(objets);
        const partition=separerFaces(o,faces);
        objets=[...objets.map(x=>x===o?partition.reste:x),{...partition.extrait,id,nom:titre}];
        rapport={source:o.id,...partition.rapport};
      }else if(action==='suivreFace'||action==='attacherFace'){
        champs(etape,['action','objet','face','cible','faceCible','coin','coinCible','poids','poidsCible','jeuMm','torsion','duree','fps','toleranceMm'],'le suivi de face');
        if(action==='suivreFace')({objets,rapport}=suivreFaceObjet(courant,o,etape,compter,cache));
        else{
          const attache=creerAttache(o,objets.find(x=>x.id===etape.cible),etape);
          objets=objets.map(x=>x===o?{...o,attache}:x);
          rapport={...attache};
        }
      }else if(action==='detacherFace'||action==='cuireAttache'){
        const figer=action==='detacherFace';
        champs(etape,figer?['action','objet','temps']:['action','objet'],'l’attache');
        if(!o.attache)refus('objet sans attache.');
        if(figer){
          const {temps=courant.vue?.t??0}=etape;
          if(!Number.isFinite(temps)||temps<0||temps>10)refus('temps de 0 à 10 s attendu.');
          evaluerScene(courant,temps,0,cache);
          const {attache,...libre}=o,{p,r}=cache.get(o.id).pose;
          objets=objets.map(x=>x===o?{...libre,p,r}:x);
          rapport={cible:attache.cible,temps,p,r};
        }else ({objets,rapport}=suivreFaceObjet(courant,o,o.attache,compter,cache));
      }else if(action==='aligner'){
        champs(etape,['action','objet','face','cible','faceCible','coin','coinCible','poids','poidsCible','jeuMm','torsion','temps'],'l’alignement');
        ({objets,rapport}=alignerObjet(courant,o,etape,compter,cache));
      }else if(action==='selectionner'||action==='trajet'){
        const res=(action==='trajet'?selectionTrajet:selectionGeometrique)(o,etape,compter,champs);
        objets=objets.map(x=>x===o?res.objet:x);
        rapport=res.rapport;
        if(action==='trajet'&&etape.tube!==undefined){
          champs(etape.tube,['nom','rayon','cotes'],'le tube');
          const {rayon,cotes=8}=etape.tube;
          if(o.pile.length||o.formes||o.squelette)refus('le tube exige une base rigide sans pile, forme ni squelette.');
          if(!Number.isFinite(rayon)||rayon<=0||!Number.isInteger(cotes)||cotes<3||cotes>128)
            refus('rayon positif et 3 à 128 côtés attendus.');
          const n=rapport.sommets.length;
          if(n>1024||2*cotes*n>200000)refus('tube limité à 1 024 points et 200 000 triangles.');
          compter(n*cotes*3);
          const titre=nom(etape.tube.nom??rapport.nom);
          const xyz=rapport.sommets.map(i=>o.base.pos.subarray(3*i,3*i+3).join(' '));
          const tube=fabriquer('@ tube '+rayon+' '+cotes+' '+xyz.join(' '),12);
          rapport.tube=actif=attribuer(objets);
          objets.push({...objetScene(actif,titre,tube),parent:id});
        }
      }else if(action==='treillis'||action==='cintrer'||action==='vriller'){
        if(objets.some(x=>x.generateur?.ids.includes(id))||courant.actifs?.some(a=>a.liens.some(l=>l.objet===id)))
          refus('détacher le graphe ou l’actif avant de déformer la base.');
        const {limiteMm}=etape;
        if(limiteMm!==undefined&&(!Number.isFinite(limiteMm)||limiteMm<0))refus('limite de déplacement invalide.');
        let pos;
        if(action==='vriller'){
          champs(etape,['action','objet','centre','axe','angle','poids','limiteMm'],action);
          const {centre=[0,0,0],axe=[0,0,1],angle,poids}=etape;
          const c=champAttribut(o.base,nomAttribut(poids),'sommets');
          if(c.type!=='nombre')refus('poids numériques de sommets attendus.');
          compter(taille(o.base)*4);
          pos=vrillerRattle(o.base,centre,axe,angle,c.valeurs);
          rapport={centre,axe,angle,poids};
        }else if(action==='cintrer'){
          champs(etape,['action','objet','points','axe','orientation','torsion','debut','fin','limiteMm'],action);
          const {points,axe='z',orientation=[0,0,0],torsion=0,debut=0,fin=1}=etape;
          const k=['x','y','z'].indexOf(axe);
          if(k<0)refus('axe de cintrage x, y ou z attendu.');
          compter(taille(o.base)*2+o.base.pos.length*4+liste(points,193,'points du rail').length*48);
          const r=cintrerRattle(o.base,points,k,orientation,torsion,debut,fin);
          pos=r.pos;
          rapport={axe,debut,fin,torsion,longueurMm:r.longueurMm,arcMm:(fin-debut)*r.longueurMm};
        }else{
          champs(etape,['action','objet','grille','controles','masque','limiteMm'],action);
          const {grille:g,controles}=etape;
          const xyz=(v,test)=>Array.isArray(v)&&v.length===3&&Array.from(v).every(test);
          if(!xyz(g,v=>Number.isInteger(v)&&v>=2&&v<=8))refus('trois dimensions entières de 2 à 8 attendues.');
          const n=g[0]*g[1]*g[2],vus=new Set(),deltas=new Float64Array(3*n);
          for(const c of liste(controles,n,'contrôles')){
            champs(c,['point','delta'],'le contrôle');
            if(!xyz(c.point,(v,j)=>Number.isInteger(v)&&v>=0&&v<g[j])||!xyz(c.delta,v=>Number.isFinite(v)&&Math.abs(v)<=1e6))
              refus('point hors du treillis ou déplacement invalide.');
            const index=c.point[0]+g[0]*(c.point[1]+g[1]*c.point[2]);
            if(vus.has(index))refus('point de contrôle répété.');
            vus.add(index);
            deltas.set(c.delta,3*index);
          }
          let masque;
          if(etape.masque!==undefined){
            const c=champAttribut(o.base,nomAttribut(etape.masque),'sommets');
            if(c.type!=='nombre')refus('masque numérique de sommets attendu.');
            masque=c.valeurs;
          }
          compter(taille(o.base)*2+n);
          pos=treillisRattle(o.base,g,deltas,masque);
          rapport={grille:[...g],controles:vus.size};
        }
        let deplaces=0,deplacementMaxMm=0;
        for(let i=0;i<pos.length;i+=3){
          const a=o.base.pos,d=Math.hypot(pos[i]-a[i],pos[i+1]-a[i+1],pos[i+2]-a[i+2]);
          if(d>0)deplaces++;
          deplacementMaxMm=Math.max(deplacementMaxMm,d);
        }
        if(deplacementMaxMm>limiteMm)refus('limite de déplacement '+(action==='vriller'?'de la vrille':action==='treillis'?'du treillis':'du cintrage')+' dépassée.');
        if(deplaces)objets=objets.map(x=>x===o?{...o,base:{...o.base,pos}}:x);
        rapport={repere:'local-cible',...rapport,sommets:pos.length/3,deplaces,deplacementMaxMm};
      }else if(action==='champ'||action==='transfererCouleur'){
        const res=action==='champ'?construireChamp(courant,o,etape,compter):transfererCouleur(courant,o,etape,compter,champs);
        objets=objets.map(x=>x===o?res.objet:x);
        rapport=res.rapport;
      }else if(['memoriserUV','activerUV','retirerUV','peindre','colorer','cuireMatiere'].includes(action)){
        const res=action==='colorer'?colorerObjet(o,etape,compter):
          action==='cuireMatiere'?cuireMatiere(objets,o,etape,compter):
          action!=='peindre'?gererCarteUV(o,etape,compter):
          etape.cible?.canal!==undefined?peindreTexture(o,etape,compter):peindreSommets(o,etape,compter);
        objets=objets.map(x=>x===o?res.objet:x);
        rapport=res.rapport;
      }else if(action==='matiere'){
        champs(etape,['action','objet','faces','matiere'],'la matière par face');
        const res=affecterMatiere(o,etape);
        objets=objets.map(x=>x===o?res.objet:x);
        rapport=res.rapport;
      }else if(['mixer','retirerMouvement','forme','poidsForme','retirerForme'].includes(action)){
        const res=construireMouvement(o,etape,champs,compter);
        objets=objets.map(x=>x===o?res.objet:x);
        rapport=res.rapport;
      }else if(action==='appliquerPrise'){
        const externe=Object.hasOwn(etape,'prise');
        champs(etape,['action','objet','debut','remplacer','attendu','contacts','maxMm','maxDeg',
          ...(externe?['prise']:['source','nom','temps','fin','cadence'])],'le transfert de pose');
        const source=objets.find(x=>x.id===etape.source);
        if(!externe&&(!source||source===o))refus('objet source distinct attendu.');
        const prise=externe?etape.prise:capturerPrise(source,etape);
        compter(verifierPrise(prise)*4);
        const res=appliquerPrise(o,prise,etape,source);
        objets=objets.map(x=>x===o?res.objet:x);
        rapport=res.rapport;
      }else if(['lier','enveloppes','peser','articuler','cinematiqueOs','delier'].includes(action)){
        const res=construireSquelette(o,etape,champs,compter);
        objets=objets.map(x=>x===o?res.objet:x);
        rapport=res.rapport;
      }else if(['attribuer','retirerAttribut','effacerAttributs','transformerSelection'].includes(action)){
        const geste=action==='transformerSelection';
        const options=geste?['mode',...cible,'pivot','echelle','rotation','delta','poids']:
          action==='attribuer'?['mode',...cible,'nom','type','valeur','valeurs']:action==='retirerAttribut'?['nom']:[];
        champs(etape,['action','objet',...options],'les attributs');
        const base=geste?transformerSelection(o.base,etape):modifierAttribut(o.base,etape,o.prochainElement);
        const modifie={...o,base};
        // Même sans tableaux, retenir la limite des ID déjà émis sur cet objet.
        if(action==='effacerAttributs')modifie.prochainElement=o.base.attributs.prochain;
        if(base.attributs)delete modifie.prochainElement;
        objets=objets.map(x=>x===o?modifie:x);
        rapport={attributs:base.attributs?bilanAttributs(base):[]};
        if(geste){
          let modifies=0;
          for(let j=0;j<base.pos.length;j+=3)
            if(base.pos[j]!==o.base.pos[j]||base.pos[j+1]!==o.base.pos[j+1]||base.pos[j+2]!==o.base.pos[j+2])modifies++;
          rapport.sommetsModifies=modifies;
        }
      }else if(action==='trajectoire'){
        compter(4096+2048*Math.floor(liste(etape.points,193,'points').length/3));
        ({objets,rapport}=trajectoireScene(courant,etape));
      }else if(action==='cinematique'){
        champs(etape,['action','objet','coude','bout','plan','sens','cadence','limites','cibles','remplacer'],'la cinématique');
        ({objets,rapport}=cinematiqueScene(courant,etape));
      }else if(action==='asservir'){
        champs(etape,['action','objet','pilotes'],'les pilotes entre objets');
        const pilotes=liste(etape.pilotes,9,'pilotes');
        const nouvelle={...o};
        if(pilotes.length)nouvelle.pilotes=pilotes.map(p=>({...p}));
        else delete nouvelle.pilotes;
        objets=objets.map(x=>x===o?nouvelle:x);
        rapport={pilotes:pilotes.length,canaux:pilotes.map(p=>p?.canal)};
      }else if(action==='contraindre'){
        champs(etape,['action','objet','source','canal','axes','min','max','influence','facteur','decalage'],'la contrainte');
        const resultat=contraindreScene(courant,o,etape);
        objets=objets.map(x=>x===o?resultat:x);
        rapport={cles:resultat.cles.length,canal:etape.canal};
      }else if(action==='regler'){
        champs(etape,['action','objet',...reglages],'le réglage');
        const {action:_action,objet:_objet,...delta}=etape;
        if(o.attache&&(delta.p||delta.r))refus('détacher la pièce avant de changer sa position ou sa rotation.');
        if(!Object.keys(delta).length||Object.values(delta).includes(undefined))refus('au moins un réglage défini est attendu.');
        if(delta.cles!==undefined)delta.cles=Array.from(liste(delta.cles,301,'cles'),c=>{
          champs(c,['t','p','r','s'],'une clé');
          return copierVecteurs(c);
        });
        if(delta.pile!==undefined)delta.pile=Array.from(liste(delta.pile,16,'pile'),m=>{
          champs(m,champsModificateur(m),'un modificateur');
          const copie={...m};
          if(m.cles!==undefined)copie.cles=Array.from(liste(m.cles,300,'clés de pile'),c=>{
            champs(c,['t','valeur'],'une clé de pile');
            return {...c};
          });
          if(m.plisSommets!==undefined){
            verifierPlisSommets(m.plisSommets);
            copie.plisSommets=m.plisSommets.map(p=>({...p}));
          }
          for(const k of ['plis','poidsPlis','origine','limites'])if(Array.isArray(m[k]))copie[k]=m[k].slice();
          return copie;
        });
        objets=objets.map(x=>x===o?{...o,...copierVecteurs(delta)}:x);
      }else if(action==='detacherGraphe'){
        champs(etape,['action','objet'],'le détachement');
        if(!o.generateur)refus('objet porteur du graphe attendu.');
        const {generateur,...piece}=o;
        objets=objets.map(x=>x===o?piece:x);
      }else if(action==='dupliquer'){
        champs(etape,['action','objet','nom'],'la duplication');
        id=actif=attribuer(objets);
        const {generateur,...piece}=o;
        objets=[...objets,{...piece,id,nom:Object.hasOwn(etape,'nom')?nom(etape.nom):o.nom.slice(0,72)+' · copie'}];
      }else if(action==='supprimer'){
        champs(etape,['action','objet'],'la suppression');
        if(o.generateur)refus('détacher le graphe avant suppression.');
        objets=objets.filter(x=>x!==o).map(x=>x.parent===o.id?{...x,parent:0}:x);
        if(actif===o.id)actif=objets[0]?.id??0;
      }else if(action==='appliquerPile'){
        champs(etape,['action','objet'],'la pile');
        if(!o.pile.length)refus('pile vide.');
        const resultat=appliquerPileObjet(o);
        objets=objets.map(x=>x===o?resultat:x);
      }else if(action==='sculpter'){
        champs(etape,['action','objet','origine','direction','rayon','force','mode','miroir','masque','forme'],'la sculpture');
        const {origine,direction,rayon,force,mode,miroir=false}=etape;
        const vecteur=v=>Array.isArray(v)&&v.length===3&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e6);
        if(!vecteur(origine)||!vecteur(direction)||Math.hypot(...direction)<1e-9||typeof miroir!=='boolean'||
           !Number.isFinite(rayon)||rayon<=0||rayon>1e6||!Number.isFinite(force)||force<=0||force>1)
          refus('rayon de sélection ou paramètres de pinceau invalides.');
        const forme=etape.forme===undefined?null:o.formes?.find(f=>f.nom===etape.forme);
        if(etape.forme!==undefined&&!forme)refus('forme à sculpter introuvable.');
        const base=forme?{...o.base,pos:formesGalbe(o.base.pos,[forme],[1])}:o.base;
        const cible=piquer(base,{origine,direction});
        if(!cible)refus('le rayon ne touche aucune face visible.');
        const masque=etape.masque===undefined?undefined:champAttribut(o.base,etape.masque,'sommets');
        if(masque?.type==='vecteur')refus('masque numérique ou sélection de sommets attendu.');
        const pos=sculpter({...base,...bornes(base.pos,true)},cible,rayon,force,mode,miroir,masque?.valeurs);
        if(!pos)refus('touche sans effet. Agrandir le pinceau ou subdiviser.');
        if(forme){
          const resultat=detailSculpte(o.base,pos,forme.nom,forme.poids);
          objets=objets.map(x=>x===o?{...o,formes:o.formes.map(f=>f===forme?resultat:f)}:x);
          rapport={forme:forme.nom,sommets:resultat.indices.length};
        }else objets=objets.map(x=>x===o?{...o,base:{...o.base,pos}}:x);
      }else if(['projeterUV','transformerUV','rangerUV'].includes(action)){
        const options=action==='projeterUV'?['mode','faces']:action==='transformerUV'?['faces','du','dv','angle','echelle']:[];
        champs(etape,['action','objet',...options],'la carte UV');
        const faces=liste(etape.faces===undefined?[]:etape.faces,o.base.faces.length/3,'faces');
        if(new Set(faces).size!==faces.length||faces.some(f=>!Number.isInteger(f)||f<0||f>=o.base.faces.length/3))
          refus('indices de faces invalides ou répétés.');
        if(!o.base.uv&&action!=='projeterUV')refus('carte UV requise.');
        const {du=0,dv=0,angle=0,echelle=1}=etape;
        const base=action==='projeterUV'?projeterUV(o.base,etape.mode,faces):action==='rangerUV'?
          rangerUV(o.base,ilotsUV(o.base)):transformerUV(o.base,faces,du,dv,angle,echelle);
        objets=objets.map(x=>x===o?{...o,base}:x);
      }else if(['extruder','inverser','supprimerFaces'].includes(action)){
        champs(etape,['action','objet','faces',...(action==='extruder'?['distance']:[])],'l’édition de faces');
        const faces=liste(etape.faces,o.base.faces.length/3,'faces');
        if(!faces.length||new Set(faces).size!==faces.length)refus('faces attendues, sans doublons.');
        if(action==='extruder'&&etape.distance===0)refus('distance d’extrusion non nulle attendue.');
        const operation=action==='supprimerFaces'?'supprimer':action;
        const resultat=editerFaces(o.base,faces,operation,etape.distance);
        const base=conserverEpinglesUV(o.base,baseScene(resultat),resultat.correspondance);
        if(base.attributs){
          const avant=bilanAttributs(o.base),attributs=bilanAttributs(base);
          rapport={attributs:attributs.map((c,i)=>c.type==='selection'?{...c,retires:avant[i].selection-c.selection}:c),
            nouveauxIdentifiants:base.attributs.prochain-o.base.attributs.prochain};
        }
        objets=objets.map(x=>x===o?{...x,base}:x);
      }else if(maillage.includes(action)){
        for(const k of ['indices','faces'])if(etape[k]!==undefined)
          compter(liste(etape[k],o.base.faces.length+o.base.pos.length/3,k).length);
        if(action==='texturer'){
          // La commande re-sérialise aussi les textures déjà posées.
          const textures=new Set(objets.flatMap(x=>[x.texture,x.carteRugosite,x.carteNormale,x.carteMetal,x.carteEmission]).filter(Boolean));
          const octets=[...textures].reduce((n,t)=>n+t.pixels.length,0);
          const image=typeof etape.image?.pixels==='string'?etape.image.pixels.length:0;
          compter(Math.ceil((octets+image)/16));
        }
        const res=commandeMaillage(courant,etape);
        ({objets,actif}=res.scene);
        if(['aplatir','circulariser','inserer','tournerArete','extruderBord','remplirGrille'].includes(action)||action==='glisser'&&etape.mode==='sommets'||action==='decouper'&&(etape.percer||etape.pasAngle!==undefined)){
          const {action:commande,applique,objet,...detail}=res.rapport;
          rapport=detail;
        }
      }else refus('action d’étape inconnue.');
    }
    // Chaque opération autorisée ici reconstruit explicitement les liaisons de la nouvelle topologie.
    if(action!=='separer'&&action!=='appliquerPile'&&(o?.squelette||o?.formes||o?.matieres))protegerLiaison(o,objets.find(x=>x.id===o.id));
    const suivante={...courant,objets,actif,galbeScene:versionScene(objets,(action==='particules'||action==='garnir')?prochain:courant.prochainObjet,courant.plateau,courant.actifs)};
    if(suivante.galbeScene>=8)suivante.prochainObjet=prochain;
    verifierScene(suivante);
    verifierBases(suivante);
    for(const t of temps)evaluerScene(suivante,t,0,cache);
    courant=suivante;
    rapports.push({action,objet:id,...rapport});
  }catch(e){
    throw Object.assign(Error('Étape '+(i+1)+' : '+e.message.slice(0,250)),
      {diagnostic:{code:'ETAPE_REFUSEE',...e.diagnostic,etape:i+1}});
  }
  ecrireScene(courant);
  const rapport={action:req.action,operation:'construire',applique:!simulation,actif:courant.actif,etapes:rapports,
    trianglesEvalues:courant.objets.reduce((n,o)=>n+cache.get(o.id).mesh.faces.length/3,0),
    sommets:courant.objets.reduce((n,o)=>n+o.base.pos.length/3,0),
    triangles:courant.objets.reduce((n,o)=>n+o.base.faces.length/3,0)};
  return {scene:simulation?origine:courant,apercu:courant,rapport};
}

function deplacerObjets(scene,e,champs,compter,cache){
  const origine=e.action==='definirOrigine',delta=e.delta;
  champs(e,['action','delta',...origine?['objet']:['groupe','objets']],'le déplacement');
  if(!Array.isArray(delta)||delta.length!==3||!Array.from(delta).every(x=>Number.isFinite(x)&&Math.abs(x)<=1e6)||!delta.some(Boolean))
    throw Error('Décalage XYZ non nul attendu, au plus 1 000 000 mm par axe.');
  const ids=new Map(scene.objets.map(o=>[o.id,o]));
  const rotation=o=>rotationXYZ(o.r.map(v=>v*Math.PI/180));
  const anime=o=>o.cles.length||o.mouvement||o.pilotes||o.attache;
  function libre(o){
    if(anime(o)||scene.objets.some(x=>x.pilotes?.some(p=>p.source===o.id&&p.entree[0]==='p')))
      throw Error('Objet '+o.id+' — retirer les clés, le mixage ou les pilotes de position.');
    if(scene.objets.some(x=>x.generateur?.ids.includes(o.id))||scene.actifs?.some(a=>a.liens.some(l=>l.objet===o.id)))
      throw Error('Objet '+o.id+' — détacher le graphe ou l’actif avant le déplacement.');
  }
  let objets,rapport;
  const mobiles=new Set();
  if(origine){
    const o=ids.get(e.objet);
    if(!o)throw Error('Objet introuvable.');
    libre(o);
    if(o.squelette||o.formes||o.pile.some(m=>m.actif))
      throw Error('Décaler l’origine exige une base rigide sans modificateur actif.');
    const R=rotation(o),[x,y,z]=delta.map((v,i)=>v*o.s[i]);
    const p=o.p.map((v,i)=>v+(R[3*i]*x+R[3*i+1]*y+R[3*i+2]*z));
    const pos=o.base.pos.map((v,i)=>v-delta[i%3]),enfants=[];
    objets=scene.objets.map(a=>{
      if(a===o)return {...o,p,base:{...o.base,pos}};
      if(a.parent!==o.id)return a;
      libre(a);
      enfants.push(a.id);
      return {...a,p:a.p.map((v,i)=>v-delta[i])};
    });
    rapport={delta,enfants};
  }else{
    if(Object.hasOwn(e,'groupe')===Object.hasOwn(e,'objets'))throw Error('Préciser une collection ou une liste d’objets.');
    const choix=Object.hasOwn(e,'groupe')?scene.objets.filter(o=>o.groupe===e.groupe).map(o=>o.id):e.objets;
    if(!Array.isArray(choix)||!choix.length||choix.length>64||new Set(choix).size!==choix.length||!Array.from(choix).every(id=>ids.has(id)))
      throw Error('Collection introuvable ou liste de 1 à 64 objets distincts attendue.');
    const racines=[];
    objets=scene.objets.map(o=>{
      const parents=[];
      for(let a=ids.get(o.attache?.cible??o.parent);a;a=ids.get(a.attache?.cible??a.parent))parents.push(a);
      const suit=parents.some(a=>choix.includes(a.id));
      if(!suit&&!choix.includes(o.id))return o;
      mobiles.add(o.id);
      if(suit)return o;
      libre(o);
      racines.push(o.id);
      // Inverser les parents depuis la racine, rotation transposée puis échelle par axe.
      let local=delta;
      for(const a of parents.reverse()){
        if(anime(a))throw Error('Le déplacement en monde exige des parents statiques.');
        const R=rotation(a),[x,y,z]=local;
        local=a.s.map((s,i)=>(R[i]*x+R[i+3]*y+R[i+6]*z)/s);
      }
      return {...o,p:o.p.map((v,i)=>v+local[i])};
    });
    rapport={objets:choix,racines,delta};
  }
  // Les échelles imbriquées peuvent amplifier les arrondis, même sur une pièce masquée.
  function monde(liste){
    const m=evaluerScene({...scene,objets:liste.map(o=>o.visible?o:{...o,visible:true})},scene.vue?.t??0,0,cache);
    compter(m.reduce((n,x)=>n+(x.pos.length+x.faces.length)/3,0));
    return m;
  }
  const avant=monde(scene.objets),apres=monde(objets);
  let erreurMaxMm=0;
  for(const [i,o] of apres.entries()){
    const p=avant[i].pos,d=mobiles.has(o.id)?delta:[0,0,0];
    for(let j=0;j<p.length;j++)erreurMaxMm=Math.max(erreurMaxMm,Math.abs(o.pos[j]-p[j]-d[j%3]));
  }
  if(!(erreurMaxMm<=1e-6))throw Error('Déplacement trop imprécis dans le repère du monde.');
  return {objets,rapport:{...rapport,erreurMaxMm}};
}

// Les attributs suivent la base au repos. Annuler les parents communs avant d’inverser les axes.
function referenceChamp(scene,cible,reference,compter,baseRealisee){
  const ids=new Map(scene.objets.map(o=>[o.id,o]));
  function chaine(o){
    const l=[];
    for(;o;o=ids.get(o.parent))l.push(o);
    return l;
  }
  const a=chaine(cible),b=chaine(reference);
  while(a.length&&b.length&&a.at(-1)===b.at(-1)){a.pop();b.pop()}
  function repere(chemin){
    if(!chemin.length)return [[0,0,0],[1,0,0],[0,1,0],[0,0,1]];
    const objets=chemin.map(o=>({...o,cles:[],mouvement:undefined}));
    const p=repereElements({objets,actif:objets[0].id},0);
    return [[p[0],p[1],p[2]],...[3,6,9].map(k=>[0,1,2].map(j=>p[k+j]-p[j]))];
  }
  const [origine,x,y,z]=repere(a),[point,...axes]=repere(b);
  const produit=(u,v)=>u[0]*v[0]+u[1]*v[1]+u[2]*v[2];
  const croix=(u,v)=>[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
  const inverse=[croix(y,z),croix(z,x),croix(x,y)],det=produit(x,inverse[0]);
  if(!(Math.abs(det)>1e-12*Math.hypot(...x)*Math.hypot(...y)*Math.hypot(...z)))
    throw Error('Repère de champ mal conditionné.');
  axes.push(point.map((v,k)=>v-origine[k]));
  const matrice=inverse.flatMap(ligne=>axes.map(colonne=>produit(ligne,colonne)/det));
  if(!matrice.every(Number.isFinite))throw Error('Matrice de champ non finie.');
  compter((reference.base.pos.length+reference.base.faces.length)/3);
  const {pos,faces}=baseRealisee??appliquerPile(reference.base,reference.pile,false,reference.squelette,reference.affectation);
  compter((pos.length+faces.length)/3);
  const sortie=new Float64Array(pos.length);
  for(let i=0;i<pos.length;i+=3)for(let k=0;k<3;k++){
    const j=4*k;
    sortie[i+k]=matrice[j]*pos[i]+matrice[j+1]*pos[i+1]+matrice[j+2]*pos[i+2]+matrice[j+3];
  }
  return {base:{pos:sortie,faces},matrice};
}
