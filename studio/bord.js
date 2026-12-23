const limiteMaillageBord='Maillage trop lourd : 200000 triangles et 300000 sommets au plus.';

// Ordonne les coins libres et vérifie que chaque sommet traversé possède un seul éventail.
function parcourirBord(base,selection,topo){
  const {faces,pos}=base,n=pos.length/3,m=selection.length;
  const {oppose,premier}=voisinageAretes(base,topo),sortants=new Map(),entrants=new Set();
  for(const e of selection){
    if(!Number.isInteger(e)||e<0||e>=premier.length)throw Error('Arête inconnue.');
    const c=premier[e],a=faces[c],b=faces[suivantUV(c)];
    if(oppose[c]!==-1)throw Error('Choisir uniquement des arêtes libres et orientées.');
    if(sortants.get(a)===c)throw Error('Arête répétée.');
    if(sortants.has(a)||entrants.has(b))throw Error('Bord pincé ou ramifié.');
    sortants.set(a,c);entrants.add(b);
  }
  let debut=-1,minimum=Infinity;
  for(const a of sortants.keys()){
    minimum=Math.min(minimum,a);
    if(!entrants.has(a)){
      if(debut>=0)throw Error('Le bord sélectionné doit être connexe.');
      debut=a;
    }
  }
  const boucle=debut<0;
  if(boucle)debut=minimum;
  const parcours=[],sources=[];
  let v=debut;
  do{
    const c=sortants.get(v);
    parcours.push(c);sources.push(v);
    v=faces[suivantUV(c)];
  }while(v!==debut&&sortants.has(v));
  if(parcours.length!==m)throw Error('Le bord sélectionné doit être connexe.');
  if(!boucle)sources.push(v);

  // Un seul éventail doit relier toutes les faces incidentes, même aux extrémités de la chaîne.
  const valence=new Uint32Array(n),libre=new Int32Array(n).fill(-1);
  let bordsAvant=0;
  for(let c=0;c<faces.length;c++){
    valence[faces[c]]++;
    if(oppose[c]===-1){libre[faces[c]]=c;bordsAvant++}
  }
  for(const a of sources){
    let c=libre[a],visites=0;
    while(c>=0&&visites<valence[a]){
      visites++;
      c=oppose[suivantUV(suivantUV(c))];
    }
    if(c!==-1||visites!==valence[a])throw Error('Sommet du bord pincé ou mal orienté.');
  }

  return {parcours,sources,boucle,bordsAvant};
}

// Prolonge une chaîne orientée de bords libres, ou tout son tour, dans le repère local.
function extruderBord(base,selection,delta,topo=topologieElements(base)){
  const {pos,faces,uv}=base,n=pos.length/3,m=selection?.length;
  if(!Array.isArray(selection)||!m)throw Error('Choisir au moins une arête de bord.');
  if(!Array.isArray(delta)||delta.length!==3||!Array.from(delta).every(Number.isFinite)||!delta.some(x=>x!==0))
    throw Error('Déplacement local fini et non nul attendu.');
  if(faces.length/3+2*m>200000||n+m>300000)throw Error(limiteMaillageBord);
  const {parcours,sources,boucle,bordsAvant}=parcourirBord(base,selection,topo);
  if(n+sources.length>300000)throw Error(limiteMaillageBord);
  const points=new Float64Array(pos.length+3*sources.length),triangles=new Uint32Array(faces.length+6*m);
  points.set(pos);triangles.set(faces);
  for(let i=0;i<sources.length;i++)for(let k=0;k<3;k++){
    const x=pos[3*sources[i]+k]+delta[k];
    if(Math.abs(x)>1e6)throw Error('Sommet trop éloigné.');
    points[3*(n+i)+k]=x;
  }
  const apres={pos:points,faces:triangles};
  if(uv){
    apres.uv=new Float32Array(2*triangles.length);apres.uv.set(uv);
    apres.coutures=new Uint8Array(triangles.length);
    if(base.coutures)apres.coutures.set(base.coutures);
  }
  for(let i=0;i<m;i++){
    const c=parcours[i],a=faces[c],b=faces[suivantUV(c)],A=n+i,B=n+(i+1)%sources.length,k=faces.length+6*i;
    verifierTriangleElements(points,a,A,b);
    verifierTriangleElements(points,B,b,A);
    triangles.set([b,a,A,b,A,B],k);
    if(uv){
      const u=i/m,w=(i+1)/m;
      apres.uv.set([w,1,u,1,u,0,w,1,u,0,w,0],2*k);
      apres.coutures[c]=apres.coutures[k]=1;
      if(boucle&&i===0)apres.coutures[k+1]=1;
      if(boucle&&i===m-1)apres.coutures[k+5]=1;
    }
  }
  const fin=topologieElements(apres),incidences=new Uint32Array(fin.aretes.length/2);
  for(const e of fin.coins)incidences[e]++;
  const bordsApres=incidences.reduce((s,n)=>s+(n===1),0);
  if(bordsApres!==bordsAvant+(boucle?0:2))throw Error('Nombre d’arêtes libres incohérent après extrusion.');
  const resultat={base:apres,selection:parcours.map((_,i)=>fin.coins[faces.length+6*i+4]),
    rapport:{delta:delta.slice(),boucle,bordsAvant,bordsApres}};
  if(base.epingles||base.attributs){
    const sommets=Int32Array.from({length:points.length/3},(_,i)=>i<n?i:sources[i-n]);
    const coins=Int32Array.from({length:triangles.length},(_,i)=>i<faces.length?i:-1);
    resultat.correspondance={sommets,coins};
  }
  return resultat;
}

// Remplit une boucle par un patch de Coons dont les quatre côtés reprennent les sommets du tour.
function remplirGrille(base,selection,colonnes,decalage=0,topo){
  const {pos,faces,uv}=base,n=pos.length/3,m=selection?.length;
  if(!Array.isArray(selection)||m<4||m%2)throw Error('Choisir une boucle d’au moins quatre arêtes, en nombre pair.');
  if(colonnes===undefined)colonnes=Math.floor(m/4);
  if(!Number.isInteger(colonnes)||colonnes<1||colonnes>=m/2)throw Error('Nombre de colonnes invalide pour cette boucle.');
  if(!Number.isInteger(decalage)||Math.abs(decalage)>=m)throw Error('Décalage de départ invalide pour cette boucle.');
  const lignes=m/2-colonnes,interieurs=(colonnes-1)*(lignes-1),cellules=colonnes*lignes;
  if(faces.length/3+2*cellules>200000||n+interieurs>300000)throw Error(limiteMaillageBord);
  topo??=topologieElements(base);
  const {parcours,boucle,bordsAvant}=parcourirBord(base,selection,topo);
  if(!boucle)throw Error('Le remplissage exige une boucle de bord fermée.');
  const tour=parcours.slice(decalage).concat(parcours.slice(0,decalage));
  const bord=i=>faces[tour[i%m]],pas=colonnes+1;
  const grille=new Uint32Array(pas*(lignes+1)),points=new Float64Array(pos.length+3*interieurs);
  points.set(pos);
  for(let i=0;i<=colonnes;i++){
    grille[i]=bord(i);
    grille[lignes*pas+i]=bord(m-lignes-i);
  }
  for(let j=0;j<=lignes;j++){
    grille[j*pas]=bord(m-j);
    grille[j*pas+colonnes]=bord(colonnes+j);
  }
  let sommet=n;
  for(let j=1;j<lignes;j++)for(let i=1;i<colonnes;i++){
    const u=i/colonnes,v=j/lignes;
    grille[j*pas+i]=sommet;
    for(let k=0;k<3;k++){
      const cote=(x,y)=>pos[3*grille[y*pas+x]+k];
      const bas=cote(i,0),gauche=cote(0,0),droite=cote(colonnes,0);
      // Mélange bas/haut, corrigé de l'écart de chaque côté à sa corde entre les deux coins.
      const x=bas+v*(cote(i,lignes)-bas)
        +(1-u)*(cote(0,j)-(gauche+v*(cote(0,lignes)-gauche)))
        +u*(cote(colonnes,j)-(droite+v*(cote(colonnes,lignes)-droite)));
      if(!(Math.abs(x)<=1e6))throw Error('Sommet trop éloigné.');
      points[3*sommet+k]=x;
    }
    sommet++;
  }

  const triangles=new Uint32Array(faces.length+6*cellules),apres={pos:points,faces:triangles};
  triangles.set(faces);
  if(uv){
    apres.uv=new Float32Array(2*triangles.length);apres.uv.set(uv);
    apres.coutures=new Uint8Array(triangles.length);
    if(base.coutures)apres.coutures.set(base.coutures);
  }
  let coin=faces.length;
  function triangle(a,b,c){
    verifierTriangleElements(points,grille[a],grille[b],grille[c]);
    for(const q of [a,b,c]){
      triangles[coin]=grille[q];
      if(uv){
        apres.uv[2*coin]=q%pas/colonnes;
        apres.uv[2*coin+1]=1-Math.floor(q/pas)/lignes;
      }
      coin++;
    }
  }
  for(let j=0;j<lignes;j++)for(let i=0;i<colonnes;i++){
    const a=j*pas+i,b=a+1,d=a+pas,c=d+1;
    triangle(a,d,c);triangle(a,c,b);
  }
  const fin=topologieElements(apres),{oppose,normales}=voisinageAretes(apres,fin);
  if(oppose.subarray(faces.length).some(c=>c<0))throw Error('La grille recouvre une arête existante.');
  const bordsApres=oppose.reduce((s,c)=>s+(c===-1),0);
  if(bordsApres!==bordsAvant-m)throw Error('Nombre d’arêtes libres incohérent après remplissage.');

  // Les triangles doivent garder le même sens en projection sur le plan moyen du tour.
  const origine=3*bord(0),normale=[0,0,0];
  for(let i=1;i<m-1;i++){
    const a=3*bord(i),b=3*bord(i+1);
    for(let k=0;k<3;k++){
      const p=(k+1)%3,q=(k+2)%3;
      normale[k]+=(pos[a+p]-pos[origine+p])*(pos[b+q]-pos[origine+q])
        -(pos[a+q]-pos[origine+q])*(pos[b+p]-pos[origine+p]);
    }
  }
  const seuil=-1e-10*Math.hypot(...normale);
  for(let c=faces.length;c<triangles.length;c+=3){
    if(!(normales[c]*normale[0]+normales[c+1]*normale[1]+normales[c+2]*normale[2]<seuil))
      throw Error('La grille se replie sur elle-même.');
  }
  if(uv)for(const c of tour)apres.coutures[c]=apres.coutures[oppose[c]]=1;
  const resultat={base:apres,selection:tour.map(c=>fin.coins[c]),rapport:{colonnes,lignes,decalage,bordsAvant,bordsApres}};
  if(base.epingles||base.attributs){
    const sommets=Int32Array.from({length:points.length/3},(_,i)=>i<n?i:-1);
    const coins=Int32Array.from({length:triangles.length},(_,i)=>i<faces.length?i:-1);
    resultat.correspondance={sommets,coins};
  }
  return resultat;
}
