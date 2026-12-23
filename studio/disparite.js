function mesurerStereo(scene,req){
  const champs=['action','largeur','entraxe','convergence','temps','objet','maxDisparitePx','margePx'];
  if(req?.action!=='mesurerStereo'||Array.isArray(req)||Object.keys(req).some(k=>!champs.includes(k)))
    throw Error('Requête de mesure stéréo invalide.');
  const {action,largeur=640,entraxe,convergence,temps,objet,maxDisparitePx,margePx}=req;
  const hauteur=Math.round(.75*largeur);
  if(!Number.isInteger(largeur)||largeur<32||largeur>1600)throw Error('Largeur stéréo entre 32 et 1 600 pixels attendue.');
  if(maxDisparitePx!==undefined&&(!Number.isFinite(maxDisparitePx)||maxDisparitePx<0)||
     margePx!==undefined&&(!Number.isFinite(margePx)||margePx<0||margePx>hauteur/2))
    throw Error('Seuil de disparité ou marge stéréo invalide.');
  if(objet!==undefined&&(!Number.isSafeInteger(objet)||objet<=0||!scene.objets.some(o=>o.id===objet)))
    throw Error('Objet de mesure stéréo inconnu.');
  const camera=scene.plateau?.camera;
  if(!camera)throw Error('Caméra de plateau requise pour la mesure stéréo.');
  const instants=instantsControle(scene,temps);
  let decalagePx;
  // Toute la scène est évaluée, même pour la mesure d’un seul objet.
  const cout=mesh=>(2*mesh.pos.length+mesh.faces.length)/3;
  function verifierBudget(taille){
    if(taille*instants.length>8_000_000)throw Error('Budget stéréo de 8 millions de projections et triangles dépassé.');
  }
  verifierBudget(scene.objets.reduce((n,o)=>n+cout(o.base),0));
  const cache=new Map(),poses=[];
  function statistiques(sommets,derriere,horsCadre,min,max,verticale){
    const devant=sommets>derriere;
    return {sommets,derriere,horsCadre,minPx:devant?min:null,maxPx:devant?max:null,
      maxAbsoluPx:devant?Math.max(-min,max):null,verticaleMaxPx:devant?verticale:null};
  }
  for(const t of instants){
    const paire=camerasStereo(largeur,hauteur,cameraAuTemps(camera,t),entraxe,convergence);
    const {gauche,droite}=paire;
    decalagePx=paire.decalagePx;
    const elements=evaluerScene(scene,t,0,cache);
    if(!poses.length){
      let taille=0;
      for(const {mesh} of cache.values())taille+=cout(mesh);
      verifierBudget(taille);
    }
    let sommets=0,derriere=0,horsCadre=0,min=Infinity,max=-Infinity,verticale=0;
    for(const {id,pos} of elements){
      if(objet!==undefined&&id!==objet)continue;
      sommets+=pos.length/3;
      for(let i=0;i<pos.length;i+=3){
        const p=[pos[i],pos[i+1],pos[i+2]];
        const [xg,yg,zg]=gauche.projeter(p),[xd,yd,zd]=droite.projeter(p);
        if(zg<=0||zd<=0){
          if(maxDisparitePx!==undefined||margePx!==undefined)throw Error('Sommet derrière la caméra stéréo — objet '+id+' à '+t+' s.');
          derriere++;continue;
        }
        const dx=xd-xg,dy=Math.abs(yd-yg);
        if(!Number.isFinite(dx)||!Number.isFinite(dy))throw Error('Disparité hors plage numérique.');
        min=Math.min(min,dx);max=Math.max(max,dx);verticale=Math.max(verticale,dy);
        const marge=Math.min(xg,xd,yg,yd,largeur-xg,largeur-xd,hauteur-yg,hauteur-yd);
        if(marge<0)horsCadre++;
        if(maxDisparitePx!==undefined&&Math.abs(dx)>maxDisparitePx)throw Error('maxDisparitePx dépassé — objet '+id+' à '+t+' s.');
        if(margePx!==undefined&&marge<margePx)throw Error('margePx insuffisante — objet '+id+' à '+t+' s.');
      }
    }
    if(!sommets)throw Error('Aucun sommet visible à mesurer en stéréo à '+t+' s.');
    poses.push({temps:t,...statistiques(sommets,derriere,horsCadre,min,max,verticale)});
  }
  const devant=poses.filter(p=>p.minPx!==null);
  const somme=k=>poses.reduce((n,p)=>n+p[k],0);
  const bilan=statistiques(somme('sommets'),somme('derriere'),somme('horsCadre'),Math.min(...devant.map(p=>p.minPx)),
    Math.max(...devant.map(p=>p.maxPx)),Math.max(...devant.map(p=>p.verticaleMaxPx)));
  return {scene,rapport:{action,camera:camera.nom,largeur,hauteur,entraxe,convergence,decalagePx,...objet!==undefined?{objet}:{},...bilan,poses}};
}
