function triangulerPolygoneOBJ(pos,indices,quadsGauchis=false){
  function refuser(motif){throw Error('Face OBJ : '+motif+'.');}
  const doubles=ArrayBuffer.isView(pos)&&Object.prototype.toString.call(pos)==='[object Float64Array]';
  if((!Array.isArray(pos)&&!doubles)||pos.length%3)refuser('positions invalides');
  if(!Array.isArray(indices)||indices.length<3||indices.length>64)refuser('3 à 64 coins attendus');
  const n=indices.length;
  const points=Array.from(indices,i=>{
    if(!Number.isInteger(i)||i<0||i>=pos.length/3)refuser('indice invalide');
    const p=[pos[3*i],pos[3*i+1],pos[3*i+2]];
    if(!p.every(Number.isFinite))refuser('coordonnée non finie');
    return p;
  });
  const axes=[0,1,2],min=axes.map(k=>Math.min(...points.map(p=>p[k])));
  const max=axes.map(k=>Math.max(...points.map(p=>p[k])));
  // Deux coordonnées finies de signes opposés peuvent avoir une différence infinie.
  const facteur=axes.some(k=>!Number.isFinite(max[k]-min[k]))?0.5:1;
  const etendue=Math.max(...axes.map(k=>max[k]*facteur-min[k]*facteur));
  if(!etendue)refuser('surface nulle');
  const xyz=points.map(p=>axes.map(k=>(p[k]*facteur-min[k]*facteur)/etendue));
  const normale=[0,0,0];
  for(let i=0;i<n;i++){
    const a=xyz[i],b=xyz[(i+1)%n];
    for(const k of axes){
      const u=(k+1)%3,v=(k+2)%3;
      normale[k]+=a[u]*b[v]-a[v]*b[u];
    }
  }
  const epsilon=1e-12,longueur=Math.hypot(...normale);
  if(longueur<=epsilon)refuser('surface dégénérée');
  for(const p of xyz){
    const distance=axes.reduce((s,k)=>s+(p[k]-xyz[0][k])*normale[k],0)/longueur;
    if(Math.abs(distance)>1e-9&&!(quadsGauchis&&n===4))refuser('face non plane');
  }
  const axe=axes.reduce((a,b)=>Math.abs(normale[a])>=Math.abs(normale[b])?a:b);
  const xy=xyz.map(p=>[p[(axe+1)%3],p[(axe+2)%3]]),sens=Math.sign(normale[axe]);
  function orientation(i,j,k){
    const [a,b,c]=[xy[i],xy[j],xy[k]];
    return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  }
  function surSegment(i,j,k){
    return xy[k].every((v,a)=>v>=Math.min(xy[i][a],xy[j][a])-epsilon&&v<=Math.max(xy[i][a],xy[j][a])+epsilon);
  }
  function cote(i,j,k){
    const d=orientation(i,j,k);
    return Math.abs(d)<=epsilon?0:Math.sign(d);
  }
  for(let i=0;i<n;i++){
    const b=(i+1)%n;
    if(!cote(i,b,(b+1)%n))refuser('coins alignés');
    for(let j=i+1;j<n;j++){
      if(Math.hypot(xy[i][0]-xy[j][0],xy[i][1]-xy[j][1])<=epsilon)refuser('coins confondus');
      const d=(j+1)%n;
      if(j===b||d===i)continue;
      const s=cote(i,b,j),t=cote(i,b,d),u=cote(j,d,i),v=cote(j,d,b);
      if((s*t<0&&u*v<0)||(!s&&surSegment(i,b,j))||(!t&&surSegment(i,b,d))||
         (!u&&surSegment(j,d,i))||(!v&&surSegment(j,d,b)))refuser('contour croisé');
    }
  }
  const contour=Array.from(indices,(_,i)=>i),triangles=[];
  while(contour.length>3){
    const m=contour.length;
    let oreille=-1;
    for(let k=1;k<=m;k++){
      const a=contour[k-1],b=contour[k%m],c=contour[(k+1)%m];
      if(orientation(a,b,c)*sens<=epsilon)continue;
      if(contour.some(i=>i!==a&&i!==b&&i!==c&&orientation(a,b,i)*sens>=-epsilon&&
        orientation(b,c,i)*sens>=-epsilon&&orientation(c,a,i)*sens>=-epsilon))continue;
      triangles.push(a,b,c);
      oreille=k%m;
      break;
    }
    if(oreille<0)refuser('aucune oreille stable');
    contour.splice(oreille,1);
  }
  if(orientation(...contour)*sens<=epsilon)refuser('triangle final dégénéré');
  return triangles.concat(contour);
}
