// Ajustement local de pose à intrinsèques fixes, dans le repère droite/haut/arrière.
function calerCamera(camera,etape,compter){
  const champs=(o,cles)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>cles.includes(k));
  if(!champs(etape,['action','largeur','points','maxPx'])||etape.action!=='calerCamera')
    throw Error('Requête de calage invalide.');
  const {largeur,points,maxPx:seuil=1}=etape;
  if(!Number.isInteger(largeur)||largeur<16||largeur>4096||!Number.isFinite(seuil)||seuil<0)
    throw Error('Largeur ou seuil du calage invalide.');
  const vecteur=(v,n)=>Array.isArray(v)&&v.length===n&&Array.from(v).every(Number.isFinite);
  if(!Array.isArray(points)||points.length<6||points.length>128||
     !Array.from(points).every(p=>champs(p,['monde','ecran'])&&vecteur(p.monde,3)&&vecteur(p.ecran,2)))
    throw Error('Le calage requiert 6 à 128 correspondances monde XYZ et écran XY finies.');
  if(new Set(points.map(p=>p.monde.join(','))).size<6)throw Error('Six repères monde distincts sont requis.');
  verifierPlateau({camera});
  const hauteur=Math.round(largeur*.75),f=largeur*camera.focale/camera.capteur;
  const distance=Math.hypot(...camera.cible.map((v,i)=>v-camera.position[i]));
  const scalaire=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
  const croix=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const six=()=>Array(6).fill(0);

  function mesurer(pose){
    compter?.(points.length);
    const vue=cameraPerspective(largeur,hauteur,pose),normal=Array.from({length:6},six),second=six();
    let somme=0,maxPx=0;
    for(const {monde,ecran} of points){
      const [u,v,d]=vue.projeter(monde);
      if(d<=0)return null;
      const x=(u-largeur/2)/f,y=(hauteur/2-v)/f,du=ecran[0]-u,dv=ecran[1]-v;
      somme+=du*du+dv*dv;
      maxPx=Math.max(maxPx,Math.hypot(du,dv));
      // Dérivées en pixels pour les trois translations (mm) puis trois rotations locales (rad).
      const ju=[-f/d,0,-f*x/d,-f*x*y,f*(1+x*x),f*y];
      const jv=[0,f/d,f*y/d,f*(1+y*y),-f*x*y,f*x];
      for(let i=0;i<6;i++){
        second[i]+=ju[i]*du+jv[i]*dv;
        for(let j=0;j<=i;j++)normal[i][j]+=ju[i]*ju[j]+jv[i]*jv[j];
      }
    }
    if(!Number.isFinite(somme))throw Error('Erreur de calage hors plage numérique.');
    return {vue,normal,second,somme,maxPx};
  }

  // Cholesky de la matrice normalisée. Contrôler son rang avant tout amortissement.
  function resoudre(normal,second,facteurs,lambda){
    const l=Array.from({length:6},six);
    for(let i=0;i<6;i++){
      for(let j=0;j<=i;j++){
        let v=normal[i][j]/facteurs[i]/facteurs[j];
        for(let k=0;k<j;k++)v-=l[i][k]*l[j][k];
        if(i===j){
          if(!(v+lambda>1e-12))throw Error('Calage dégénéré ou mal conditionné.');
          l[i][i]=Math.sqrt(v+lambda);
        }else l[i][j]=v/l[j][j];
      }
    }
    const pas=second.map((v,i)=>v/facteurs[i]);
    for(let i=0;i<6;i++){
      for(let j=0;j<i;j++)pas[i]-=l[i][j]*pas[j];
      pas[i]/=l[i][i];
    }
    for(let i=5;i>=0;i--){
      for(let j=i+1;j<6;j++)pas[i]-=l[j][i]*pas[j];
      pas[i]/=l[i][i];
    }
    return pas.map((v,i)=>v/facteurs[i]);
  }

  function deplacer(pose,vue,pas){
    const axes=[vue.droite,vue.haut,vue.avant];
    const monde=(v,i)=>axes.reduce((s,axe,j)=>s+v[j]*axe[i],0);
    const position=pose.position.map((v,i)=>v+monde(pas,i));
    const rotation=pas.slice(3),r=position.map((_,i)=>monde(rotation,i)/2);
    // Quaternion proportionnel à (1,r), sans singularité aux pôles de la caméra.
    function tourner(axe){
      const a=croix(r,axe),b=croix(r,a),k=2/(1+scalaire(r,r));
      return axe.map((v,i)=>v+k*(a[i]+b[i]));
    }
    const arriere=tourner(vue.avant),droite=tourner(vue.droite);
    const cible=position.map((v,i)=>v-distance*arriere[i]);
    if(![...position,...cible].every(v=>Number.isFinite(v)&&Math.abs(v)<=1e6))return null;
    const candidate={...pose,position,cible,roulis:0};
    const base=cameraPerspective(largeur,hauteur,candidate);
    candidate.roulis=Math.atan2(scalaire(droite,base.haut),scalaire(droite,base.droite))*180/Math.PI;
    return candidate;
  }

  let pose=camera,mesure=mesurer(pose),lambda=.001;
  if(!mesure)throw Error('Un repère est sur ou derrière la caméra initiale.');
  for(let iterations=0;iterations<=50;iterations++){
    const {normal,second,vue,somme,maxPx}=mesure;
    const facteurs=normal.map((ligne,i)=>Math.sqrt(ligne[i]));
    resoudre(normal,second,facteurs,0);
    if(Math.max(...second.map((v,i)=>Math.abs(v)/facteurs[i]))<=1e-7*Math.max(1,Math.sqrt(somme))){
      if(maxPx>seuil)throw Error('Erreur maximale de reprojection supérieure au seuil de calage.');
      verifierPlateau({camera:pose});
      return {camera:pose,rapport:{action:etape.action,camera:pose.nom,largeur,hauteur,points:points.length,
        rmsPx:Math.sqrt(somme/points.length),maxPx,iterations}};
    }
    if(iterations===50)break;
    const candidate=deplacer(pose,vue,resoudre(normal,second,facteurs,lambda));
    const essai=candidate&&mesurer(candidate);
    if(essai&&essai.somme<somme){
      pose=candidate;mesure=essai;lambda=Math.max(1e-12,lambda/4);
    }else lambda*=8;
  }
  throw Error('Le calage de la caméra n’a pas convergé.');
}
