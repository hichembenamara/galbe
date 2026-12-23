// Oriente les coordonnées selon la caméra initiale et conserve sa direction pendant la translation.
function cadrerCamera(scene,etape,compter,cache=new Map()){
  const champs=['action','largeur','margePx','temps','objets'];
  if(etape?.action!=='cadrerCamera'||Array.isArray(etape)||Object.keys(etape).some(k=>!champs.includes(k)))
    throw Error('Requête de cadrage automatique invalide.');
  const {largeur,margePx=0}=etape,hauteur=Math.round(.75*largeur),margeTravail=margePx+.01;
  if(!Number.isInteger(largeur)||largeur<16||largeur>4096||!Number.isFinite(margePx)||margePx<0||margeTravail>=hauteur/2)
    throw Error('Largeur ou marge de cadrage invalide.');
  const temps=instantsControle(scene,etape.temps),visibles=new Set(scene.objets.filter(o=>o.visible).map(o=>o.id));
  const objets=etape.objets===undefined?[...visibles]:etape.objets;
  if(!Array.isArray(objets)||!objets.length||objets.length>64||new Set(objets).size!==objets.length||
      !Array.from(objets).every(id=>Number.isSafeInteger(id)&&visibles.has(id)))
    throw Error('De 1 à 64 identifiants distincts d’objets visibles attendus.');
  const selection=new Set(objets),initiale=scene.plateau?.camera;
  if(!initiale)throw Error('Caméra de plateau requise pour le cadrage.');
  verifierPlateau({camera:initiale});
  const axes=cameraPerspective(largeur,hauteur,initiale),f=largeur*initiale.focale/initiale.capteur;
  const cadre=cadrageRattle((largeur/2-margeTravail)/f,(hauteur/2-margeTravail)/f);
  let budgetVerifie=false;
  function* positions(){
    for(const t of temps){
      const pose=evaluerScene(scene,t,0,cache);
      if(!budgetVerifie){
        // evaluerScene transforme aussi les objets masqués. La topologie est constante sur les deux parcours.
        let taille=0;
        for(const {mesh} of cache.values())taille+=(mesh.pos.length+mesh.faces.length)/3;
        const cout=2*temps.length*taille;
        if(cout>8_000_000)throw Error('Budget de cadrage de 8 millions de sommets et triangles dépassé.');
        compter?.(cout);
        budgetVerifie=true;
      }
      for(const {id,pos} of pose)if(selection.has(id))yield pos;
    }
  }
  const {droite,haut,avant}=axes,[ox,oy,oz]=initiale.position;
  let sommets=0;
  for(const pos of positions()){
    const points=new Float64Array(pos.length);
    for(let i=0;i<pos.length;i+=3){
      const x=pos[i]-ox,y=pos[i+1]-oy,z=pos[i+2]-oz;
      points[i]=x*droite[0]+y*droite[1]+z*droite[2];
      points[i+1]=x*haut[0]+y*haut[1]+z*haut[2];
      points[i+2]=-(x*avant[0]+y*avant[1]+z*avant[2]);
    }
    cadre.ajouter(points);
    sommets+=pos.length/3;
  }
  const [dx,dy,reculMm]=cadre.finir();
  const deplacement=droite.map((v,i)=>dx*v+dy*haut[i]+reculMm*avant[i]);
  const translater=p=>p.map((v,i)=>v+deplacement[i]);
  const camera={...initiale,position:translater(initiale.position),cible:translater(initiale.cible)};
  verifierPlateau({camera});
  const vue=cameraPerspective(largeur,hauteur,camera);
  let margeObtenuePx=Infinity,proche=Infinity,loin=-Infinity;
  for(const pos of positions())for(let i=0;i<pos.length;i+=3){
    const [x,y,d]=vue.projeter([pos[i],pos[i+1],pos[i+2]]);
    if(d<.01-1e-9)throw Error('Profondeur de cadrage insuffisante après reprojection.');
    margeObtenuePx=Math.min(margeObtenuePx,x,y,largeur-x,hauteur-y);
    proche=Math.min(proche,d);loin=Math.max(loin,d);
  }
  if(margeObtenuePx<margePx)throw Error('Marge de cadrage insuffisante après reprojection.');
  return {camera,rapport:{action:etape.action,camera,largeur,hauteur,margePx,margeObtenuePx,
    temps:[...temps],objets:[...objets],sommets,reculMm,profondeursMm:[proche,loin]}};
}
