// Un graphe décrit des bases locales réutilisables et des placements d’objets.
function analyserGraphe(q,places=64){
  const erreur=msg=>{throw Error('Graphe invalide — '+msg)};
  const objet=o=>o&&typeof o==='object'&&!Array.isArray(o);
  function champs(o,permis){
    if(!objet(o))erreur('objet attendu.');
    for(const k of Object.keys(o))if(!permis.includes(k))erreur('champ inconnu « '+k.slice(0,60)+' ».');
  }
  function identifiant(k){
    if(typeof k!=='string'||!/^[a-zA-Z][a-zA-Z_0-9]{0,47}$/.test(k))erreur('identifiant attendu.');
    return k;
  }
  function nombre(x,min=-1e6,max=1e6,entier=false){
    if(!Number.isFinite(x)||x<min||x>max||entier&&!Number.isInteger(x))erreur('nombre hors domaine ou de type incorrect.');
    return x;
  }
  champs(q,['action','parametres','valeurs','noeuds','sortie']);
  if(q.action!=='graphe'||!Array.isArray(q.noeuds)||!q.noeuds.length||q.noeuds.length>64)erreur('entre 1 et 64 nœuds attendus.');
  const {parametres={},valeurs={}}=q;
  if(!objet(parametres)||Object.keys(parametres).length>32)erreur('32 paramètres maximum.');
  champs(valeurs,Object.keys(parametres));
  const params=new Map(),utilises=new Set();
  for(const [k,s] of Object.entries(parametres)){
    identifiant(k);
    champs(s,['type','min','max','defaut']);
    if(!['entier','nombre'].includes(s.type))erreur('type du paramètre '+k+'.');
    const entier=s.type==='entier';
    nombre(s.min,-1e6,1e6,entier);nombre(s.max,s.min,1e6,entier);
    nombre(s.defaut,s.min,s.max,entier);
    params.set(k,Object.hasOwn(valeurs,k)?nombre(valeurs[k],s.min,s.max,entier):s.defaut);
  }
  function lire(x,...bornes){
    if(typeof x==='string'&&x[0]==='$'){
      const k=x.slice(1);
      if(!params.has(k))erreur('paramètre inconnu « '+k.slice(0,48)+' ».');
      utilises.add(k);x=params.get(k);
    }
    return nombre(x,...bornes);
  }
  function vec(v,...bornes){
    if(!Array.isArray(v)||v.length!==3)erreur('trois composantes attendues.');
    return Array.from(v,x=>lire(x,...bornes));
  }
  function paire(v,...bornes){
    if(!Array.isArray(v)||v.length!==2)erreur('deux composantes attendues.');
    return Array.from(v,x=>lire(x,...bornes));
  }
  const zero=[0,0,0],champsRail=['points','axe','torsion','debut','fin'];
  function rail(n){
    const {points,axe=zero,torsion=0,debut=0,fin=1}=n;
    if(!Array.isArray(points)||points.length<4||points.length>193||(points.length-1)%3)erreur('rail attendu avec 3k+1 points, de 4 à 193.');
    const a=lire(debut,0,1),b=lire(fin,0,1);
    if(a>=b)erreur('le début du rail doit précéder sa fin.');
    return {points:Array.from(points,p=>vec(p)),axe:vec(axe),torsion:lire(torsion,-36000,36000),debut:a,fin:b};
  }
  const noeuds=Array.from(q.noeuds,n=>{
    if(!objet(n))erreur('nœud attendu.');
    const {id,type}=n;
    identifiant(id);
    const verifier=(...cles)=>champs(n,['id','type',...cles]);
    if(type==='assembler'){
      verifier('entrees');
      if(!Array.isArray(n.entrees)||!n.entrees.length||n.entrees.length>64)erreur('entrées manquantes ou trop nombreuses.');
      return {id,type,entrees:Array.from(n.entrees,identifiant)};
    }
    if(type==='recette'||type==='primitive'||type==='balayer'){
      const permis=type==='balayer'?[...champsRail,'profil','pas','echelles']:
        type==='recette'?['recette','detail']:['forme','segments'];
      verifier('nom','rgb','metal','rough','opacite','emission',...permis);
      const {nom=id,rgb=[236,157,86],metal=.12,rough=.36}=n;
      if(typeof nom!=='string'||!nom.trim()||nom.length>80)erreur('nom de source invalide.');
      const source={id,type,nom,rgb:vec(rgb,0,255,true),metal:lire(metal,0,1),rough:lire(rough,.05,1),...n.emission!==undefined?{emission:vec(n.emission,0,64)}:{}};
      if(n.opacite!==undefined)source.opacite=lire(n.opacite,0,1);
      if(type==='balayer'){
        const {profil,pas=64,echelles=[1,1]}=n;
        if(!Array.isArray(profil)||profil.length<3||profil.length>256)erreur('profil attendu avec 3 à 256 points XY.');
        return {...source,...rail(n),profil:Array.from(profil,p=>paire(p)),pas:lire(pas,1,4096,true),echelles:paire(echelles,.001,1000)};
      }
      if(type==='recette'){
        if(typeof n.recette!=='string'||!n.recette.trim()||n.recette.length>16384)erreur('recette invalide.');
        // Un paramètre ne remplace qu’un jeton numérique entier, jamais une commande.
        const recette=n.recette.replace(/\S+/g,x=>x[0]==='$'?String(lire(x)):x);
        if(new TextEncoder().encode(recette).length>16384)erreur('recette résolue trop longue.');
        return {...source,recette,detail:n.detail===undefined?36:lire(n.detail,12,96,true)};
      }
      const {forme,segments=32}=n;
      if(!['sphere','disque','cylindre','cone','tore'].includes(forme)&&
         (!['plan','cube'].includes(forme)||Object.hasOwn(n,'segments')))erreur('primitive ou segments invalides.');
      return {...source,forme,segments:lire(segments,6,128,true)};
    }
    const entree=identifiant(n.entree);
    if(type==='repartir'){
      verifier('entree','nombre',...champsRail);
      return {id,type,entree,nombre:lire(n.nombre,2,64,true),...rail(n)};
    }
    if(type==='transformer'){
      verifier('entree','pivot','echelle','rotation','delta');
      const {pivot=zero,echelle=[1,1,1],rotation=zero,delta=zero}=n;
      return {id,type,entree,pivot:vec(pivot),echelle:vec(echelle,.001,1000),rotation:vec(rotation),delta:vec(delta)};
    }
    if(type!=='radial'&&type!=='lineaire')erreur('type de nœud inconnu.');
    verifier('entree','nombre',...type==='radial'?['centre','angle']:['pas']);
    const repetition={id,type,entree,nombre:lire(n.nombre,1,64,true)};
    if(type==='radial'){
      const {centre=zero,angle=0}=n;
      return {...repetition,centre:vec(centre),angle:lire(angle,-360,360)};
    }
    const pas=vec(n.pas);
    if(!pas.some(x=>x))erreur('pas nul.');
    return {...repetition,pas};
  });
  for(const k of params.keys())if(!utilises.has(k))erreur('paramètre inutilisé « '+k+' ».');
  return {...prevoirGraphe(noeuds,identifiant(q.sortie),places),valeurs:Object.fromEntries(params)};
}

// Les références du graphe sont des chemins d’indices. Leur ordre ne dépend pas du nombre de copies.
function produireGraphe(q,places,autres,memo,compter,grille){
  const {ordre,instances,multiplicites,valeurs,sommets,triangles}=analyserGraphe(q,places);
  const sorties=new Map(),rails=new Map();
  let nv=0,nf=0,calculs=0;
  function reserver(base,n){
    nv+=n*base.pos.length/3;nf+=n*base.faces.length/3;
    if(nv>300000||nf>200000)throw Error('Graphe trop lourd avec la scène existante.');
  }
  for(const o of autres)reserver(o.base,1);
  if(nv+sommets>300000||nf+triangles>200000)throw Error('Graphe trop lourd avec la scène existante.');
  const precedent=memo.bases.size;
  function budget(n){
    if((memo.octets+=n)>64*1024*1024)throw Error('Mémoire des graphes limitée à 64 Mio par transaction.');
  }
  const octetsBase=b=>b.pos.byteLength+b.faces.byteLength+(b.uv?.byteLength??0)+(b.coutures?.byteLength??0);
  function surRail(n,nombre){
    const balayage=n.type==='balayer',cache=balayage?memo.bases:(memo.repartitions??=new Map());
    const cle=JSON.stringify([n.type,n.points,nombre,n.axe,n.torsion,n.debut,n.fin,n.profil,n.echelles]);
    let resultat=cache.get(cle);
    if(!resultat){
      const v=balayage?nombre*n.profil.length:0,t=balayage?2*v-4:0;
      compter((n.points.length-1)/3*2048+nombre*12+v+t);
      // Par triangle : trois indices, six coordonnées UV et trois marques de couture.
      budget(nombre*12*8+v*24+t*(12+24+3));
      const {longueurMm,reperes,base}=railRattle(n.points,nombre,n.axe,n.torsion,n.debut,n.fin,n.profil,n.echelles);
      resultat=balayage?{longueurMm,base}:{longueurMm,reperes};
      cache.set(cle,resultat);
    }
    const {longueurMm}=resultat;
    rails.set(n.id,{id:n.id,longueurMm,pasMm:(n.fin-n.debut)*longueurMm/(nombre-1),nombre});
    return resultat;
  }
  function poser(o,reperes,i){
    const f=i*12,rad=Math.PI/180;
    const monde=([x,y,z])=>[0,1,2].map(j=>reperes[f+3+j]*x+reperes[f+6+j]*y+reperes[f+9+j]*z);
    const p=monde(o.p).map((x,j)=>x+reperes[f+j]);
    const [a,b,c]=o.r.map(x=>x*rad),cx=Math.cos(a),sx=Math.sin(a),cy=Math.cos(b),sy=Math.sin(b),cz=Math.cos(c),sz=Math.sin(c);
    // Colonnes du repère multipliées par la rotation locale Rz Ry Rx.
    const X=monde([cz*cy,sz*cy,-sy]);
    const Y=monde([cz*sy*sx-sz*cx,sz*sy*sx+cz*cx,cy*sx]);
    const Z=monde([cz*sy*cx+sz*sx,sz*sy*cx-cz*sx,cy*cx]);
    const h=Math.hypot(X[0],X[1]),ry=Math.atan2(-X[2],h);
    // Au pôle, fixer Rz à zéro conserve la rotation en transférant le roulis sur Rx.
    const rx=h<1e-12?Math.atan2(-Z[1],Y[1]):Math.atan2(Y[2],Z[2]);
    const rz=h<1e-12?0:Math.atan2(X[1],X[0]);
    return {p,r:[rx/rad,ry/rad,rz/rad]};
  }
  // Une seule évaluation de chaque source résolue, avant les transformations et répétitions.
  for(const n of ordre)if(multiplicites.has(n.id)){
    let base;
    if(n.type==='balayer')({base}=surRail(n,n.pas+1));
    else{
      const solide=n.type==='recette';
      const cle=JSON.stringify(solide?[n.type,n.recette,n.detail]:[n.type,n.forme,n.segments]);
      base=memo.bases.get(cle);
      if(!base){
        if(solide)grille(n.detail);
        base=solide?fabriquer(n.recette,n.detail):primitiveScene(n.forme,n.segments);
        budget(octetsBase(base));
        compter((base.pos.length+base.faces.length)/3);
        memo.bases.set(cle,base);
      }
    }
    reserver(base,multiplicites.get(n.id));
    const o=objetScene(1,n.nom,base);
    sorties.set(n.id,[{...o,base,rgb:n.rgb,metal:n.metal,rough:n.rough,...n.emission!==undefined?{emission:n.emission}:{},...n.opacite!==undefined?{opacite:n.opacite}:{},cle:n.id}]);
  }
  compter(nv+nf);
  for(const n of ordre){
    if(n.type==='assembler'){
      sorties.set(n.id,n.entrees.flatMap((id,i)=>sorties.get(id).map(o=>({...o,cle:i+'/'+o.cle}))));
    }else if(n.type==='transformer'){
      const cache=new Map();
      sorties.set(n.id,sorties.get(n.entree).map(o=>{
        if(!cache.has(o.base)){
          const {pos,faces}=o.base;
          compter((pos.length+faces.length)/3);
          budget(pos.byteLength);
          calculs++;
          cache.set(o.base,{...o.base,pos:transformerPoints(pos,new Float64Array(pos.length/3).fill(1),n.pivot,n.echelle,n.rotation,n.delta)});
        }
        return {...o,base:cache.get(o.base)};
      }));
    }else if(n.type==='lineaire'||n.type==='radial'||n.type==='repartir'){
      const groupe=[],reperes=n.type==='repartir'?surRail(n,n.nombre).reperes:null;
      for(let i=0;i<n.nombre;i++)for(const o of sorties.get(n.entree)){
        let p,r=o.r;
        if(reperes)({p,r}=poser(o,reperes,i));
        else if(n.type==='lineaire')p=o.p.map((x,j)=>x+i*n.pas[j]);
        else{
          const deg=n.angle+i*360/n.nombre,a=deg*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
          const [cx,cy]=n.centre,x=o.p[0]-cx,y=o.p[1]-cy;
          p=[cx+x*c-y*s,cy+x*s+y*c,o.p[2]];
          r=[o.r[0],o.r[1],o.r[2]+deg];
        }
        groupe.push({...o,p,r,cle:i+'/'+o.cle});
      }
      sorties.set(n.id,groupe);
    }
  }
  const objets=sorties.get(q.sortie),bases=new Set(objets.map(o=>o.base));
  const octets=[...bases].reduce((n,b)=>n+octetsBase(b),0);
  const rapport={instances,bases:bases.size,octets,calculs:memo.bases.size-precedent,transformations:calculs,valeurs};
  if(rails.size)rapport.rails=ordre.filter(n=>rails.has(n.id)).map(n=>rails.get(n.id));
  return {objets,rapport};
}

function construireGraphe(scene,etape,prochain,memo,compter,grille){
  const modifier=etape.action==='regenerer',tete=modifier&&scene.objets.find(o=>o.id===etape.objet);
  const gener=tete?.generateur;
  if(modifier&&(!gener||!etape.valeurs||typeof etape.valeurs!=='object'||Array.isArray(etape.valeurs)||
     !Object.keys(etape.valeurs).length||Object.keys(etape).some(k=>!['action','objet','valeurs'].includes(k))))
    throw Error('Régénération attendue avec objet porteur et valeurs.');
  const ids=new Set(gener?.ids),autres=scene.objets.filter(o=>!ids.has(o.id));
  const evaluer=q=>produireGraphe(q,64-autres.length,autres,memo,compter,grille);
  const anciens=new Map();
  let q=etape,verification;
  if(modifier){
    const original=JSON.parse(gener.source);
    const avant=evaluer(original);
    verification={calculs:avant.rapport.calculs,transformations:avant.rapport.transformations};
    // atan2 peut différer de quelques unités du dernier chiffre entre navigateur et Node.
    const margeAngle=original.noeuds.some(n=>n.type==='repartir')?1e-11:0;
    const egal=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
    for(const [i,o] of avant.objets.entries()){
      const x=scene.objets.find(v=>v.id===gener.ids[i]);
      if(!x||Object.keys(x.base).length!==Object.keys(o.base).length||x.prochainElement!==undefined||
         !Object.keys(o.base).every(k=>Object.hasOwn(x.base,k)&&egal(x.base[k],o.base[k]))||
         !egal(x.p,o.p)||!egal(x.s,o.s)||!x.r.every((v,j)=>Math.abs(v-o.r[j])<=margeAngle))
        throw Error('Sortie du graphe modifiée. Détacher le graphe pour conserver les éditions.');
      anciens.set(o.cle,{x,o,propres:gener.propres?.[i]??[]});
    }
    q={...original,valeurs:{...original.valeurs,...etape.valeurs}};
  }
  const {objets:sorties,rapport}=evaluer(q);
  if(verification)rapport.verification=verification;
  const source=JSON.stringify(q);
  if(new TextEncoder().encode(source).length>65536)throw Error('Graphe limité à 64 Kio.');
  const ajouts=[],propres=[],habillageUV=['damier','texture','carteRugosite','carteNormale','carteMetal','carteEmission'];
  for(const {cle,...nouveau} of sorties){
    const precedent=anciens.get(cle);
    const ecarts=[];
    if(precedent){
      const {x,o}=precedent;
      nouveau.id=x.id;
      // Les réglages propres à une instance priment sur les valeurs du graphe.
      for(const k of ['parent','cles','pile','visible','groupe'])nouveau[k]=x[k];
      for(const k of habillageUV)if(x[k]!==undefined)nouveau[k]=x[k];
      if(x.matieres){
        nouveau.matieres=x.matieres;nouveau.affectation=x.affectation;
        protegerLiaison(x,nouveau);
      }
      for(const k of ['rgb','metal','rough','opacite','emission','nom'])if(precedent.propres.includes(k)||JSON.stringify(x[k])!==JSON.stringify(o[k])){
        ecarts.push(k);nouveau[k]=x[k];
      }
      anciens.delete(cle);
    }else nouveau.id=prochain++;
    ajouts.push(nouveau);propres.push(ecarts);
  }
  for(const {x,o,propres} of anciens.values()){
    if(propres.length||x.matieres||habillageUV.some(k=>x[k]!==undefined)||['parent','cles','pile','visible','groupe','rgb','metal','rough','opacite','emission','nom'].some(k=>JSON.stringify(x[k])!==JSON.stringify(o[k]))||
       scene.objets.some(a=>a.parent===x.id))throw Error('Retrait d’une instance personnalisée ou parente interdit.');
  }
  const liste=ajouts.map(o=>o.id),actif=liste[0];
  ajouts[0].generateur={source,ids:liste};
  if(propres.some(a=>a.length))ajouts[0].generateur.propres=propres;
  const objets=modifier?scene.objets.flatMap(o=>o.id===tete.id?ajouts:ids.has(o.id)?[]:[o]):[...autres,...ajouts];
  return {objets,actif,prochain,rapport:{...rapport,ids:liste.slice(),retires:[...anciens.values()].map(({x})=>x.id)}};
}
