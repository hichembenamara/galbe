// Coordonnées monde en mm. Z monte, la profondeur augmente vers l'observateur.
function projection(w,h,pose,centre,diametre,recul=4*diametre) {
  const {az,el,zoom,pan}=pose;
  const a=Math.cos(az), b=Math.sin(az), c=Math.cos(el), d=Math.sin(el);
  const droite=[a,b,0], haut=[-b*d,a*d,c], avant=[b*c,-a*c,d];
  const unit=Math.min(w,h)*zoom/diametre;
  const x0=w/2+unit*pan[0], y0=h/2+unit*pan[1];
  function projeter(p) {
    const x=p[0]-centre[0], y=p[1]-centre[1], z=p[2]-centre[2], f=b*x-a*y;
    return [x0+unit*(a*x+b*y), y0+unit*(d*f-c*z), unit*(c*f+d*z)];
  }
  const direction=avant.map(x=>-x);
  function rayon(x,y) {
    const u=(x-x0)/unit, v=(y0-y)/unit;
    return {origine:centre.map((k,i)=>k+u*droite[i]+v*haut[i]+recul*avant[i]),direction};
  }
  return {w,h,unit,droite,haut,avant,projeter,rayon};
}

// Les clés tiennent leurs extrémités. Le roulis est un angle déroulé en degrés.
function cameraAuTemps(camera,t){
  if(!camera?.cles)return camera;
  if(!Number.isFinite(t))throw Error('Temps de caméra non fini.');
  const {cles,...pose}=camera;
  const i=cles.findIndex(k=>k.t>=t),b=i<0?cles.at(-1):cles[i];
  if(i<=0||b.t===t)return {...pose,position:b.position.slice(),cible:b.cible.slice(),roulis:b.roulis};
  const a=cles[i-1],u=(t-a.t)/(b.t-a.t);
  const melanger=(v,w)=>v+(w-v)*u;
  const point=champ=>a[champ].map((v,k)=>melanger(v,b[champ][k]));
  return {...pose,position:point('position'),cible:point('cible'),roulis:melanger(a.roulis,b.roulis)};
}

// Caméra sténopé. La distance focale en pixels dépend de la largeur du capteur.
function reperePerspective(w,h,camera){
  const vec=v=>Array.isArray(v)&&v.length===3&&Number.isFinite(v[0])&&Number.isFinite(v[1])&&Number.isFinite(v[2]);
  if(!Number.isSafeInteger(w)||w<=0||!Number.isSafeInteger(h)||h<=0||
     typeof camera?.nom!=='string'||!camera.nom.trim()||!vec(camera.position)||!vec(camera.cible)||
     !Number.isFinite(camera.focale)||camera.focale<=0||!Number.isFinite(camera.capteur)||camera.capteur<=0||
     !Number.isFinite(camera.roulis))throw Error('Paramètres de caméra perspective invalides.');
  const axe=camera.position.map((v,i)=>v-camera.cible[i]);
  const distance=Math.hypot(...axe),f=w*(camera.focale/camera.capteur);
  if(!Number.isFinite(distance)||distance===0||!Number.isFinite(f)||f===0)
    throw Error('Axe ou focale de caméra dégénéré.');
  const avant=axe.map(v=>v/distance),[a,b,c]=avant;
  // Le dernier bit de hypot(a,b) varie entre V8 et WebKit et modifie la matrice JSON du GLB.
  const grand=Math.max(Math.abs(a),Math.abs(b)),rapport=grand?Math.min(Math.abs(a),Math.abs(b))/grand:0;
  const horizontal=grand*Math.sqrt(1+rapport*rapport);
  // Aux pôles, +X du monde sert de droite, projeté sur le plan image.
  const base=horizontal>1e-8?[-b/horizontal,a/horizontal,0]:
    [1-a*a,-a*b,-a*c].map(v=>v/Math.hypot(b,c));
  const [i,j,k]=base,verticale=[b*k-c*j,c*i-a*k,a*j-b*i];
  const angle=(camera.roulis%360)*Math.PI/180,cos=Math.cos(angle),sin=Math.sin(angle);
  const droite=base.map((v,n)=>cos*v+sin*verticale[n]);
  const haut=verticale.map((v,n)=>cos*v-sin*base[n]);
  return {avant,droite,haut,f};
}

function vuePerspective(w,h,camera,{avant,droite,haut,f},deport,decalagePx){
  const [a,b,c]=avant,x0=w/2+decalagePx;
  const origine=deport===0?camera.position.slice():camera.position.map((v,k)=>v+deport*droite[k]);
  function rayon(x,y){
    const u=(x-x0)/f,v=(h/2-y)/f;
    const dx=u*droite[0]+v*haut[0]-a,dy=u*droite[1]+v*haut[1]-b,dz=u*droite[2]+v*haut[2]-c;
    const norme=Math.hypot(dx,dy,dz);
    if(!Number.isFinite(norme)||!norme)throw Error('Rayon de caméra invalide.');
    return {origine,direction:[dx/norme,dy/norme,dz/norme]};
  }
  function rayonOuvert(x,y,lentilleX,lentilleY,miseAuPoint){
    const u=(x-x0)/f*miseAuPoint-lentilleX, v=(h/2-y)/f*miseAuPoint-lentilleY;
    const direction=avant.map((n,k)=>u*droite[k]+v*haut[k]-miseAuPoint*n);
    const norme=Math.hypot(...direction);
    if(!Number.isFinite(norme)||!norme)throw Error('Rayon de mise au point invalide.');
    return {origine:origine.map((n,k)=>n+lentilleX*droite[k]+lentilleY*haut[k]),
      direction:direction.map(n=>n/norme)};
  }
  function projeter(p){
    const x=p[0]-origine[0],y=p[1]-origine[1],z=p[2]-origine[2];
    const profondeur=-(a*x+b*y+c*z);
    if(!Number.isFinite(profondeur))throw Error('Profondeur de caméra non finie.');
    if(profondeur===0)return [null,null,0];
    const u=x0+f*((droite[0]*x+droite[1]*y+droite[2]*z)/profondeur);
    const v=h/2-f*((haut[0]*x+haut[1]*y+haut[2]*z)/profondeur);
    if(!Number.isFinite(u)||!Number.isFinite(v))throw Error('Projection hors plage numérique.');
    return [u,v,profondeur];
  }
  return {w,h,perspective:true,focale:camera.focale,droite,haut,avant,rayon,rayonOuvert,projeter};
}

function cameraPerspective(w,h,camera){
  return vuePerspective(w,h,camera,reperePerspective(w,h,camera),0,0);
}

function camerasStereo(w,h,camera,entraxe,convergence){
  if(!Number.isFinite(entraxe)||entraxe<0||entraxe>1e6||
     !Number.isFinite(convergence)||convergence<.01||convergence>1e7)
    throw Error('Entraxe ou convergence stéréo hors limites.');
  const repere=reperePerspective(w,h,camera),demi=entraxe/2;
  const decalagePx=repere.f*(demi/convergence);
  if(!Number.isFinite(decalagePx))throw Error('Décalage stéréo hors plage numérique.');
  // Le décentrement compense la translation de chaque œil sur le plan de convergence.
  return {gauche:vuePerspective(w,h,camera,repere,-demi,-decalagePx),
    droite:vuePerspective(w,h,camera,repere,demi,decalagePx),decalagePx};
}

function mesurerCadrage(scene,req){
  if(req?.action!=='mesurerCadrage'||Object.keys(req).some(k=>!['action','largeur','temps','points','margePx'].includes(k)))
    throw Error('Requête de cadrage invalide.');
  const {action,largeur=640,temps=scene.vue?.t??0,points=[],margePx}=req;
  if(!Number.isInteger(largeur)||largeur<16||largeur>4096||!Number.isFinite(temps)||temps<0||temps>10||
     margePx!==undefined&&(!Number.isFinite(margePx)||margePx<0))throw Error('Largeur, temps ou marge de cadrage invalide.');
  if(!Array.isArray(points)||points.length>128||!points.every(p=>Array.isArray(p)&&p.length===3&&
     Number.isFinite(p[0])&&Number.isFinite(p[1])&&Number.isFinite(p[2])))throw Error('Jusqu’à 128 points monde XYZ attendus.');
  const hauteur=Math.round(largeur*.75),camera=cameraAuTemps(scene.plateau?.camera,temps);
  if(!camera)throw Error('Caméra de plateau requise pour le cadrage.');
  const cam=cameraPerspective(largeur,hauteur,camera);
  const dedans=(x,y,marge)=>x>=marge&&y>=marge&&x<=largeur-marge&&y<=hauteur-marge;
  const projetes=points.map(monde=>{
    const [x,y,profondeurMm]=cam.projeter(monde);
    return {monde,ecran:profondeurMm>0?[x,y]:null,profondeurMm,dansCadre:profondeurMm>0&&dedans(x,y,0)};
  });
  const objets=evaluerScene(scene,temps).map(({id,nom,pos})=>{
    const min=[Infinity,Infinity],max=[-Infinity,-Infinity];
    let proche=Infinity,loin=-Infinity,horsCadre=0,derriere=0;
    for(let i=0;i<pos.length;i+=3){
      const [x,y,d]=cam.projeter([pos[i],pos[i+1],pos[i+2]]);
      proche=Math.min(proche,d);loin=Math.max(loin,d);
      if(margePx!==undefined&&(d<=0||!dedans(x,y,margePx)))
        throw Error('Cadrage hors marge — '+nom+' (sommet '+i/3+', marge '+margePx+' px).');
      if(d<=0){derriere++;horsCadre++;continue}
      min[0]=Math.min(min[0],x);min[1]=Math.min(min[1],y);
      max[0]=Math.max(max[0],x);max[1]=Math.max(max[1],y);
      if(!dedans(x,y,0))horsCadre++;
    }
    const sommets=pos.length/3;
    return {id,nom,sommets,bornesPx:derriere===sommets?null:{min,max},profondeursMm:[proche,loin],horsCadre,derriere};
  });
  return {scene,rapport:{action,camera:camera.nom,largeur,hauteur,temps,points:projetes,objets}};
}
