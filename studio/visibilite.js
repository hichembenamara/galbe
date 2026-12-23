// Le remplissage pair-impair utilise les centres de pixels, avec les bords gauche et haut inclus.
function masqueCibleVisibilite(points,w,h){
  if(!Array.isArray(points)||points.length<3||points.length>128)
    throw Error('Cible attendue en pixels avec 3 à 128 sommets.');
  const n=points.length;
  for(const p of points)if(!Array.isArray(p)||p.length!==2||!Number.isFinite(p[0])||!Number.isFinite(p[1])||
      p[0]<0||p[0]>w||p[1]<0||p[1]>h)throw Error('Sommet de la cible hors image ou invalide.');
  const orient=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  const separes=(a,b,c,d,k)=>Math.max(a[k],b[k])<Math.min(c[k],d[k])||Math.max(c[k],d[k])<Math.min(a[k],b[k]);
  let aire=0;
  for(let i=0;i<n;i++){
    const a=points[i],b=points[(i+1)%n],c=points[(i+2)%n];
    if(a[0]===b[0]&&a[1]===b[1]||orient(a,b,c)===0&&(a[0]-b[0])*(c[0]-b[0])+(a[1]-b[1])*(c[1]-b[1])>0)
      throw Error('Arête nulle ou repliée dans la cible.');
    aire+=a[0]*b[1]-a[1]*b[0];
    for(let j=i+2;j<n;j++){
      if(i===0&&j===n-1)continue;
      const p=points[j],q=points[(j+1)%n];
      if(!separes(a,b,p,q,0)&&!separes(a,b,p,q,1)&&
         Math.sign(orient(a,b,p))*Math.sign(orient(a,b,q))<=0&&Math.sign(orient(p,q,a))*Math.sign(orient(p,q,b))<=0)
        throw Error('La cible doit être un polygone simple.');
    }
  }
  if(!aire)throw Error('Cible d’aire nulle.');
  const masque=new Uint8Array(w*h),coupes=[];
  let pixels=0;
  for(let y=0;y<h;y++){
    coupes.length=0;
    const cy=y+.5;
    for(let i=0;i<n;i++){
      const [x0,y0]=points[i],[x1,y1]=points[(i+1)%n];
      if((y0>cy)!==(y1>cy))coupes.push(x0+(cy-y0)/(y1-y0)*(x1-x0));
    }
    coupes.sort((a,b)=>a-b);
    for(let i=0;i<coupes.length;i+=2){
      const debut=Math.ceil(coupes[i]-.5),fin=Math.ceil(coupes[i+1]-.5);
      masque.fill(1,y*w+debut,y*w+fin);
      pixels+=fin-debut;
    }
  }
  return {masque,pixels};
}

function instantsControle(scene,temps=scene.vue?.t??0){
  const instants=Array.isArray(temps)?temps:[temps];
  if(!instants.length||instants.length>61)throw Error('De 1 à 61 temps attendus.');
  for(let i=0;i<instants.length;i++)
    if(!Number.isFinite(instants[i])||instants[i]<0||instants[i]>10||i&&instants[i]<=instants[i-1])
      throw Error('Temps entre 0 et 10 s, strictement croissants.');
  return instants;
}

function mesurerVisibilite(scene,req){
  const champs=['action','objet','largeur','temps','cible','minVisible','minIoU','minPixels'];
  if(req?.action!=='mesurerVisibilite'||Object.keys(req).some(k=>!champs.includes(k)))throw Error('Requête de visibilité invalide.');
  const {action,objet,largeur=320,temps,cible,minVisible,minIoU,minPixels}=req;
  if(!Number.isSafeInteger(objet)||objet<=0||!scene.objets.some(o=>o.id===objet))throw Error('Objet de visibilité inconnu.');
  if(!Number.isInteger(largeur)||largeur<32||largeur>1600)throw Error('Largeur de visibilité entre 32 et 1 600 pixels attendue.');
  const hauteur=Math.round(largeur*.75),instants=instantsControle(scene,temps);
  if([minVisible,minIoU].some(v=>v!==undefined&&(!Number.isFinite(v)||v<0||v>1))||
     minIoU!==undefined&&cible===undefined||minPixels!==undefined&&(!Number.isSafeInteger(minPixels)||minPixels<0))
    throw Error('Seuil de visibilité invalide ou cible manquante pour minIoU.');
  // Deux masques par pose. Le polygone est balayé une seule fois pour toute la séquence.
  const nbPixels=largeur*hauteur,n=instants.length;
  if(2*n*nbPixels+(cible===undefined?0:nbPixels+hauteur*Math.min(cible?.length??0,128))>12_000_000)
    throw Error('Budget de visibilité de 12 millions de pixels et intersections de balayage dépassé.');
  const verifierGeometrie=taille=>{
    if(n*taille>8_000_000)throw Error('Budget de visibilité de 8 millions de sommets et triangles cumulés dépassé.');
  };
  const cout=(mesh,id)=>(mesh.pos.length+mesh.faces.length)/3*(id===objet?2:1);
  verifierGeometrie(scene.objets.reduce((total,o)=>total+cout(o.base,o.id),0));
  if(!scene.plateau?.camera)throw Error('Caméra de plateau requise pour la visibilité.');
  const reference=cible===undefined?null:masqueCibleVisibilite(cible,largeur,hauteur);
  const poses=[],cache=new Map();
  function ajouterPixel(b,x,y){
    if(!b)return {min:[x,y],max:[x,y]};
    b.min[0]=Math.min(b.min[0],x);b.min[1]=Math.min(b.min[1],y);
    b.max[0]=Math.max(b.max[0],x);b.max[1]=Math.max(b.max[1],y);
    return b;
  }
  for(const t of instants){
    const camera=cameraPerspective(largeur,hauteur,cameraAuTemps(scene.plateau.camera,t));
    const elements=evaluerScene(scene,t,0,cache);
    if(!poses.length){
      let taille=0;
      for(const [id,{mesh}] of cache)taille+=cout(mesh,id);
      verifierGeometrie(taille);
    }
    const element=elements.find(o=>o.id===objet);
    const seul=element&&creerBVHRendu(geometrieScene([element]));
    const tous=element&&elements.length>1?geometrieScene(elements):null;
    const bvh=tous&&creerBVHRendu(tous),parObjet=new Map();
    let projetes=0,visibles=0,intersection=0,bornesPx=null,bornesEcartPx=null;
    for(let y=0;y<hauteur;y++)for(let x=0;x<largeur;x++){
      let visible=false;
      if(seul){
        const {origine:[ox,oy,oz],direction:[dx,dy,dz]}=rayonCentralRendu(camera,x,y);
        if(seul.tracer(ox,oy,oz,dx,dy,dz,Infinity,false)<Infinity){
          projetes++;
          let id=objet;
          if(bvh){
            const distance=bvh.tracer(ox,oy,oz,dx,dy,dz,Infinity,false);
            if(distance===Infinity)throw Error('Projection incohérente de l’objet '+objet+' à '+t+' s.');
            id=idObjetRendu(tous,bvh.idx[bvh.impact.p]);
          }
          visible=id===objet;
          if(visible){visibles++;bornesPx=ajouterPixel(bornesPx,x,y)}
          else parObjet.set(id,(parObjet.get(id)??0)+1);
        }
      }
      if(reference){
        const attendu=reference.masque[y*largeur+x]===1;
        if(visible&&attendu)intersection++;
        if(visible!==attendu)bornesEcartPx=ajouterPixel(bornesEcartPx,x,y);
      }
    }
    const occultants=Array.from(parObjet,([objet,pixels])=>({objet,pixels})).sort((a,b)=>b.pixels-a.pixels||a.objet-b.objet);
    const pose={temps:t,projetes,visibles,occultes:projetes-visibles,visibilite:projetes?visibles/projetes:0,occultants,bornesPx};
    if(reference){
      const manquants=reference.pixels-intersection,excedents=visibles-intersection,union=reference.pixels+excedents;
      if(!union)throw Error('Union vide pour l’objet '+objet+' à '+t+' s.');
      Object.assign(pose,{intersection,union,iou:intersection/union,manquants,excedents,ecartPx:manquants+excedents,bornesEcartPx});
    }
    for(const [nom,valeur,min] of [['minVisible',pose.visibilite,minVisible],['minPixels',visibles,minPixels],['minIoU',pose.iou,minIoU]])
      if(min!==undefined&&valeur<min)throw Error('Objet '+objet+' à '+t+' s : '+nom+' non atteint ('+valeur+' < '+min+').');
    poses.push(pose);
  }
  return {scene,rapport:{action,objet,largeur,hauteur,poses}};
}
