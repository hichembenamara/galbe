// Les opérandes sont figés en millimètres monde, même s’ils sont masqués.
function sourcesSurface(scene,ids,temps,cache){
  if(!Number.isFinite(temps)||temps<0||temps>10||new Set(ids).size!==ids.length||
     ids.some(id=>!scene.objets.some(o=>o.id===id)))
    throw Error('Objets distincts existants et instant entre 0 et 10 s attendus.');
  const objets=scene.objets.map(o=>({...o,visible:ids.includes(o.id)}));
  const monde=evaluerScene({...scene,objets},temps,0,cache);
  return ids.map(id=>monde.find(m=>m.id===id));
}

function bilanEcart([,allerMm,retourMm,rmsMm,echantillons],seuil){
  const maxMm=Math.max(allerMm,retourMm);
  if(seuil!==undefined){
    if(!Number.isFinite(seuil)||seuil<0)throw Error('Écart maximal positif ou nul attendu.');
    if(maxMm>seuil)throw Error('Écart de surface mesuré de '+maxMm+' mm supérieur au seuil de '+seuil+' mm.');
  }
  return {allerMm,retourMm,maxMm,rmsMm,echantillons};
}

function construireSurface(scene,e,attribuer,compter,grille,cache,champs){
  const {action,objet,temps=scene.vue?.t??0,masquerSources=true,detail=36,angle=60,
         force=1,lissage=0,iterations=1,decalage=0}=e;
  const options={
    booleen:['operation','outil','detail'],solidifier:['epaisseur','decalage','constant'],
    remailler:['detail','ecartMaxMm'],reduire:['cible','angle','ecartMaxMm'],
    niveaux:['cibles','angle','ecartMaxMm'],
    enveloppe:[],couperPlan:['normale','decalage'],
    reparer:['maxCotes','diametreMaxMm','erreurPlanMm'],
    projeterSurface:['reference','force','lissage','iterations','ecartMaxMm']
  };
  const reparation=action==='reparer',coupe=action==='couperPlan';
  const serie=action==='niveaux',projection=action==='projeterSurface',binaire=action==='booleen';
  champs(e,['action','objet','nom','temps',...options[action],...serie?[]:['masquerSources']],action);
  if(typeof masquerSources!=='boolean'||e.nom!==undefined&&
     (typeof e.nom!=='string'||!e.nom.trim()||e.nom.length>(serie?75:80)))throw Error('Nom ou visibilité invalide.');
  if(binaire&&!['union','intersection','difference'].includes(e.operation))throw Error('Booléen inconnu.');
  if(action==='solidifier'&&e.constant!==undefined&&typeof e.constant!=='boolean')
    throw Error('Épaisseur constante à préciser par un booléen.');
  const mode=binaire?e.operation:projection?'projeter':serie?'reduire':action;
  if(binaire||mode==='remailler'){
    if(!Number.isInteger(detail)||detail<12||detail>96)throw Error('Détail de 12 à 96 attendu.');
    grille(detail);
    compter((detail+1)**3);
  }
  const {maxCotes=32,diametreMaxMm,erreurPlanMm=0.0001}=e;
  if(reparation&&(!Number.isInteger(maxCotes)||maxCotes<3||maxCotes>256||
     !Number.isFinite(diametreMaxMm)||diametreMaxMm<=0||diametreMaxMm>4e6||
     !Number.isFinite(erreurPlanMm)||erreurPlanMm<0||erreurPlanMm>1))
    throw Error('Réparation avec 3 à 256 côtés, diamètre maximal positif jusqu’à 4 000 000 mm et erreur de plan de 0 à 1 mm.');
  const ids=binaire?[objet,e.outil]:projection?[objet,e.reference]:[objet];
  const [a,b]=sourcesSurface(scene,ids,temps,cache);
  const cibles=serie?e.cibles:[e.cible],triangles=a.faces.length/3;
  if(!Array.isArray(cibles)||!cibles.length||cibles.length>8||mode==='reduire'&&
     cibles.some((v,i)=>!Number.isInteger(v)||v<4||v>(i?cibles[i-1]-1:triangles)))
    throw Error('Une à huit cibles entières décroissantes, de 4 triangles à la taille de la source.');
  if(scene.objets.length+cibles.length>64)throw Error('Trop d’objets dans la scène.');
  const objets=scene.objets.map(o=>!serie&&masquerSources&&ids.includes(o.id)?{...o,visible:false}:o);
  const niveaux=[],source=scene.objets.find(o=>o.id===objet);
  const realisee=projection&&source.pile.length?appliquerPileObjet(source):source;
  const cage=projection?realisee.base:null;
  const cartes=['damier','texture','carteRugosite','carteNormale','carteMetal','carteEmission'];
  const nonTransferes=['squelette','formes','mouvement','pilotes','cles',...projection?[]:['uv','coutures','epingles','attributs','matieres',...cartes]]
    .filter(k=>k==='cles'?source.cles.length:source.base[k]!==undefined||source[k]!==undefined);
  for(const [i,cible] of cibles.entries()){
    const args=mode==='enveloppe'?[]:reparation?[maxCotes,diametreMaxMm,erreurPlanMm]:mode==='reduire'?[cible,angle]:projection?[force,lissage,iterations]:
      mode==='solidifier'?[e.epaisseur,decalage,e.constant?1:0]:[detail];
    if(!args.every(Number.isFinite))throw Error('Paramètres numériques de surface attendus.');
    compter((triangles+(b?b.faces.length/3:0))*(projection?iterations:2));
    const {pos,faces,bilan}=coupe?sectionRattle(a,e.normale,decalage):calculerSurface(a,b,mode,...args);
    compter((pos.length+faces.length)/3);
    const ecart=!coupe&&!reparation&&bilan[4]?bilanEcart(bilan,e.ecartMaxMm):undefined;
    const id=attribuer(objets);
    const nom=serie?(e.nom??source.nom.slice(0,75))+'_LOD'+(i+1):e.nom??(source.nom+' · '+mode).slice(0,80);
    const piece=objetScene(id,nom,cage?{...cage,pos}:{pos,faces});
    Object.assign(piece,{groupe:source.groupe,rgb:[...source.rgb],rough:source.rough,metal:source.metal,visible:!serie});
    if(source.emission)piece.emission=source.emission;
    if(source.opacite!==undefined)piece.opacite=source.opacite;
    if(cage&&source.matieres)Object.assign(piece,{matieres:source.matieres,affectation:realisee.affectation});
    if(cage)for(const k of [...cartes,'prochainElement','couleurActive'])if(source[k]!==undefined)piece[k]=source[k];
    objets.push(piece);
    niveaux.push({objet:id,triangles:faces.length/3,sommets:pos.length/3,
      ...(coupe?{section:{contours:bilan[0],trianglesAjoutes:bilan[1],aireMm2:bilan[2],
        volumeAvantMm3:bilan[3],volumeApresMm3:bilan[4]}}:{}),
      ...(reparation?{trous:bilan[0],trianglesAjoutes:bilan[1],trianglesRetournes:bilan[2],
        coquesRetournees:bilan[3],cavites:bilan[4]}:{}),
      ...(mode==='solidifier'&&e.constant?{constant:true}:{}),
      ...(mode==='enveloppe'?{sommetsSource:a.pos.length/3,repere:'monde'}:{}),
      ...(mode==='reduire'?{cible,atteint:faces.length/3<=cible}:{}),
      ...(binaire||mode==='remailler'?{pasMm:bilan[0]}:{}),...(ecart?{ecart}:{})});
  }
  const actif=serie?objet:niveaux[0].objet;
  return {objets,actif,rapport:{sources:ids,temps,trianglesSource:triangles,nonTransferes,
    ...(serie?{niveaux}:niveaux[0]),...(binaire?{operation:mode}:{})}};
}
