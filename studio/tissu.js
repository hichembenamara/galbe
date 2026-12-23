// Coefficients des deux points les plus proches. Les poids négatifs désignent la seconde primitive.
function contactsTissu(faces,aretes,fixe,marge) {
  const borner=t=>Math.max(0,Math.min(1,t));
  const diff=(p,i,j)=>[p[i]-p[j],p[i+1]-p[j+1],p[i+2]-p[j+2]];
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const croix=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  // Une réserve de projection de 0,5 % laisse converger les contraintes voisines.
  const epsilon=marge*1e-8,cible=marge*1.005;
  const stats={autoDistanceMm:marge,autoDistanceMinMm:null,autoPenetrationMaxMm:0,
    contactsSommetTriangle:0,contactsAreteArete:0};
  function parcourir(p,corriger,etiquette) {
    let minimum=Infinity;
    function paire(ids,poids,type) {
      // Calcul en coordonnées relatives, y compris pour un objet loin de l’origine.
      const ecart=[0,0,0];
      let masse=0;
      for(let i=0;i<4;i++){
        for(let j=0;j<3;j++)ecart[j]+=poids[i]*(p[ids[i]+j]-p[ids[0]+j]);
        if(!fixe[ids[i]/3])masse+=poids[i]*poids[i];
      }
      const d=Math.hypot(...ecart);
      minimum=Math.min(minimum,d);
      if(!corriger||d>=cible||!masse)return;
      if(d===0)throw Error('Tissu — auto-contact singulier, réduire le déplacement par sous-pas.');
      stats[type]++;
      const gain=(cible-d)/(d*masse);
      for(let i=0;i<4;i++)if(!fixe[ids[i]/3])
        for(let j=0;j<3;j++)p[ids[i]+j]+=gain*poids[i]*ecart[j];
    }
    for(let f=0;f<faces.length;f+=3){
      const a=3*faces[f],b=3*faces[f+1],c=3*faces[f+2];
      for(let i=0;i<p.length;i+=3){
        if(i===a||i===b||i===c)continue;
        // La projection se trouve dans une des sept régions de Voronoï du triangle.
        const ab=diff(p,b,a),ac=diff(p,c,a),ap=diff(p,i,a),bp=diff(p,i,b),cp=diff(p,i,c);
        const d1=dot(ab,ap),d2=dot(ac,ap),d3=dot(ab,bp),d4=dot(ac,bp),d5=dot(ab,cp),d6=dot(ac,cp);
        const va=d3*d6-d5*d4,vb=d5*d2-d1*d6,vc=d1*d4-d3*d2;
        let u=0,v=0;
        if(d1<=0&&d2<=0){ /* sommet A */ }
        else if(d3>=0&&d4<=d3)u=1;
        else if(vc<=0&&d1>=0&&d3<=0)u=d1/(d1-d3);
        else if(d6>=0&&d5<=d6)v=1;
        else if(vb<=0&&d2>=0&&d6<=0)v=d2/(d2-d6);
        else if(va<=0&&d4>=d3&&d5>=d6){v=(d4-d3)/(d4-d3+d5-d6);u=1-v;}
        else{u=vb/(va+vb+vc);v=vc/(va+vb+vc);}
        paire([i,a,b,c],[1,u+v-1,-u,-v],'contactsSommetTriangle');
      }
      if(!corriger){
        // Une arête peut transpercer l’intérieur sans toucher un sommet ni une autre arête.
        const ab=diff(p,b,a),ac=diff(p,c,a);
        for(const {a:i,b:j} of aretes){
          if([a,b,c].includes(i)||[a,b,c].includes(j))continue;
          const dir=diff(p,j,i),h=croix(dir,ac),det=dot(ab,h);
          if(!det)continue;
          const ai=diff(p,i,a),u=dot(ai,h)/det,q=croix(ai,ab),v=dot(dir,q)/det,t=dot(ac,q)/det;
          if(u>=0&&v>=0&&u+v<=1&&t>=0&&t<=1)minimum=0;
        }
      }
    }
    for(let i=0;i<aretes.length;i++)for(let j=i+1;j<aretes.length;j++){
      const {a,b}=aretes[i],{a:c,b:d}=aretes[j];
      if(a===c||a===d||b===c||b===d)continue;
      const u=diff(p,b,a),v=diff(p,d,c),w=diff(p,a,c);
      const uu=dot(u,u),vv=dot(v,v),uv=dot(u,v),uw=dot(u,w),vw=dot(v,w);
      const normal=croix(u,v),det=dot(normal,normal);
      let s=det?borner(dot(croix(v,w),normal)/det):0,t=(uv*s+vw)/vv;
      if(t<0){t=0;s=borner(-uw/uu);}
      if(t>1){t=1;s=borner((uv-uw)/uu);}
      paire([a,b,c,d],[1-s,s,t-1,-t],'contactsAreteArete');
    }
    if(!corriger&&!(minimum>=marge-epsilon))
      throw Error('Tissu — séparation insuffisante '+etiquette+' ('+minimum+' mm, minimum '+marge+' mm).');
    if(!corriger&&Number.isFinite(minimum)&&etiquette!=='au sous-pas'){
      stats.autoDistanceMinMm=Math.min(stats.autoDistanceMinMm??Infinity,minimum);
      stats.autoPenetrationMaxMm=Math.max(stats.autoPenetrationMaxMm,marge-minimum);
    }
  }
  function verifierPas(p,avant){
    if(p.length===9&&faces.length===3)return;
    // Le diamètre des déplacements relatifs borne le rapprochement de deux points barycentriques.
    const bas=[Infinity,Infinity,Infinity],haut=[-Infinity,-Infinity,-Infinity];
    for(let i=0;i<p.length;i++){
      const j=i%3,d=p[i]-avant[i];
      bas[j]=Math.min(bas[j],d);haut[j]=Math.max(haut[j],d);
    }
    if(Math.hypot(...haut.map((v,j)=>v-bas[j]))>=marge-epsilon)
      throw Error('Tissu — déplacement relatif trop grand pour certifier le sous-pas d’auto-collision.');
    parcourir(p,false,'au sous-pas');
  }
  return {parcourir,verifierPas,stats};
}

// Drapeau ou vêtement triangulé. Les contacts et forces suivent le repère local de la base.
function tissuScene(scene,etape,compter){
  const exiger=(ok,msg)=>{if(!ok)throw Error('Tissu — '+msg+'.')};
  const champs=(o,noms)=>o&&Object.prototype.toString.call(o)==='[object Object]'&&
    Object.keys(o).every(k=>noms.includes(k)&&o[k]!==undefined);
  const nombre=(x,min,max)=>Number.isFinite(x)&&x>=min&&x<=max;
  const vec=(v,max)=>Array.isArray(v)&&v.length===3&&Array.from(v).every(x=>nombre(x,-max,max));
  exiger(champs(etape,['action','objet','epingles','obstacles','sol','vent','gravite','duree','poses','iterations','autoCollision'])&&
    etape.action==='tissu','étape inconnue ou champ invalide');
  const {objet,epingles,obstacles=[],sol=null,vent=[0,0,0],gravite=[0,0,-9810],duree=1,poses=8,iterations=8}=etape;
  const auto=etape.autoCollision;
  exiger(auto===undefined||(champs(auto,['distanceMm'])&&nombre(auto.distanceMm,.001,1000)),
    'autoCollision attend une distanceMm de 0,001 à 1 000 mm');
  const o=scene.objets.find(x=>x.id===objet);
  exiger(Number.isSafeInteger(objet)&&o,'objet introuvable');
  exiger(!o.cles.length&&!o.generateur&&!o.mouvement&&!o.squelette&&!o.formes&&!o.pile.length,
    'détacher le graphe, la pile, les clés, le squelette, les formes ou le mixage existants');
  exiger(!scene.objets.some(x=>x.generateur?.ids.includes(objet)),'détacher le graphe du maillage');
  exiger(nombre(duree,.001,10)&&Number.isInteger(poses)&&nombre(poses,1,8)&&Number.isInteger(iterations)&&
    nombre(iterations,1,32),'durée de 0,001 à 10 s, une à huit poses et une à 32 itérations attendues');
  exiger(vec(vent,1e5)&&vec(gravite,1e5)&&(sol===null||nombre(sol,-1e6,1e6)),'vent, gravité ou hauteur du sol invalides');
  exiger(Array.isArray(obstacles)&&obstacles.length<=16&&Array.from(obstacles).every(b=>champs(b,['type','centre','rayon'])&&
    (b.type===undefined||b.type==='sphere')&&vec(b.centre,1e6)&&nombre(b.rayon,.001,1e6)),'obstacle sphérique invalide');
  const {pos:repos,faces}=o.base,n=repos.length/3;
  exiger(n>=3&&faces.length>=3&&Number.isInteger(n)&&faces.length%3===0,'maillage triangulé attendu');
  exiger(Array.isArray(epingles)&&epingles.length<n&&Array.from(epingles).every(i=>Number.isInteger(i)&&i>=0&&i<n)&&
    new Set(epingles).size===epingles.length,'épingles valides et distinctes et au moins un sommet libre attendus');
  const sousPas=Math.max(1,Math.ceil(duree*120/poses)),pas=sousPas*poses,dt=duree/pas;
  compter(n+faces.length);
  const fixe=new Uint8Array(n),present=new Uint8Array(n),aretes=[],flexions=[],voisins=new Map();
  for(const i of epingles)fixe[i]=1;
  function verifierSurface(p){
    for(let i=0;i<faces.length;i+=3){
      const a=3*faces[i],b=3*faces[i+1],c=3*faces[i+2];
      const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2];
      const u=p[c]-p[a],v=p[c+1]-p[a+1],w=p[c+2]-p[a+2];
      exiger(Math.hypot(y*w-z*v,z*u-x*w,x*v-y*u)>0,'triangle dégénéré');
    }
  }
  verifierSurface(repos);
  const longueur=(p,a,b)=>Math.hypot(p[a]-p[b],p[a+1]-p[b+1],p[a+2]-p[b+2]);
  function contrainte(i,j){
    const a=3*i,b=3*j,longueurRepos=longueur(repos,a,b);
    exiger(longueurRepos>0,'arête de longueur nulle');
    const wa=1-fixe[i],wb=1-fixe[j],somme=wa+wb||1;
    return {a,b,longueurRepos,wa:wa/somme,wb:wb/somme};
  }
  for(let f=0;f<faces.length;f+=3)for(let k=0;k<3;k++){
    const i=faces[f+k],j=faces[f+(k+1)%3],oppose=faces[f+(k+2)%3];
    const cle=Math.min(i,j)*n+Math.max(i,j);
    present[i]=1;
    if(!voisins.has(cle)){
      voisins.set(cle,oppose);
      aretes.push(contrainte(i,j));
    }else{
      const autre=voisins.get(cle);
      exiger(autre>=0&&autre!==oppose,'arête non-manifold ou face dupliquée');
      voisins.set(cle,-1);
      // Une liaison souple entre les sommets opposés résiste à la flexion du pli.
      if(longueur(repos,3*autre,3*oppose)>0)flexions.push(contrainte(autre,oppose));
    }
  }
  exiger(present.every(Boolean),'sommet isolé');
  const echantillons=2*poses+1,libres=n-epingles.length,contacts=obstacles.length+(sol!==null?1:0);
  compter(pas*(n+faces.length/3+iterations*(aretes.length+flexions.length+libres*contacts))+
    echantillons*(faces.length/3+aretes.length+n*(1+contacts)+poses*libres));
  let pli;
  if(auto){
    const triangles=faces.length/3,e=aretes.length;
    const paires=n*triangles+e*(e-1)/2;
    compter(paires*pas*iterations+(paires+e*triangles)*(pas+echantillons+1)+pas*n);
    pli=contactsTissu(faces,aretes,fixe,auto.distanceMm);
    pli.parcourir(repos,false,'au repos');
  }
  const pos=repos.slice(),avant=repos.slice(),force=new Float64Array(repos.length),poidsAir=new Float64Array(n);
  const souffle=vent.some(x=>x!==0),amortissement=Math.exp(-2.5*dt);
  function pression(){
    force.fill(0);poidsAir.fill(0);
    for(let f=0;f<faces.length;f+=3){
      const a=3*faces[f],b=3*faces[f+1],c=3*faces[f+2];
      const u=pos[b]-pos[a],v=pos[b+1]-pos[a+1],w=pos[b+2]-pos[a+2];
      const x=pos[c]-pos[a],y=pos[c+1]-pos[a+1],z=pos[c+2]-pos[a+2];
      const nx=v*z-w*y,ny=w*x-u*z,nz=u*y-v*x,aire=Math.hypot(nx,ny,nz);
      if(!aire)continue;
      const intensite=(vent[0]*nx+vent[1]*ny+vent[2]*nz)/aire;
      for(let k=0;k<3;k++){
        const i=faces[f+k];poidsAir[i]+=aire;
        force[3*i]+=intensite*nx;force[3*i+1]+=intensite*ny;force[3*i+2]+=intensite*nz;
      }
    }
  }
  function relacher(liaisons,raideur,inverser){
    for(let k=0;k<liaisons.length;k++){
      const {a,b,longueurRepos,wa,wb}=liaisons[inverser?liaisons.length-1-k:k];
      const d=longueur(pos,a,b);
      if(!d)continue;
      const facteur=raideur*(1-longueurRepos/d);
      for(let j=0;j<3;j++){
        const correction=(pos[b+j]-pos[a+j])*facteur;
        pos[a+j]+=wa*correction;pos[b+j]-=wb*correction;
      }
    }
  }
  function penetration(p,a){
    let valeur=sol===null?0:Math.max(0,sol-p[a+2]);
    for(const {centre:[x,y,z],rayon} of obstacles)
      valeur=Math.max(valeur,rayon-Math.hypot(p[a]-x,p[a+1]-y,p[a+2]-z));
    return valeur;
  }
  for(let a=0;a<repos.length;a+=3)exiger(penetration(repos,a)<1e-8,'sommet dans un obstacle au repos');
  function contact(a){
    for(const {centre:[x,y,z],rayon} of obstacles){
      const dx=pos[a]-x,dy=pos[a+1]-y,dz=pos[a+2]-z,d=Math.hypot(dx,dy,dz);
      const u=pos[a]-avant[a],v=pos[a+1]-avant[a+1],w=pos[a+2]-avant[a+2];
      const ox=avant[a]-x,oy=avant[a+1]-y,oz=avant[a+2]-z;
      const trajet=u*u+v*v+w*w,approche=-(ox*u+oy*v+oz*w),exces=ox*ox+oy*oy+oz*oz-rayon*rayon;
      // Au-delà du point le plus proche, le plan du premier impact empêche de ressortir de l’autre côté.
      if(exces>=0&&approche>0&&approche<trajet){
        const disc=approche*approche-trajet*exces;
        if(disc>0){
          const t=exces/(approche+Math.sqrt(disc));
          const nx=(ox+t*u)/rayon,ny=(oy+t*v)/rayon,nz=(oz+t*w)/rayon;
          const recul=rayon-(dx*nx+dy*ny+dz*nz);
          pos[a]+=recul*nx;pos[a+1]+=recul*ny;pos[a+2]+=recul*nz;
          continue;
        }
      }
      if(d<rayon){
        pos[a]=x+(d?dx/d:0)*rayon;pos[a+1]=y+(d?dy/d:0)*rayon;pos[a+2]=z+(d?dz/d:1)*rayon;
      }
    }
    if(sol!==null)pos[a+2]=Math.max(pos[a+2],sol);
  }
  const indices=Uint32Array.from(fixe.keys()).filter(i=>!fixe[i]),formes=[];
  const temps=k=>k===poses?duree:k*duree/poses;
  for(let s=1;s<=pas;s++){
    if(souffle)pression();
    for(const i of indices)for(let j=0;j<3;j++){
      const a=3*i+j,p=pos[a],air=poidsAir[i]?force[a]/poidsAir[i]:0;
      pos[a]+=(p-avant[a])*amortissement+(gravite[j]+air)*dt*dt;avant[a]=p;
    }
    for(let tour=0;tour<iterations;tour++){
      const inverse=(tour+s)%2;
      relacher(flexions,.035,inverse);relacher(aretes,1,inverse);
      if(pli)pli.parcourir(pos,true);
      if(contacts)for(const i of indices)contact(3*i);
    }
    if(pli)pli.verifierPas(pos,avant);
    if(s%sousPas===0){
      const k=s/sousPas,delta=new Float64Array(3*libres);
      for(let i=0;i<libres;i++)for(let j=0;j<3;j++)delta[3*i+j]=pos[3*indices[i]+j]-repos[3*indices[i]+j];
      formes.push({nom:'Tissu '+k,indices,delta,poids:k===poses?1:0});
    }
  }
  const anime=animerFormes(o,formes,'Drapé',duree);
  const rapport={repere:'local',sommets:n,aretes:aretes.length,epingles:epingles.length,poses,pas,echantillons,
    etirementMax:0,erreurEpinglesMm:0,penetrationMaxMm:0,deplacementMaxMm:0};
  for(let k=0;k<echantillons;k++){
    const p=poserPeau(anime,temps(k/2));
    verifierSurface(p);
    if(pli)pli.parcourir(p,false,k%2?'à mi-pose':'à la clé');
    for(let i=0;i<n;i++){
      const a=3*i,d=Math.hypot(p[a]-repos[a],p[a+1]-repos[a+1],p[a+2]-repos[a+2]);
      if(fixe[i])rapport.erreurEpinglesMm=Math.max(rapport.erreurEpinglesMm,d);
      rapport.penetrationMaxMm=Math.max(rapport.penetrationMaxMm,penetration(p,a));
      rapport.deplacementMaxMm=Math.max(rapport.deplacementMaxMm,d);
    }
    for(const {a,b,longueurRepos} of aretes)
      rapport.etirementMax=Math.max(rapport.etirementMax,longueur(p,a,b)/longueurRepos-1);
  }
  if(pli)Object.assign(rapport,pli.stats);
  return {objets:scene.objets.map(x=>x===o?anime:x),rapport};
}
