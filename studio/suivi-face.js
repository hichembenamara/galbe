function instantsAncrage(scene,o,cible,duree,fps,cuisson=false){
  const controles=2*Math.ceil(duree*fps)+1;
  // Un aller-retour entre deux poses peut aussi échapper au contrôle à mi-pas.
  const dependances=new Set([cible,o.id]),grille=new Map();
  for(let i=0;i<controles;i++){
    const t=duree*(i/(controles-1));
    grille.set(Math.fround(t),t);
  }
  for(const id of dependances){
    const x=scene.objets.find(a=>a.id===id);
    if(!x)continue;
    dependances.add(x.parent);
    if(x.attache)dependances.add(x.attache.cible);
    for(const pilote of x.pilotes??[])dependances.add(pilote.source);
    for(const t of instantsMouvement(x)){
      if(cuisson&&t>Math.fround(duree))throw Error('La durée de cuisson ne couvre pas toute l’animation du support.');
      if(t<duree&&!grille.has(t))grille.set(t,t);
      if(grille.size>4096)throw Error('Plus de 4 096 contrôles de suivi.');
    }
  }
  return Array.from(grille.values()).sort((a,b)=>a-b);
}

// Les poses locales cuites sont contrôlées dans le monde contre les matrices de Rattle.
function suivreFaceObjet(scene,o,e,compter,cache){
  const {duree,fps=30,toleranceMm=.1,cible,face,faceCible,jeuMm=0,torsion=0}=e;
  if(!Number.isFinite(duree)||duree<=0||duree>10||!Number.isInteger(fps)||fps<1||fps>30||
     !Number.isFinite(toleranceMm)||toleranceMm<0)throw Error('Durée, fps ou tolérance de suivi invalide.');
  if(o.squelette||o.formes||o.generateur)throw Error('Une source rigide sans squelette, forme ni générateur est requise.');
  const intervalles=Math.ceil(duree*fps),controles=2*intervalles+1;
  // Réaliser les piles une fois pour chiffrer toutes les évaluations avant le premier alignement.
  if(scene.objets.some(x=>x.pile.length&&(cache.get(x.id)?.pile!==x.pile||cache.get(x.id)?.base!==x.base)))evaluerScene(scene,0,0,cache);
  const taille=scene.objets.reduce((n,x)=>{
    const m=cache.get(x.id)?.mesh??x.base;
    return n+(m.pos.length+m.faces.length)/3;
  },0);
  const direct=o.attache===e,instants=instantsAncrage(scene,o,cible,duree,fps,direct);
  compter(4*instants.length*taille);
  const pistes=['p.x','p.y','p.z','r.x','r.y','r.z'].map(canal=>({canal,cles:[]}));
  const attentes=[];
  if(o.attache&&!direct)throw Error('Détacher ou cuire la liaison existante avant un autre suivi.');
  let p=o.p,r=o.r;
  for(let i=0;i<controles;i++){
    const t=i===controles-1?duree:duree*(i/(controles-1));
    let rapport;
    if(direct){
      evaluerScene(scene,t,0,cache);
      rapport=cache.get(o.id).pose;
    }else rapport=alignerObjet(scene,o,{...e,temps:t},()=>{},cache).rapport;
    attentes.push({t,m:rapport.matrice});
    p=rapport.p;
    r=deroulerEuler(matriceEuler(rapport.r),r);
    if(i%2===0)for(const [d,v] of [...p,...r].entries())pistes[d].cles.push({t,v,mode:'lineaire'});
  }
  const grille=new Set(attentes.map(x=>x.t));
  for(const t of instants){
    if(grille.has(t))continue;
    attentes.push({t,m:direct?null:alignerObjet(scene,o,{...e,temps:t},()=>{},cache).rapport.matrice});
  }
  const nom='Suivi de face';
  const suivi={...o,p,r,mouvement:{actions:[{nom,duree,pistes}],bandes:[{action:nom,debut:0,duree}],pilotes:[]}};
  delete suivi.attache;
  verifierMouvement(suivi);
  const objets=scene.objets.map(x=>x===o?suivi:x);
  const prochainObjet=scene.prochainObjet??1+Math.max(...objets.map(x=>x.id));
  const cuite={...scene,objets,prochainObjet,galbeScene:versionScene(objets,prochainObjet,scene.plateau,scene.actifs)};
  let deriveMaxMm=0;
  for(const {t,m} of attentes){
    evaluerScene(scene,t,0,cache);
    const avant=cache.get(o.id).monde.mesh.pos;
    evaluerScene(cuite,t,0,cache);
    const apres=cache.get(o.id).monde.mesh.pos;
    for(let i=0;i<avant.length;i+=3){
      const x=avant[i],y=avant[i+1],z=avant[i+2];
      const erreur=direct?Math.hypot(x-apres[i],y-apres[i+1],z-apres[i+2]):Math.hypot(m[0]*x+m[1]*y+m[2]*z+m[9]-apres[i],
        m[3]*x+m[4]*y+m[5]*z+m[10]-apres[i+1],m[6]*x+m[7]*y+m[8]*z+m[11]-apres[i+2]);
      deriveMaxMm=Math.max(deriveMaxMm,erreur);
    }
    if(!(deriveMaxMm<=toleranceMm))throw Error('Dérive du suivi de '+deriveMaxMm+' mm à '+t+' s au-delà de la tolérance de '+toleranceMm+' mm.');
  }
  return {objets,rapport:{cible,face,faceCible,jeuMm,torsion,duree,fps,cles:intervalles+1,controles:attentes.length,deriveMaxMm,toleranceMm}};
}

// glTF ne décrit pas une attache à trois sommets. Cuire uniquement la copie d'export.
function cuireAttaches(scene){
  verifierScene(scene);
  let budget=32000000;
  const compter=n=>{if((budget-=n)<0)throw Error('Budget de cuisson des attaches dépassé. Cuire les attaches séparément.')};
  const cache=new Map();
  const objets=scene.objets.map(o=>o.attache?
    suivreFaceObjet(scene,o,o.attache,compter,cache).objets.find(x=>x.id===o.id):o);
  return {...scene,objets,galbeScene:versionScene(objets,scene.prochainObjet,scene.plateau,scene.actifs)};
}
