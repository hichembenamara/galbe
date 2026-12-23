// Les deux repères sont construits sur les sommets évalués en millimètres monde.
function mesurerAncrage(scene,req,champs){
  champs(req,['action','objet','face','cible','faceCible','coin','coinCible','poids','poidsCible',
    'jeuMm','torsion','duree','fps','toleranceMm','toleranceDeg'],'la mesure d’ancrage');
  const centre=[1/3,1/3,1/3];
  const {action,objet,face,cible,faceCible,coin=0,coinCible=0,poids=centre,poidsCible=centre,
    jeuMm=0,torsion=0,duree,fps=30,toleranceMm,toleranceDeg}=req;
  const source=scene.objets.find(o=>o.id===objet);
  if(![objet,cible].every(Number.isSafeInteger)||!source||objet===cible||!scene.objets.some(o=>o.id===cible))
    throw Error('Deux objets distincts et existants attendus.');
  if(!Number.isFinite(duree)||duree<=0||duree>10||!Number.isInteger(fps)||fps<1||fps>30||
    [toleranceMm,toleranceDeg].some(v=>v!==undefined&&(!Number.isFinite(v)||v<0)))
    throw Error('Durée, fps ou tolérance de mesure d’ancrage invalide.');
  const temps=instantsAncrage(scene,source,cible,duree,fps),cache=new Map();
  if(temps.length>4096)throw Error('Plus de 4 096 contrôles d’ancrage.');
  function budget(){
    const taille=scene.objets.reduce((n,o)=>{
      const m=cache.get(o.id)?.mesh??o.base;
      return n+(m.pos.length+m.faces.length)/3;
    },0);
    if(taille*temps.length>8_000_000)throw Error('Budget de mesure d’ancrage dépassé.');
  }
  function triangle(m,face){
    if(!Number.isSafeInteger(face)||face<0||face>=m.faces.length/3)throw Error('Indice de triangle invalide.');
    return [0,1,2].map(k=>{
      const i=m.faces[3*face+k]*3;
      return [m.pos[i],m.pos[i+1],m.pos[i+2]];
    });
  }
  const produit=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const difference=(a,b)=>a.map((v,k)=>v-b[k]);
  const croix=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const unite=v=>{const longueur=Math.hypot(...v);return v.map(x=>x/longueur);};
  const tangente=(a,i)=>unite(difference(a[(i+1)%3],a[i]));
  const normale=a=>unite(croix(tangente(a,0),unite(difference(a[2],a[0]))));
  const deg=180/Math.PI;
  function ancre(a,p){
    const somme=p[0]+p[1]+p[2];
    return [0,1,2].map(k=>a[0][k]+(p[1]*(a[1][k]-a[0][k])+p[2]*(a[2][k]-a[0][k]))/somme);
  }
  let pireDerive,pireAngle,jeuMinMm=Infinity,jeuMaxMm=-Infinity;
  budget();
  for(const [i,t] of temps.entries()){
    const [ma,mb]=sourcesSurface(scene,[objet,cible],t,cache);
    if(!i)budget();
    const a=triangle(ma,face),b=triangle(mb,faceCible);
    const m=alignerRattle(a,b,poids,poidsCible,coin,coinCible,jeuMm,torsion);
    const na=normale(a),nb=normale(b),delta=difference(ancre(a,poids),ancre(b,poidsCible));
    const jeu=produit(delta,nb),deriveMm=Math.hypot(...delta.map((v,k)=>v-jeuMm*nb[k]));
    const angleDeg=deg*Math.atan2(Math.hypot(m[7]-m[5],m[2]-m[6],m[3]-m[1]),m[0]+m[4]+m[8]-1);
    const opposee=nb.map(v=>-v),axe=croix(na,opposee),sin=Math.hypot(...axe),cos=produit(na,opposee);
    const inclinaisonDeg=deg*Math.atan2(sin,cos);
    const x=tangente(a,coin),attendue=[0,3,6].map(k=>produit(m.subarray(k,k+3),x));
    // Redresser la normale par le plus court arc. Au demi-tour exact, tourner autour de la tangente source.
    let redressee=x;
    if(sin>32*Number.EPSILON){
      const u=axe.map(v=>v/sin),ux=croix(u,x),uxu=produit(u,x)*(1-cos);
      redressee=x.map((v,k)=>cos*v+sin*ux[k]+uxu*u[k]);
    }
    const erreurTorsionDeg=deg*Math.atan2(produit(nb,croix(attendue,redressee)),produit(attendue,redressee));
    const point={temps:t,deriveMm,angleDeg,jeuMm:jeu,inclinaisonDeg,erreurTorsionDeg};
    if(!pireDerive||deriveMm>pireDerive.deriveMm)pireDerive=point;
    if(!pireAngle||angleDeg>pireAngle.angleDeg)pireAngle=point;
    jeuMinMm=Math.min(jeuMinMm,jeu);
    jeuMaxMm=Math.max(jeuMaxMm,jeu);
  }
  const deriveMaxMm=pireDerive.deriveMm,angleMaxDeg=pireAngle.angleDeg;
  if(toleranceMm!==undefined&&deriveMaxMm>toleranceMm)
    throw Error('Dérive d’ancrage de '+deriveMaxMm+' mm à '+pireDerive.temps+' s au-delà de '+toleranceMm+' mm.');
  if(toleranceDeg!==undefined&&angleMaxDeg>toleranceDeg)
    throw Error('Orientation d’ancrage de '+angleMaxDeg+'° à '+pireAngle.temps+' s au-delà de '+toleranceDeg+'°.');
  return {scene,rapport:{action,objet,face,cible,faceCible,coin,coinCible,poids,poidsCible,jeuMm,torsion,
    duree,fps,controles:temps.length,deriveMaxMm,angleMaxDeg,jeuMinMm,jeuMaxMm,pireDerive,pireAngle}};
}
