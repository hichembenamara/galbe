// Les correspondances BVH sont par sommet. Le choix de l’îlot et la sortie sont par coin.
function transfererUV(source,cible,correspondances){
  for(const base of [source,cible]){
    const {pos,faces}=base??{};
    if(!(pos instanceof Float64Array)||!pos.length||pos.length%3||pos.length>900000||
       !(faces instanceof Uint32Array)||!faces.length||faces.length%3||faces.length>600000||
       pos.some(v=>!(Math.abs(v)<=1e6))||faces.some(v=>v>=pos.length/3))
      throw Error('Base de transfert UV invalide.');
  }
  if(source.pos.length+cible.pos.length>900000||source.faces.length+cible.faces.length>600000)
    throw Error('Budget cumulé de transfert UV dépassé.');
  const f=source.faces,g=cible.faces,carte=source.uv;
  if(!(carte instanceof Float32Array)||carte.length!==2*f.length||carte.some(v=>!(Math.abs(v)<=1024))||
     !(source.coutures instanceof Uint8Array)||source.coutures.length!==f.length||source.coutures.some(v=>v>1))
    throw Error('Carte ou coutures UV source invalides.');
  if(!(correspondances instanceof Float64Array)||correspondances.length!==5*cible.pos.length/3)
    throw Error('Longueur des correspondances UV invalide.');
  verifierCoutures(source);
  const voisins=base=>{
    const {oppose}=voisinageAretes(base,topologieElements(base));
    if(oppose.includes(-2))throw Error('Transfert UV ambigu sur une arête non-manifold.');
    return oppose;
  };
  const opp=voisins(source),oppCible=voisins(cible),avant=ilotsUV(source);
  let travail=0;
  function borner(n){
    travail+=n;
    if(travail>32000000)throw Error('Budget de vérification UV dépassé.');
  }
  const sens=new Int8Array(avant.nombre);
  // Balayage sur U. Un axe séparateur autorise le contact entre les bords des triangles.
  function verifierPatron(uv,ids,reference){
    const orienter=(a,b,c)=>(uv[b]-uv[a])*(uv[c+1]-uv[a+1])-(uv[b+1]-uv[a+1])*(uv[c]-uv[a]);
    const triangles=[];
    for(let i=0;i<uv.length;i+=6){
      const id=ids[i/6],s=Math.sign(orienter(i,i+2,i+4));
      if(reference&&!sens[id])sens[id]=s;
      if(!s||s!==sens[id])throw Error('Îlot UV inversé ou aplati.');
      triangles.push({i,s,min:Math.min(uv[i],uv[i+2],uv[i+4]),max:Math.max(uv[i],uv[i+2],uv[i+4]),
        bas:Math.min(uv[i+1],uv[i+3],uv[i+5]),haut:Math.max(uv[i+1],uv[i+3],uv[i+5])});
    }
    function separe(a,b){
      for(let j=a.i;j<a.i+6;j+=2){
        const k=j===a.i+4?a.i:j+2;
        if(a.s*orienter(j,k,b.i)<=0&&a.s*orienter(j,k,b.i+2)<=0&&a.s*orienter(j,k,b.i+4)<=0)return true;
      }
      return false;
    }
    const actifs=[];
    for(const a of triangles.sort((a,b)=>a.min-b.min)){
      borner(actifs.length);
      let n=0;
      for(const b of actifs){
        if(b.max<=a.min)continue;
        actifs[n++]=b;
        if(b.haut>a.bas&&b.bas<a.haut&&!separe(a,b)&&!separe(b,a))throw Error('Chevauchement UV.');
      }
      actifs.length=n;actifs.push(a);
    }
  }
  verifierPatron(carte,avant.ids,true);
  const premier=new Int32Array(source.pos.length/3).fill(-1),suivant=new Int32Array(f.length);
  for(let i=0;i<f.length;i++){suivant[i]=premier[f[i]];premier[f[i]]=i}
  const propositions=[];
  let nombrePropositions=0;
  for(let h=0;h<correspondances.length;h+=5){
    const [t,a,b,c,d]=correspondances.subarray(h,h+5),poids=[a,b,c];
    if(!Number.isInteger(t)||t<0||3*t>=f.length||!(d>=0&&Number.isFinite(d))||
       !poids.every(w=>w>=0&&w<=1)||Math.abs(a+b+c-1)>1e-10)throw Error('Correspondance barycentrique UV invalide.');
    const ecarts=[0,1,2].map(k=>a*source.pos[3*f[3*t]+k]+b*source.pos[3*f[3*t+1]+k]+
      c*source.pos[3*f[3*t+2]+k]-cible.pos[3*(h/5)+k]);
    if(Math.abs(Math.hypot(...ecarts)-d)>1e-8*(1+d))throw Error('Distance de correspondance UV incohérente.');
    const coins=[0,1,2].filter(j=>poids[j]>1e-12),total=coins.reduce((s,j)=>s+poids[j],0);
    const choix=new Map();
    function ajouter(face){
      const id=avant.ids[face],debut=3*face;
      let u=0,v=0;
      for(const k of coins){
        const sommet=f[3*t+k],j=f[debut]===sommet?debut:f[debut+1]===sommet?debut+1:debut+2;
        u+=poids[k]/total*carte[2*j];v+=poids[k]/total*carte[2*j+1];
      }
      const p=[Math.fround(u),Math.fround(v)],ancien=choix.get(id);
      if(ancien&&(ancien[0]!==p[0]||ancien[1]!==p[1]))throw Error('Couture UV ambiguë dans un même îlot.');
      if(!ancien&&++nombrePropositions>1000000)throw Error('Budget de correspondances UV dépassé.');
      choix.set(id,p);
    }
    if(coins.length===1){
      for(let j=premier[f[3*t+coins[0]]];j>=0;j=suivant[j]){borner(1);ajouter(j/3|0)}
    }else{
      ajouter(t);
      if(coins.length===2){
        const coinAbsent=3-coins[0]-coins[1],j=opp[suivantUV(3*t+coinAbsent)];
        if(j>=0)ajouter(j/3|0);
      }
    }
    propositions.push(choix);
  }
  const uv=new Float32Array(2*g.length),coutures=new Uint8Array(g.length),ids=new Int32Array(g.length/3);
  for(let i=0;i<g.length;i+=3){
    const [a,b,c]=[propositions[g[i]],propositions[g[i+1]],propositions[g[i+2]]];
    let elu=-1;
    borner(a.size);
    for(const id of a.keys())if(b.has(id)&&c.has(id)){
      if(elu>=0)throw Error('Plusieurs îlots UV possibles pour une face cible.');
      elu=id;
    }
    if(elu<0)throw Error('La face cible traverse une couture UV.');
    ids[i/3]=elu;
    for(let j=i;j<i+3;j++)uv.set(propositions[g[j]].get(elu),2*j);
  }
  if(new Set(ids).size!==avant.nombre)throw Error('Un îlot UV disparaîtrait.');
  verifierPatron(uv,ids,false);

  // Comparer les contours dans chaque patron. Une longue arête peut y remplacer plusieurs segments alignés.
  const groupes=new Map();
  function contours(carte,ilots,oppose,origine){
    for(let i=0;i<oppose.length;i++){
      const j=oppose[i],id=ilots[i/3|0],voisin=j<0?-1:ilots[j/3|0];
      if(id===voisin){
        if(origine&&(source.coutures[i]||!areteContinueUV(f,carte,i,j)))
          throw Error('Couture interne à un îlot UV non prise en charge.');
        continue;
      }
      const cle=id+','+voisin;
      if(voisin<0&&(origine?!source.coutures[i]:!groupes.has(cle)))continue;
      if(!groupes.has(cle))groupes.set(cle,[]);
      const k=suivantUV(i),x=carte[2*i],y=carte[2*i+1],dx=carte[2*k]-x,dy=carte[2*k+1]-y;
      groupes.get(cle).push({i,x,y,dx,dy,l:Math.hypot(dx,dy),origine,intervalles:[]});
    }
  }
  contours(carte,avant.ids,opp,true);
  contours(uv,ids,oppCible,false);
  let intersections=0;
  for(const segments of groupes.values()){
    const actifs=[];
    for(const a of segments){
      a.min=Math.min(a.x,a.x+a.dx);a.max=Math.max(a.x,a.x+a.dx);
    }
    for(const a of segments.sort((a,b)=>a.min-b.min)){
      borner(actifs.length);
      let n=0;
      for(const b of actifs){
        if(b.max<a.min)continue;
        actifs[n++]=b;
        if(a.origine===b.origine)continue;
        const x=b.x-a.x,y=b.y-a.y,eps=1e-6*Math.min(a.l,b.l);
        if(Math.abs(a.dx*y-a.dy*x)>eps*a.l||Math.abs(a.dx*b.dy-a.dy*b.dx)>eps*a.l)continue;
        function intervalle(s,t){
          const p=((t.x-s.x)*s.dx+(t.y-s.y)*s.dy)/(s.l*s.l);
          const q=p+(t.dx*s.dx+t.dy*s.dy)/(s.l*s.l);
          return [Math.max(0,Math.min(p,q)),Math.min(1,Math.max(p,q))];
        }
        const u=intervalle(a,b),v=intervalle(b,a);
        if(u[1]<=u[0]+1e-12||v[1]<=v[0]+1e-12)continue;
        if(++intersections>1000000)throw Error('Budget de contours UV dépassé.');
        a.intervalles.push(u);b.intervalles.push(v);
      }
      actifs.length=n;actifs.push(a);
    }
    for(const s of segments){
      if(!s.origine&&oppCible[s.i]<0&&!s.intervalles.length)continue;
      let fin=0;
      for(const [a,b] of s.intervalles.sort((a,b)=>a[0]-b[0])){
        if(Math.abs(a-fin)>1e-6)throw Error('Couture UV interrompue ou ambiguë.');
        fin=b;
      }
      if(fin<1-1e-6)throw Error('Une couture UV disparaîtrait.');
      if(!s.origine)coutures[s.i]=1;
    }
  }
  const apres=ilotsUV({faces:g,uv,coutures});
  if(apres.nombre!==avant.nombre)throw Error('Îlots UV scindés pendant le transfert.');
  return {uv,coutures,ilotsAvant:avant.nombre,ilotsApres:apres.nombre};
}
