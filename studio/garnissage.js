// Les racines sont tirées au repos. Le parent transmet les transformations monde.
function garnirScene(scene,e,attribuer,compter,champs){
  const fibres=e.type==='fibres',commun=['action','type','objet','nom','nombre','graine','axe','densite','variation','attendu','suivi','distanceMinMm'];
  if(!fibres&&e.type!=='instances')throw Error('Garnissage par fibres ou instances attendu.');
  champs(e,[...commun,...(fibres?['longueur','rayon','pointe','courbure','gravite','bruit','segments','cotes']:
    ['modele','rotation','echelle','decalage'])],'le garnissage');
  const {nombre,graine,axe=[1,0,0],variation=0,nom=fibres?'Fibres':'Semis',rotation=0,echelle=1,decalage=0}=e;
  const borne=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
  if(!Number.isInteger(nombre)||!borne(nombre,1,20000)||!Number.isInteger(graine)||!borne(graine,0,4294967295)||
     typeof nom!=='string'||!nom.trim()||nom.length>60||!Array.isArray(axe)||axe.length!==3||
     !Array.from(axe).every(x=>borne(x,-1e6,1e6))||Math.hypot(...axe)===0||
     !borne(variation,0,fibres?1:.99)||!borne(rotation,0,180)||!borne(echelle,.001,1000)||!borne(decalage,-1e6,1e6))
    throw Error('Nom, nombre de candidats, graine, axe ou variations invalides.');
  const support=scene.objets.find(o=>o.id===e.objet),modele=scene.objets.find(o=>o.id===e.modele);
  if(!support||support.pile.length)throw Error('Support existant sans pile attendu.');
  const suivi=e.suivi;
  if(suivi!==undefined){
    champs(suivi,['duree','cadence','toleranceMm',fibres?'maxEcartMm':'maxAngleDeg'],'le suivi de surface');
    const {duree,cadence,toleranceMm}=suivi;
    if(!borne(duree,.001,10)||!Number.isInteger(cadence)||!borne(cadence,1,30)||!borne(toleranceMm,0,1e6))
      throw Error('Suivi de surface : durée de 0,001 à 10 s, cadence entière de 1 à 30 et tolérance en mm attendues.');
    if(!support.squelette&&!support.formes)throw Error('Suivi inutile sur un support sans formes ni squelette.');
    if(suivi.maxEcartMm!==undefined&&!borne(suivi.maxEcartMm,0,1e6)||
       suivi.maxAngleDeg!==undefined&&!borne(suivi.maxAngleDeg,0,180))throw Error('Seuil de suivi invalide.');
  }else if(support.formes||support.squelette)throw Error('Support déformable : préciser le suivi des formes et du squelette.');
  if(!fibres&&(!modele||modele===support))throw Error('Modèle distinct du support attendu.');
  const concerne=id=>id===e.objet||id===e.modele;
  if(scene.objets.some(o=>o.generateur?.ids.some(concerne))||scene.actifs?.some(a=>a.liens.some(l=>concerne(l.objet))))
    throw Error('Détacher les graphes et actifs concernés avant garnissage.');
  let champ=null;
  if(e.densite!==undefined){
    const c=champAttribut(support.base,nomAttribut(e.densite),'sommets');
    if(c.type==='vecteur')throw Error('La densité attend un nombre ou une sélection par sommet.');
    champ=c.type==='selection'?Float64Array.from(c.valeurs):c.valeurs;
  }
  const {longueur=6,rayon=.12,pointe=.1,courbure=0,gravite=0,bruit=0,segments=4,cotes=4}=e;
  const param=fibres?[longueur,rayon,pointe,courbure,gravite,variation,bruit,segments,cotes]:null;
  const objets=scene.objets.slice(),budget=200000-objets.reduce((n,o)=>n+o.base.faces.length/3,0);
  const {distanceMinMm=0}=e;
  if(!borne(distanceMinMm,0,1e6))throw Error('Distance minimale de 0 à 1 000 000 mm attendue.');
  compter(nombre*(distanceMinMm?45:18)+support.base.pos.length+support.base.faces.length);
  const {racines,base,apresDensite}=garnirRattle(support.base,champ,nombre,graine,axe,param,budget,distanceMinMm);
  const retenues=racines.length/17;
  if(e.attendu!==undefined&&e.attendu!==retenues)throw Error('Nombre de racines inattendu : '+retenues+'.');
  const triangles=(fibres?base.faces.length:modele.base.faces.length*retenues)/3;
  const sommets=(fibres?base.pos.length:modele.base.pos.length*retenues)/3;
  if(objets.length+(fibres?1:retenues)>64||triangles>budget||sommets+objets.reduce((n,x)=>n+x.base.pos.length/3,0)>300000)
    throw Error('Garnissage au-delà des limites de la scène (64 objets, 200 000 triangles, 300 000 sommets).');
  compter(triangles+sommets);
  const ids=[];
  if(fibres){
    const id=attribuer(objets);
    objets.push({...objetScene(id,nom,base),parent:support.id,groupe:support.groupe});ids.push(id);
  }else for(const copie of semerInstances(modele,support,racines,{nom,rotation,echelle,variation,decalage})){
    const id=attribuer(objets);objets.push({...copie,id});ids.push(id);
  }
  let mesure;
  if(suivi){
    const {duree,cadence,toleranceMm}=suivi,n=Math.ceil(duree*cadence-1e-10);
    const temps=Array.from({length:2*n+1},(_,i)=>i===2*n?duree:i*duree/(2*n));
    compter(temps.length*(support.base.pos.length/3+12*retenues+(fibres?sommets:0)));
    const poses=echantillonnerAncrages(support,racines,temps);
    const debut=scene.objets.length;
    const disponibles=600000-scene.objets.reduce((s,o)=>s+(o.formes??[]).reduce((a,f)=>a+f.indices.length,0),0);
    const r=fibres?suivreToison(objets[debut],racines,temps,poses,cotes,disponibles):
      suivreInstances(objets.slice(debut),racines,temps,poses);
    if(!Number.isFinite(r.deriveMm)||r.deriveMm>toleranceMm)
      throw Error('Dérive des racines de '+r.deriveMm+' mm au-delà de la tolérance de '+toleranceMm+' mm.');
    if(fibres&&(!Number.isFinite(r.ecartMm)||r.ecartMm>suivi.maxEcartMm))
      throw Error('Écart des fibres de '+r.ecartMm+' mm hors tolérance.');
    if(!fibres&&(!Number.isFinite(r.angleDeg)||r.angleDeg>suivi.maxAngleDeg))
      throw Error('Rotation des instances hors tolérance ('+r.angleDeg+'°).');
    objets.splice(debut,ids.length,...(fibres?[r.objet]:r.objets));
    const finSupport=Math.max(0,...(support.mouvement?.bandes??[]).map(b=>b.debut+b.duree),
      ...(support.squelette?.os??[]).map(b=>b.cles.at(-1)?.t??0),
      ...(support.squelette?.ik??[]).map(c=>c.cibles.at(-1).t));
    mesure={...suivi,controles:temps.length,deriveMm:r.deriveMm,finSupport,
      ...(fibres?{formes:r.objet.formes?.length??0,ecartMm:r.ecartMm}:{cles:n+1,angleDeg:r.angleDeg})};
  }
  const apercu=[];
  for(let i=0;i<(suivi&&!fibres?retenues:Math.min(16,retenues));i++){
    const r=racines.subarray(17*i,17*i+17);
    apercu.push({rang:r[16],face:r[0],poids:[...r.slice(1,4)],p:[...r.slice(4,7)],normale:[...r.slice(7,10)],densite:r[13]});
  }
  return {objets,rapport:{support:e.objet,type:e.type,graine,candidats:nombre,racines:retenues,ids,triangles,sommets,apercu,
    ...distanceMinMm?{distanceMinMm,apresDensite,ecartes:apresDensite-retenues}:{},
    ...mesure?{suivi:mesure}:{}}};
}
