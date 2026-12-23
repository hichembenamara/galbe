// Pose figée à l’instant demandé. Les triangles sont ceux du maillage évalué en monde.
function alignerObjet(scene,o,e,compter,cache){
  const centre=[1/3,1/3,1/3];
  const {cible,face,faceCible,coin=0,coinCible=0,poids=centre,poidsCible=centre,jeuMm=0,torsion=0,temps=0}=e;
  if(!Number.isFinite(temps)||temps<0||temps>10||!Number.isSafeInteger(cible)||cible===o.id)
    throw Error('Cible distincte et temps de 0 à 10 s attendus.');
  if(o.attache||o.cles.length||o.pilotes||o.mouvement||scene.objets.some(x=>x.generateur?.ids.includes(o.id))||
     scene.actifs?.some(a=>a.liens.some(l=>l.objet===o.id)))
    throw Error('Libérer la pose de la source avant de l’aligner.');
  const ids=new Map(scene.objets.map(x=>[x.id,x]));
  for(let x=ids.get(cible);x;x=ids.get(x.attache?.cible??x.parent))if(x===o)throw Error('La cible dépend de la source.');
  function triangle(m,face){
    if(!m||!Number.isSafeInteger(face)||face<0||face>=m.faces.length/3)throw Error('Objet visible et indice de triangle valide attendus.');
    return [0,1,2].map(k=>{
      const i=m.faces[3*face+k]*3;
      return [m.pos[i],m.pos[i+1],m.pos[i+2]];
    });
  }
  compter(2*scene.objets.reduce((n,x)=>{
    const m=cache.get(x.id)?.mesh??x.base;
    return n+(m.pos.length+m.faces.length)/3;
  },0));
  const monde=evaluerScene(scene,temps,0,cache),a=monde.find(x=>x.id===o.id),b=triangle(monde.find(x=>x.id===cible),faceCible);
  const m=alignerRattle(triangle(a,face),b,poids,poidsCible,coin,coinCible,jeuMm,torsion);
  const tourner=v=>[0,3,6].map(i=>m[i]*v[0]+m[i+1]*v[1]+m[i+2]*v[2]);
  const produit=(u,v)=>u[0]*v[0]+u[1]*v[1]+u[2]*v[2];
  const croix=(u,v)=>[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
  const base=repereElements({...scene,actif:o.id},temps,cache);
  let p=tourner(base).map((v,i)=>v+m[9+i]);
  let axes=[3,6,9].map(k=>tourner([0,1,2].map(i=>base[k+i]-base[i])));
  if(o.parent){
    const parent=repereElements({...scene,actif:o.parent},temps,cache);
    const [x,y,z]=[3,6,9].map(k=>[0,1,2].map(i=>parent[k+i]-parent[i]));
    const lignes=[croix(y,z),croix(z,x),croix(x,y)],det=produit(x,lignes[0]);
    if(!(det>1e-12*Math.hypot(...x)*Math.hypot(...y)*Math.hypot(...z)))throw Error('Repère parent singulier.');
    const inverse=v=>lignes.map(l=>produit(l,v)/det);
    p=inverse(p.map((v,k)=>v-parent[k]));
    axes=axes.map(inverse);
  }
  // Une rotation monde sous un parent étiré peut exiger un cisaillement local.
  const [x,y,z]=axes.map((v,i)=>v.map(c=>c/o.s[i]));
  const h=Math.hypot(x[0],x[1]);
  const r=[h<1e-12?Math.atan2(-z[1],y[1]):Math.atan2(y[2],z[2]),Math.atan2(-x[2],h),
           h<1e-12?0:Math.atan2(x[1],x[0])].map(v=>v*180/Math.PI);
  const objets=scene.objets.map(x=>x===o?{...o,p,r}:x);
  const apres=evaluerScene({...scene,objets},temps,0,cache),sortie=apres.find(x=>x.id===o.id);
  const fixe=triangle(apres.find(x=>x.id===cible),faceCible);
  if(b.some((v,i)=>v.some((c,j)=>c!==fixe[i][j])))throw Error('L’alignement déplace aussi la cible.');
  let erreurMaxMm=0,deplacementMaxMm=0;
  for(let i=0;i<a.pos.length;i+=3){
    const v=a.pos.subarray(i,i+3),w=sortie.pos.subarray(i,i+3);
    const erreur=tourner(v).map((c,k)=>c+m[9+k]-w[k]);
    erreurMaxMm=Math.max(erreurMaxMm,Math.hypot(...erreur));
    deplacementMaxMm=Math.max(deplacementMaxMm,Math.hypot(v[0]-w[0],v[1]-w[1],v[2]-w[2]));
  }
  if(!(erreurMaxMm<=1e-6))throw Error('Alignement non rigide ou imprécis dans le repère parent.');
  return {objets,rapport:{cible,face,faceCible,temps,jeuMm,torsion,p,r,repere:'monde',matrice:Array.from(m),erreurMaxMm,deplacementMaxMm}};
}
