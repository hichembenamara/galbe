// Un coin par indice de face. La couture du coin relie celui-ci au suivant.
function suivantUV(i){return i%3===2?i-2:i+1}
function areteUV(f,i){
  const a=f[i],b=f[suivantUV(i)];
  return Math.min(a,b)*300000+Math.max(a,b);
}
function areteContinueUV(faces,uv,i,j){
  const a=suivantUV(i),b=suivantUV(j),sens=faces[i]===faces[j];
  const egal=(p,q)=>uv[2*p]===uv[2*q]&&uv[2*p+1]===uv[2*q+1];
  return egal(i,sens?j:b)&&egal(a,sens?b:j);
}

function verifierCoutures({faces,coutures}){
  const marques=new Set();
  for(let i=0;i<faces.length;i++)if(coutures[i])marques.add(areteUV(faces,i));
  for(let i=0;i<faces.length;i++)if(!coutures[i]&&marques.has(areteUV(faces,i)))
    throw Error('Couture UV incohérente entre deux faces.');
}

function verifierEpinglesUV({faces,uv,epingles},json=false){
  if(epingles===undefined)return;
  if(!(json?Array.isArray(uv):uv instanceof Float32Array)||uv.length!==2*faces?.length||
     !(json?Array.isArray(epingles):epingles instanceof Uint8Array)||epingles.length!==faces.length||
     !epingles.includes(1)||epingles.some(x=>x!==0&&x!==1))throw Error('Épingles UV invalides.');
}

function conserverEpinglesUV(avant,apres,correspondance){
  if(!avant.epingles&&!avant.attributs)return apres;
  const memes=avant.faces.length===apres.faces.length&&
    (avant.faces===apres.faces||avant.faces.every((v,i)=>apres.faces[i]===v));
  if(avant.attributs){
    if(correspondance)apres={...apres,attributs:propagerAttributs(avant,apres,correspondance)};
    else if(memes&&avant.pos.length===apres.pos.length)apres={...apres,attributs:avant.attributs};
    else throw Error('Aucune correspondance fiable pour les attributs de cette base. Opération annulée.');
  }
  if(!avant.epingles)return apres;
  if(correspondance&&apres.uv){
    const marques=Uint8Array.from(correspondance.coins,i=>i<0?0:avant.epingles[i]);
    if(marques.reduce((s,v)=>s+v,0)!==avant.epingles.reduce((s,v)=>s+v,0))
      throw Error('Libérer les épingles UV des coins à supprimer.');
    return {...apres,epingles:marques};
  }
  if(!apres.uv||!memes)
    throw Error('Cette opération ferait perdre les épingles UV. Libérer les coins avant de continuer.');
  return {...apres,epingles:avant.epingles};
}

function indicesEpinglesUV(base){
  const indices=[];
  base.epingles?.forEach((v,i)=>{if(v)indices.push(i)});
  return indices;
}

function epinglerUV(base,indices,marquer){
  if(!(base.uv instanceof Float32Array)||base.uv.length!==2*base.faces?.length)throw Error('Aucune carte UV.');
  if(!Array.isArray(indices)||!indices.length)throw Error('Choisis au moins un coin UV.');
  if(typeof marquer!=='boolean')throw Error('Marquage d’épingle invalide.');
  verifierEpinglesUV(base);
  const {epingles:anciennes,...resultat}=base;
  const epingles=anciennes?.slice()||new Uint8Array(base.faces.length),choisis=new Set();
  for(const i of indices){
    if(!Number.isInteger(i)||i<0||i>=epingles.length)throw Error('Coin UV inconnu.');
    if(choisis.has(i))throw Error('Coin UV répété.');
    choisis.add(i);
    epingles[i]=+marquer;
  }
  if(epingles.includes(1))resultat.epingles=epingles;
  return resultat;
}

// Axe Z de la boîte locale entière. U part de +X vers +Y et peut dépasser 1
// près de la coupure. Chaque triangle occupe le complément du plus grand arc vide.
function projeterRevolutionUV(base,mode,selection){
  const {pos,faces}=base,nt=faces.length/3;
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for(let i=0;i<pos.length;i++){
    const d=i%3,x=pos[i];
    if(!Number.isFinite(x))throw Error('Position non finie pour la projection UV.');
    min[d]=Math.min(min[d],x);max[d]=Math.max(max[d],x);
  }
  const tailles=max.map((v,d)=>v-min[d]),diametre=Math.max(tailles[0],tailles[1]);
  if(!tailles.every(Number.isFinite)||!tailles[2])throw Error('Axe Z sans étendue finie.');
  if(!diametre)throw Error('Projection sans rayon.');
  const centre=min.map((v,d)=>v+tailles[d]/2);
  const choisies=new Set(selection);
  if(!Array.isArray(selection)||choisies.size!==selection.length||
     Array.from(choisies).some(t=>!Number.isInteger(t)||t<0||t>=nt))throw Error('Sélection de faces invalide.');
  const partiel=choisies.size>0&&choisies.size<nt;
  const uv=partiel?(base.uv?.slice()||projeterUV(base,'boite').uv):new Float32Array(2*faces.length);
  const cylindre=mode==='cylindre',tol=diametre*Number.EPSILON*4;
  for(let t=0;t<nt;t++){
    if(partiel&&!choisies.has(t))continue;
    const i=3*t,points=[],angles=[];
    for(let k=i;k<i+3;k++){
      if(base.epingles?.[k])throw Error('Libérer les épingles UV des faces à projeter.');
      const j=3*faces[k],x=pos[j]-centre[0],y=pos[j+1]-centre[1],z=pos[j+2]-centre[2];
      const rayon=Math.hypot(x,y);
      if(!Number.isFinite(rayon)||!Number.isFinite(z))throw Error('Coordonnées de projection non finies.');
      if(!cylindre&&rayon<=tol&&z===0)throw Error('Sommet au centre de la sphère, sans rayon.');
      let u=null;
      if(rayon>tol){
        u=Math.atan2(y,x)/(2*Math.PI);
        if(u<0)u+=1;
        angles.push(u);
      }
      points.push({x,y,z,rayon,u});
    }
    if(!angles.length)throw Error('Face sans rayon autour de l’axe Z.');
    // Les capuchons horizontaux utilisent XY, vu de dessus ou de dessous.
    if(cylindre&&points.every(p=>p.z===points[0].z)){
      const sens=points[0].z<0?-1:1;
      points.forEach(({x,y},k)=>{uv[2*(i+k)]=.5+sens*x/diametre;uv[2*(i+k)+1]=.5+y/diametre});
      continue;
    }
    angles.sort((a,b)=>a-b);
    let debut=angles[0],vide=1+debut-angles[angles.length-1];
    for(let k=1;k<angles.length;k++){
      const arc=angles[k]-angles[k-1];
      if(arc>vide){vide=arc;debut=angles[k]}
    }
    const derouler=u=>u<debut?u+1:u;
    const pole=angles.reduce((s,u)=>s+derouler(u),0)/angles.length;
    points.forEach(({z,rayon,u},k)=>{
      uv[2*(i+k)]=u===null?pole:derouler(u);
      uv[2*(i+k)+1]=cylindre?(pos[3*faces[i+k]+2]-min[2])/tailles[2]:.5+Math.atan2(z,rayon)/Math.PI;
    });
  }
  if(!uv.every(Number.isFinite))throw Error('Coordonnées UV non finies.');
  const resultat={...base,uv,coutures:base.coutures?.slice()||new Uint8Array(faces.length)};
  const topo=topologieElements(base),ecarts=new Set(discontinuitesUV(resultat,topo));
  const tracer=new Set();
  for(let i=0;i<faces.length;i++)
    if(ecarts.has(topo.coins[i])&&(!partiel||choisies.has(Math.floor(i/3))))tracer.add(topo.coins[i]);
  for(let i=0;i<faces.length;i++)if(tracer.has(topo.coins[i]))resultat.coutures[i]=1;
  return resultat;
}

// Projection locale. Les six directions de la boîte occupent six cases distinctes.
function projeterUV(base,mode,selection=[]){
  if(mode==='cylindre'||mode==='sphere')return projeterRevolutionUV(base,mode,selection);
  const {pos,faces}=base,axe=['yz','xz','xy'].indexOf(mode),boite=mode==='boite';
  if(!boite&&axe<0)throw Error('Projection inconnue.');
  const partiel=selection.length>0&&selection.length<faces.length/3;
  const uv=partiel?(base.uv?.slice()||projeterUV(base,'boite').uv):new Float32Array(2*faces.length);
  const nombre=partiel?selection.length:faces.length/3;
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for(let j=0;j<nombre;j++){
    const i=3*(partiel?selection[j]:j);
    if(!Number.isInteger(i)||i<0||i>=faces.length)throw Error('Face hors limites.');
    for(let k=i;k<i+3;k++)for(let d=0;d<3;d++){
      const v=pos[3*faces[k]+d];
      min[d]=Math.min(min[d],v);max[d]=Math.max(max[d],v);
    }
  }
  const centre=min.map((x,d)=>(x+max[d])/2);
  const taille=Math.max(...min.map((x,d)=>d===axe?0:max[d]-x));
  if(!(taille>0))throw Error('Projection sans étendue.');
  for(let j=0;j<nombre;j++){
    const i=3*(partiel?selection[j]:j);
    let u=axe===0?1:0,v=axe===2?1:2,sens=1,x=.5,y=.5;
    if(boite){
      const a=3*faces[i],b=3*faces[i+1],c=3*faces[i+2];
      const p=pos[b]-pos[a],q=pos[b+1]-pos[a+1],r=pos[b+2]-pos[a+2];
      const l=pos[c]-pos[a],m=pos[c+1]-pos[a+1],n=pos[c+2]-pos[a+2];
      const normale=[q*n-r*m,r*l-p*n,p*m-q*l];
      let d=0;
      for(let k=1;k<3;k++)if(Math.abs(normale[k])>Math.abs(normale[d]))d=k;
      u=(d+1)%3;v=(d+2)%3;sens=Math.sign(normale[d]);
      x=(d+.5)/3;y=sens>0?2/3:1/3;
    }
    const e=(boite?.31:1)/taille;
    for(let k=i;k<i+3;k++){
      uv[2*k]=x+sens*(pos[3*faces[k]+u]-centre[u])*e;
      uv[2*k+1]=y+(pos[3*faces[k]+v]-centre[v])*e;
    }
  }
  return {...base,uv,coutures:base.coutures||new Uint8Array(faces.length)};
}

function contourUV(base,selection,marquer){
  if(!selection.length)throw Error('Choisis les faces dont tu veux tracer le contour.');
  const {faces}=base,coutures=base.coutures.slice(),bords=new Map();
  for(const t of selection)for(let i=3*t;i<3*t+3;i++){
    const cle=areteUV(faces,i);
    bords.set(cle,bords.has(cle)?-1:i);
  }
  for(let i=0;i<faces.length;i++){
    const cle=areteUV(faces,i);
    if(bords.get(cle)>=0)coutures[i]=+marquer;
  }
  return {...base,coutures};
}

function couturesAretesUV(base,topo,indices,marquer){
  if(!base.uv)throw Error('Aucune carte UV.');
  if(!Array.isArray(indices)||!indices.length)throw Error('Choisis au moins une arête.');
  if(typeof marquer!=='boolean')throw Error('Marquage de couture invalide.');
  const choisies=new Uint8Array(topo.aretes.length/2);
  for(const i of indices){
    if(!Number.isInteger(i)||i<0||i>=choisies.length)throw Error('Arête inconnue.');
    if(choisies[i])throw Error('Arête répétée.');
    choisies[i]=1;
  }
  const coutures=base.coutures.slice();
  for(let i=0;i<topo.coins.length;i++)if(choisies[topo.coins[i]])coutures[i]=+marquer;
  return {...base,coutures};
}

function discontinuitesUV(base,topo){
  if(!base.uv)throw Error('Aucune carte UV.');
  const premiers=new Int32Array(topo.aretes.length/2).fill(-1),autres=new Int32Array(premiers.length).fill(-1);
  for(let i=0;i<topo.coins.length;i++){
    const e=topo.coins[i];
    if(premiers[e]===-1)premiers[e]=i;
    else autres[e]=autres[e]===-1?i:-2;
  }
  const resultat=[];
  for(let e=0;e<premiers.length;e++)if(autres[e]>=0&&!areteContinueUV(base.faces,base.uv,premiers[e],autres[e]))resultat.push(e);
  return resultat;
}

// Deux triangles ne se rejoignent que si les deux extrémités UV coïncident.
// Les arêtes à plus de deux faces sont des frontières.
function ilotsUV({faces,uv,coutures}){
  const nt=faces.length/3,parents=Int32Array.from({length:nt},(_,i)=>i);
  const racine=t=>{while(parents[t]!==t)t=parents[t]=parents[parents[t]];return t};
  const premier=new Map(),autre=new Int32Array(faces.length).fill(-1);
  let aplatis=0,marques=0;
  for(let i=0;i<faces.length;i++){
    const cle=areteUV(faces,i),j=premier.get(cle);
    if(j===undefined){premier.set(cle,i);marques+=coutures[i]}
    else autre[j]=autre[j]===-1?i:-2;
    if(i%3===0){
      const k=2*i;
      if((uv[k+2]-uv[k])*(uv[k+5]-uv[k+1])===(uv[k+4]-uv[k])*(uv[k+3]-uv[k+1]))aplatis++;
    }
  }
  for(const i of premier.values()){
    const j=autre[i];
    if(j<0||coutures[i])continue;
    if(areteContinueUV(faces,uv,i,j))parents[racine(i/3|0)]=racine(j/3|0);
  }
  const num=new Map(),ids=new Int32Array(nt);
  for(let i=0;i<nt;i++){
    const r=racine(i);
    if(!num.has(r))num.set(r,num.size);
    ids[i]=num.get(r);
  }
  return {ids,nombre:num.size,marques,aplatis};
}

function choisirIlots({ids},graines){
  const choix=new Set(graines.map(t=>ids[t])),selection=[];
  for(let t=0;t<ids.length;t++)if(choix.has(ids[t]))selection.push(t);
  return selection;
}

function faceUV(uv,u,v){
  for(let i=0;i<uv.length;i+=6){
    const x=uv[i],y=uv[i+1],a=uv[i+2]-x,b=uv[i+3]-y,c=uv[i+4]-x,d=uv[i+5]-y;
    const det=a*d-b*c;
    if(!det)continue;
    const p=((u-x)*d-(v-y)*c)/det,q=((v-y)*a-(u-x)*b)/det;
    if(p>=0&&q>=0&&p+q<=1)return i/6;
  }
  return -1;
}

function transformerUV(base,selection,du,dv,angle,echelle){
  if(![du,dv,angle,echelle].every(Number.isFinite)||echelle<=0||Math.abs(angle)>36000)
    throw Error('Déplacement, angle ou échelle UV invalide.');
  const uv=base.uv.slice(),cos=Math.cos(angle*Math.PI/180)*echelle,sin=Math.sin(angle*Math.PI/180)*echelle;
  const n=selection.length||uv.length/6;
  let x=Infinity,y=Infinity,X=-Infinity,Y=-Infinity;
  for(let j=0;j<n;j++){
    const k=6*(selection.length?selection[j]:j);
    for(let i=k;i<k+6;i+=2){
      x=Math.min(x,uv[i]);X=Math.max(X,uv[i]);y=Math.min(y,uv[i+1]);Y=Math.max(Y,uv[i+1]);
    }
  }
  x=(x+X)/2;y=(y+Y)/2;
  for(let j=0;j<n;j++){
    const k=6*(selection.length?selection[j]:j);
    for(let i=k;i<k+6;i+=2){
      const u=uv[i]-x,v=uv[i+1]-y;
      uv[i]=x+du+u*cos-v*sin;uv[i+1]=y+dv+u*sin+v*cos;
      if(!(Math.abs(uv[i])<=1024&&Math.abs(uv[i+1])<=1024))throw Error('Coordonnées UV limitées à ±1 024.');
    }
  }
  return {...base,uv};
}

// Une case carrée par îlot, 5 % de marge de chaque côté.
function rangerUV(base,{ids,nombre}){
  const uv=base.uv.slice(),n=Math.ceil(Math.sqrt(nombre));
  const min=new Float64Array(2*nombre).fill(Infinity),max=new Float64Array(2*nombre).fill(-Infinity);
  for(let i=0;i<uv.length;i++){
    const k=2*ids[i/6|0]+i%2;
    min[k]=Math.min(min[k],uv[i]);max[k]=Math.max(max[k],uv[i]);
  }
  for(let i=0;i<uv.length;i+=2){
    const ilot=ids[i/6|0],k=2*ilot;
    const e=.9/(Math.max(max[k]-min[k],max[k+1]-min[k+1])||1);
    uv[i]=(ilot%n+.5+(uv[i]-(min[k]+max[k])/2)*e)/n;
    uv[i+1]=(Math.floor(ilot/n)+.5+(uv[i+1]-(min[k+1]+max[k+1])/2)*e)/n;
  }
  return {...base,uv};
}
