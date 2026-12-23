// Deux contours orientés peuvent avoir des subdivisions différentes sur un même côté.
function percerDecoupe(avant,{base,selection,points},plan='xy'){
  const refus=raison=>{throw Error('Perçage impossible — '+raison+'.')};
  if(points.length<4||points[0].some((x,i)=>x!==points.at(-1)[i]))refus('tracé fermé requis');
  if(Array.isArray(plan)){
    const [u,v]=plan;
    if([u,v].some(w=>Math.abs(Math.hypot(...w)-1)>1e-10)||Math.abs(u.reduce((s,x,i)=>s+x*v[i],0))>1e-10)
      refus('axes du plan non orthonormés');
  }
  verifierSolideRattle(avant);
  const cotes=[],[x0,y0]=points[0];
  let aire=0,perimetre=0;
  for(let i=1;i<points.length;i++){
    const [x,y]=points[i-1],[u,v]=points[i],dx=u-x,dy=v-y,l=Math.hypot(dx,dy);
    cotes.push({x,y,dx,dy,l,debut:perimetre,plus:[],moins:[]});
    perimetre+=l;
    aire+=(x-x0)*dy-(y-y0)*dx;
  }
  aire=Math.abs(aire)/2;
  const eps=1e-9*perimetre;
  if(aire<=eps*perimetre||cotes.some(c=>c.l<=eps))refus('contour dégénéré');
  const cote=(a,x,y)=>((x-a.x)*a.dy-(y-a.y)*a.dx)/a.l;
  const separes=(a,b)=>Math.min(cote(a,b.x,b.y),cote(a,b.x+b.dx,b.y+b.dy))>eps||
                       Math.max(cote(a,b.x,b.y),cote(a,b.x+b.dx,b.y+b.dy))< -eps;
  for(const [i,a] of cotes.entries()){
    const b=cotes[(i+1)%cotes.length];
    if(Math.abs(cote(a,b.x+b.dx,b.y+b.dy))<=eps&&a.dx*b.dx+a.dy*b.dy<=0)refus('retour sur le contour');
    for(let j=i+2;j<cotes.length;j++){
      if(!i&&j===cotes.length-1)continue;
      if(!separes(a,cotes[j])&&!separes(cotes[j],a))refus('contour croisé ou ambigu');
    }
  }
  const {pos,faces,uv,coutures}=base,p=projectionDecoupe(plan)(pos),retirer=new Uint8Array(faces.length/3);
  let surface=0;
  for(let i=0;i<faces.length;i+=3){
    const a=3*faces[i],b=3*faces[i+1],c=3*faces[i+2];
    const x=(p[a]+p[b]+p[c])/3,y=(p[a+1]+p[b+1]+p[c+1])/3;
    let dedans=false;
    for(const s of cotes)if((s.y>y)!==(s.y+s.dy>y)&&x<s.x+s.dx*(y-s.y)/s.dy)dedans=!dedans;
    if(!dedans)continue;
    const double=Math.abs((p[b]-p[a])*(p[c+1]-p[a+1])-(p[c]-p[a])*(p[b+1]-p[a+1]));
    if(double<=eps*eps)refus('paroi intérieure existante');
    surface+=double/2;retirer[i/3]=1;
  }
  // shortcut: refuser les superpositions de plusieurs enveloppes avant de gérer plus de deux peaux.
  if(Math.abs(surface-2*aire)>1e-7*aire)refus('le tracé doit traverser exactement deux peaux');
  const topo=topologieElements(base),{oppose}=voisinageAretes(base,topo),attendues=new Set(selection);
  const f=[],carte=[],marques=[],bords=[];
  for(let i=0;i<faces.length;i++){
    if(retirer[Math.floor(i/3)])continue;
    const bord=retirer[Math.floor(oppose[i]/3)];
    if(bord){
      if(!attendues.delete(topo.coins[i]))refus('bord hors du tracé');
      bords.push(f.length);
      const a=faces[i],b=faces[suivantUV(i)];
      const s=cotes.find(s=>[a,b].every(v=>{
        const x=p[3*v],y=p[3*v+1],t=((x-s.x)*s.dx+(y-s.y)*s.dy)/s.l;
        return Math.abs(cote(s,x,y))<=eps&&t>=-eps&&t<=s.l+eps;
      }));
      if(!s)refus('arête hors du contour');
      const distance=v=>((p[3*v]-s.x)*s.dx+(p[3*v+1]-s.y)*s.dy)/s.l;
      const x=distance(a),y=distance(b);
      if(Math.abs(x-y)<=eps)refus('arête de bord trop courte');
      if(y>x)s.plus.push({a,b,x,y});
      else s.moins.push({a:b,b:a,x:y,y:x});
    }
    f.push(faces[i]);
    if(uv){carte.push(uv[2*i],uv[2*i+1]);marques.push(bord?1:coutures?.[i]??0)}
  }
  if(attendues.size||!bords.length)refus('contours incomplets');
  if(f.length+3*bords.length>600000)refus('plus de 200 000 triangles');
  for(const s of cotes){
    function chaine(ligne,v){
      ligne.sort((a,b)=>a.x-b.x);
      if(!ligne.length||Math.abs(ligne[0].x)>eps||Math.abs(ligne.at(-1).y-s.l)>eps||
        ligne.some((e,i)=>i&&e.a!==ligne[i-1].b))refus('bord interrompu ou multiple');
      const coin=(id,t)=>({id,u:(s.debut+t)/perimetre,v,t});
      return [coin(ligne[0].a,0),...ligne.map((e,j)=>coin(e.b,j===ligne.length-1?s.l:e.y))];
    }
    const a=chaine(s.plus,0),b=chaine(s.moins,1);
    let i=0,j=0;
    while(i+1<a.length||j+1<b.length){
      const tri=j+1===b.length||i+1<a.length&&a[i+1].t<=b[j+1].t?
        [a[i+1],a[i++],b[j]]:[b[j],b[++j],a[i]];
      tri.forEach(({id,u,v},k)=>{
        f.push(id);
        if(uv){
          const q=tri[(k+1)%3];
          carte.push(u,v);marques.push(q.v===v||q.u===u&&(u===0||u===1)?1:0);
        }
      });
    }
  }
  const indices=new Int32Array(pos.length/3).fill(-1),positions=[];
  for(const v of f)indices[v]=0;
  for(let v=0;v<indices.length;v++)if(indices[v]===0){
    indices[v]=positions.length/3;positions.push(pos[3*v],pos[3*v+1],pos[3*v+2]);
  }
  const sortie={pos:Float64Array.from(positions),faces:Uint32Array.from(f,v=>indices[v])};
  if(uv){
    sortie.uv=Float32Array.from(carte);sortie.coutures=Uint8Array.from(marques);verifierCoutures(sortie);
  }
  verifierSolideRattle(sortie);
  const {coins}=topologieElements(sortie);
  return {base:sortie,selection:bords.map(i=>coins[i]).sort((a,b)=>a-b),
    rapport:{aireOuvertureMm2:aire,perimetreMm:perimetre,trianglesParoi:bords.length}};
}
