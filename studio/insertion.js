// Les triangles intérieurs gardent leurs indices. Seule la bordure ajoute des faces.
function insererRegion(base,indices,largeur,profondeur=0){
  const refus=raison=>{throw Error('Insertion impossible — '+raison+'.')};
  if(!Number.isFinite(largeur)||largeur<=0||largeur>1e6)refus('largeur positive en mm attendue');
  if(!Number.isFinite(profondeur)||Math.abs(profondeur)>1e6)refus('profondeur signée en mm invalide');
  const {pos,faces,uv,coutures}=base;
  if(pos.length>900000||faces.length>600000)refus('limite de 300 000 sommets ou 200 000 triangles');
  if(pos.length%3||faces.length%3||uv&&(uv.length!==2*faces.length||coutures?.length!==faces.length))
    refus('dimensions de base incohérentes');
  verifierBaseScene(base);
  if(!Array.isArray(indices)||!indices.length)refus('choisir au moins une face');
  const selection=[...new Set(indices)].sort((a,b)=>a-b),choisi=new Set(selection);
  if(selection.some(t=>!Number.isInteger(t)||t<0||3*t>=faces.length))refus('indice de face inconnu');
  const {oppose,normales}=voisinageAretes(base,topologieElements(base));
  if(oppose.includes(-2))refus('maillage non-manifold ou mal orienté');

  const point=(v)=>[pos[3*v],pos[3*v+1],pos[3*v+2]];
  const moins=(a,b)=>a.map((x,k)=>x-b[k]);
  const scalaire=(a,b)=>a.reduce((s,x,k)=>s+x*b[k],0);
  const croix=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const unite=a=>{const l=Math.hypot(...a);return a.map(x=>x/l)};
  const debut=3*selection[0],origine=point(faces[debut]),N=normales.slice(debut,debut+3);
  const X=unite(moins(point(faces[debut+1]),origine)),Y=croix(N,X);
  const proj=new Map(),bord=new Map(),visites=new Set([selection[0]]),pile=[selection[0]];
  for(let h=0;h<pile.length;h++){
    const t=pile[h],i=3*t;
    if(Math.hypot(...moins(normales.subarray(i,i+3),N))>1e-8)refus('faces non coplanaires');
    for(let k=i;k<i+3;k++){
      const v=faces[k],voisin=Math.floor(oppose[k]/3);
      if(!proj.has(v)){
        const d=moins(point(v),origine);
        if(Math.abs(scalaire(d,N))>1e-9+1e-10*Math.hypot(...d))refus('faces non coplanaires');
        proj.set(v,[scalaire(d,X),scalaire(d,Y)]);
      }
      if(choisi.has(voisin)){
        if(!visites.has(voisin)){visites.add(voisin);pile.push(voisin)}
      }else{
        if(bord.has(v))refus('contour ramifié');
        bord.set(v,k);
      }
    }
  }
  if(visites.size!==choisi.size)refus('région déconnectée');
  if(bord.size<3)refus('contour ouvert ou absent');
  if(faces.length+6*bord.size>600000||pos.length+3*bord.size>900000)refus('limite de 300 000 sommets ou 200 000 triangles');
  const contour=[],parcourus=new Set();
  let v=bord.keys().next().value;
  while(bord.has(v)&&!parcourus.has(v)){
    parcourus.add(v);contour.push(v);v=faces[suivantUV(bord.get(v))];
  }
  if(contour.length!==bord.size||v!==contour[0])refus('trou ou contour multiple');
  // L'absence d'arête triple ne suffit pas : deux feuilles peuvent partager un seul sommet.
  const depart=new Int32Array(pos.length/3).fill(-1),incidence=new Uint32Array(pos.length/3);
  for(let i=0;i<faces.length;i++){
    const v=faces[i];
    if(!proj.has(v))continue;
    if(!bord.has(v)&&!choisi.has(Math.floor(i/3)))refus('sommet intérieur partagé hors région');
    incidence[v]++;
    if(depart[v]<0||oppose[i]===-1)depart[v]=i;
  }
  for(const v of proj.keys()){
    let coin=depart[v],visites=0;
    do{
      visites++;coin=oppose[suivantUV(suivantUV(coin))];
    }while(coin>=0&&coin!==depart[v]&&visites<=incidence[v]);
    if(visites!==incidence[v])refus('sommet partagé par plusieurs éventails');
  }

  const aire=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  const n=contour.length,exterieur=contour.map(v=>proj.get(v));
  // Vérifier la simplicité du bord dans le plan, y compris les contacts sans changement de signe.
  const segments=exterieur.map((a,i)=>{
    const b=exterieur[(i+1)%n];
    return {i,a,b,minX:Math.min(a[0],b[0]),maxX:Math.max(a[0],b[0]),minY:Math.min(a[1],b[1]),maxY:Math.max(a[1],b[1])};
  }).sort((e,f)=>e.minX-f.minX);
  let comparaisons=0;
  for(let i=0;i<n;i++){
    const e=segments[i];
    for(let j=i+1;j<n&&segments[j].minX<=e.maxX;j++){
      if(++comparaisons>8000000)refus('contour trop complexe à vérifier');
      const f=segments[j],ecart=Math.abs(e.i-f.i);
      if(ecart===1||ecart===n-1||e.maxY<f.minY||f.maxY<e.minY)continue;
      if(aire(e.a,e.b,f.a)*aire(e.a,e.b,f.b)<=0&&aire(f.a,f.b,e.a)*aire(f.a,f.b,e.b)<=0)
        refus('contour croisé ou en contact');
    }
  }

  const tangentes=exterieur.map((a,i)=>unite(moins(exterieur[(i+1)%n],a)));
  const positions=new Float64Array(pos.length+3*n);positions.set(pos);
  const interieur=new Map(),ids=new Map();
  for(let i=0;i<n;i++){
    const a=tangentes[(i+n-1)%n],b=tangentes[i],den=1+scalaire(a,b);
    if(!(den>1e-10))refus('angle du contour ambigu');
    const [x,y]=exterieur[i],dx=-largeur*(a[1]+b[1])/den,dy=largeur*(a[0]+b[0])/den;
    const v=contour[i],id=pos.length/3+i;
    interieur.set(v,[x+dx,y+dy]);ids.set(v,id);
    for(let k=0;k<3;k++)positions[3*id+k]=pos[3*v+k]+dx*X[k]+dy*Y[k]+profondeur*N[k];
  }
  for(const v of proj.keys())if(!bord.has(v))
    for(let k=0;k<3;k++)positions[3*v+k]+=profondeur*N[k];
  if(!positions.every(x=>Math.abs(x)<=1e6))refus('point hors limites');
  const resultat={pos:positions,faces:new Uint32Array(faces.length+6*n)};
  resultat.faces.set(faces);
  const apres=v=>interieur.get(v)??proj.get(v),id=v=>ids.get(v)??v;
  let aireAvantMm2=0,aireApresMm2=0;
  for(const t of selection){
    const i=3*t,[a,b,c]=faces.subarray(i,i+3);
    const avant=aire(proj.get(a),proj.get(b),proj.get(c)),centre=aire(apres(a),apres(b),apres(c));
    if(!(centre>1e-12*avant))refus('largeur excessive, triangle intérieur effondré ou retourné');
    aireAvantMm2+=avant/2;aireApresMm2+=centre/2;
    resultat.faces.set([id(a),id(b),id(c)],i);
    verifierTriangleElements(positions,id(a),id(b),id(c));
  }
  for(let i=0;i<n;i++){
    const j=(i+1)%n,a=contour[i],b=contour[j],A=id(a),B=id(b),coin=faces.length+6*i;
    // Avec le bord extérieur simple et tous les triangles de même signe, la projection reste injective.
    if(!(aire(exterieur[i],exterieur[j],apres(b))>0&&aire(exterieur[i],apres(b),apres(a))>0))
      refus('largeur excessive, la bordure se replie');
    verifierTriangleElements(positions,a,b,B);verifierTriangleElements(positions,a,B,A);
    resultat.faces.set([a,b,B,a,B,A],coin);
  }

  if(uv){
    const carte=new Float32Array(2*resultat.faces.length),marques=new Uint8Array(resultat.faces.length);
    carte.set(uv);marques.set(coutures);
    // Chaque éventail UV continu partage une valeur déplacée, y compris sur une diagonale de triangulation.
    const parents=new Int32Array(faces.length).fill(-1);
    function racine(i){
      let r=i;
      while(parents[r]>=0)r=parents[r];
      while(i!==r){const p=parents[i];parents[i]=r;i=p}
      return r;
    }
    function joindre(i,j){
      const a=racine(i),b=racine(j);
      if(a!==b)parents[Math.max(a,b)]=Math.min(a,b);
    }
    for(const t of selection)for(let k=3*t;k<3*t+3;k++){
      const j=oppose[k];
      if(j<=k||!choisi.has(Math.floor(j/3))||coutures[k]||!areteContinueUV(faces,uv,k,j))continue;
      joindre(k,suivantUV(j));joindre(suivantUV(k),j);
    }
    const valeurs=new Map();
    for(const t of selection)for(let k=3*t;k<3*t+3;k++){
      if(!bord.has(faces[k]))continue;
      const r=racine(k);
      if(!valeurs.has(r)){
        const j=suivantUV(r),h=suivantUV(j),a=proj.get(faces[r]),b=proj.get(faces[j]),c=proj.get(faces[h]);
        const p=apres(faces[r]),det=aire(a,b,c),s=aire(a,p,c)/det,u=aire(a,b,p)/det;
        valeurs.set(r,[0,1].map(d=>uv[2*r+d]+s*(uv[2*j+d]-uv[2*r+d])+u*(uv[2*h+d]-uv[2*r+d])));
      }
      carte.set(valeurs.get(r),2*k);
    }
    for(let i=0;i<n;i++){
      const k=bord.get(contour[i]),j=suivantUV(k),finAvant=suivantUV(bord.get(contour[(i+n-1)%n]));
      const coin=faces.length+6*i;
      const coins=[k,j,j,k,j,k];
      for(let h=0;h<6;h++){
        const source=h===2||h>=4?carte:uv,r=2*coins[h];
        carte[2*(coin+h)]=source[r];carte[2*(coin+h)+1]=source[r+1];
      }
      marques[coin]=marques[coin+4]=coutures[k];
      if(racine(k)!==racine(finAvant)){
        marques[coin+5]=1;
        marques[faces.length+6*((i+n-1)%n)+1]=1;
      }
    }
    resultat.uv=carte;resultat.coutures=marques;
    verifierBaseScene(resultat);
  }
  if(base.epingles?.some((v,i)=>v&&(uv[2*i]!==resultat.uv[2*i]||uv[2*i+1]!==resultat.uv[2*i+1])))
    refus('libérer les coins UV épinglés qui seraient déplacés');
  const correspondance=base.attributs||base.epingles?{
    sommets:Int32Array.from({length:positions.length/3},(_,i)=>i<pos.length/3?i:contour[i-pos.length/3]),
    coins:Int32Array.from({length:resultat.faces.length},(_,i)=>i<faces.length?i:-1)
  }:undefined;
  return {base:resultat,selection,correspondance,rapport:{largeur,profondeur,aireAvantMm2,aireApresMm2,trianglesBordure:2*n}};
}
