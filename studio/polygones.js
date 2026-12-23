// Les rangs partent de 1. Le zéro par défaut des éléments créés par édition n'est jamais un coin source.
const champsPolygoneOBJ=['OBJ:face','OBJ:taille','OBJ:coin'];
function aPolygonesOBJ(base){
  return base.attributs?.champs.some(c=>champsPolygoneOBJ.includes(c.nom));
}

function attributsQuadsOBJ(source,base){
  const a=creerAttributs(base,source.attributs.prochain);
  const n=base.faces.length/3,coins=[1,2,3,1,3,4];
  const valeurs=[Float64Array.from({length:n},(_,i)=>1+Math.floor(i/2)),
    new Float64Array(n).fill(4),Float64Array.from({length:3*n},(_,i)=>coins[i%6])];
  a.champs=champsPolygoneOBJ.map((nom,i)=>({nom,mode:i===2?'coins':'faces',type:'nombre',valeurs:valeurs[i]}));
  return a;
}

function originePolygonesOBJ(triangles){
  const ids=Array.from({length:triangles},(_,i)=>i+1),tailles=new Array(triangles).fill(3);
  const coins=Array.from({length:3*triangles},(_,i)=>i%3+1);
  let id=triangles;
  return {
    ajouter(n,rangs){
      id++;
      for(let j=0;j<n-2;j++){ids.push(id);tailles.push(n)}
      for(const r of rangs)coins.push(r+1);
    },
    attributs(base){
      const a=creerAttributs(base);
      a.champs=[ids,tailles,coins].map((v,i)=>({nom:champsPolygoneOBJ[i],
        mode:i===2?'coins':'faces',type:'nombre',valeurs:Float64Array.from(v)}));
      return a;
    }
  };
}

function parcourirPolygonesOBJ(base,visiter,debut=0,limite=Infinity,cage=false){
  const {pos,faces,uv,coutures,attributs}=base;
  const [ids,tailles,rangs]=champsPolygoneOBJ.map((nom,i)=>{
    const c=attributs?.champs.find(c=>c.nom===nom);
    if(!c||c.type!=='nombre'||c.mode!==(i===2?'coins':'faces'))throw Error('Origine polygonale OBJ absente.');
    return c.valeurs;
  });
  let total=0,precedent=0;
  for(let t=0;t<ids.length;){
    const id=ids[t],n=tailles[t],fin=t+n-2;
    const exiger=(ok,motif)=>{if(!ok)throw Error('Polygone OBJ '+id+' incompatible : '+motif+'.')};
    exiger(Number.isInteger(id)&&id>precedent&&id<=200000&&Number.isInteger(n)&&n>=3&&n<=64&&fin<=ids.length,'origine incomplète');
    const lire=total>=debut&&total<debut+limite;
    if(!lire){
      for(let j=t+1;j<fin;j++)exiger(ids[j]===id&&tailles[j]===n,'face manquante');
      precedent=id;
      total++;
      t=fin;
      continue;
    }
    const sommets=new Array(n),bords=new Array(n),premiers=new Array(n);
    const internes=cage||n===4?new Set():null;
    for(let i=3*t;i<3*fin;i++){
      const k=rangs[i]-1,j=Math.floor(i/3);
      exiger(ids[j]===id&&tailles[j]===n&&Number.isInteger(k)&&k>=0&&k<n,'face ou rang manquant');
      const p=premiers[k]??=i;
      exiger(faces[p]===faces[i],'sommet divergent');
      sommets[k]=faces[i];
      if(uv)exiger(uv[2*p]===uv[2*i]&&uv[2*p+1]===uv[2*i+1],'UV discontinus sur une diagonale');
      const j2=rangs[suivantUV(i)]-1;
      if(j2===(k+1)%n){
        exiger(bords[k]===undefined,'côté répété');
        bords[k]=i;
      }else{
        exiger(!coutures?.[i],'couture sur une diagonale');
        if(internes){
          exiger(k!==j2&&k!==(j2+1)%n&&!internes.has(k*n+j2),'diagonale invalide');
          internes.add(k*n+j2);
        }
      }
    }
    if(cage||n===4){
      // Une déformation peut gauchir la face sans modifier ses côtés ni sa triangulation.
      exiger(!bords.includes(undefined)&&new Set(sommets).size===n,'contour incomplet');
      for(const cle of internes)exiger(internes.has((cle%n)*n+Math.floor(cle/n)),'diagonale sans opposée');
    }
    if(!cage){
      const attendu=triangulerPolygoneOBJ(pos,sommets,true);
      // Les deux diagonales d'un quadrangle gauchi décrivent le même contour OBJ.
      if(n!==4)exiger(attendu.every((k,i)=>rangs[3*t+i]===k+1),'triangulation modifiée');
    }
    visiter({id,t,fin,sommets,bords,rangs});
    precedent=id;
    total++;
    t=fin;
  }
  return total;
}

// Rattle alterne les deux peaux. Dans un OBJ les triangles de chaque contour doivent rester contigus.
function regrouperPeauxOBJ(base,coque){
  const n=base.faces.length,faces=coque.faces;
  let dernier=0;
  const nombre=parcourirPolygonesOBJ(base,({id,sommets})=>{
    if(sommets.length>4)throw Error('Subdiviser les polygones OBJ de plus de quatre coins avant l’épaisseur.');
    dernier=id;
  },0,Infinity,true);
  if(dernier+nombre+(faces.length-2*n)/6>200000)throw Error('Limite de numéros de polygones OBJ atteinte.');
  coque.faces=faces.slice();
  for(let i=0;i<n;i+=3)for(let k=0;k<3;k++){
    coque.faces[i+k]=faces[2*i+k];
    coque.faces[n+i+k]=faces[2*i+3+k];
  }
  return dernier;
}

function contoursCoqueOBJ(a,f,dernier){
  const [ids,tailles,rangs]=champsPolygoneOBJ.map(nom=>a.champs.find(c=>c.nom===nom).valeurs);
  for(let i=0;i<f;i++){
    if(i===0||ids[i]!==ids[i-1])dernier++;
    ids[f+i]=dernier;
    for(let k=3*(f+i);k<3*(f+i+1);k++)if(rangs[k]!==1)rangs[k]=tailles[i]+2-rangs[k];
  }
  for(let i=2*f;i<ids.length;i+=2){
    ids[i]=ids[i+1]=++dernier;
    tailles[i]=tailles[i+1]=4;
    rangs.set([1,2,3,1,3,4],3*i);
  }
}

function verifierDeltaPolygone(delta){
  if(!Array.isArray(delta)||delta.length!==3||!Array.from(delta).every(x=>Number.isFinite(x)&&Math.abs(x)<=1e6)||!delta.some(x=>x))
    throw Error('Déplacement XYZ non nul en mm attendu.');
}

// Les sommets partagés bougent une seule fois. La triangulation précédente peut devenir extérieure.
function deplacerPolygones(base,polygones,delta){
  if(!Array.isArray(polygones)||!polygones.length||polygones.length>base.faces.length/3||
     polygones.some(id=>!Number.isInteger(id)||id<1||id>200000)||new Set(polygones).size!==polygones.length)
    throw Error('Numéros de polygones OBJ distincts à partir de 1 attendus.');
  verifierDeltaPolygone(delta);
  const ids=champAttribut(base,'OBJ:face','faces').valeurs;
  const choix=new Set(polygones),trouves=new Set(),points=new Set();
  for(let t=0;t<ids.length;t++)if(choix.has(ids[t])){
    trouves.add(ids[t]);
    for(let i=3*t;i<3*t+3;i++)points.add(base.faces[i]);
  }
  if(trouves.size!==choix.size)throw Error('Polygone OBJ introuvable.');
  const apres={...base,pos:translaterPositions(base.pos,points,delta)};
  let voisins=0,retriangules=0;
  parcourirPolygonesOBJ(base,face=>{
    const {id,t,sommets,rangs}=face;
    if(!sommets.some(s=>points.has(s)))return;
    if(!choix.has(id))voisins++;
    let triangles;
    try{triangles=triangulerPolygoneOBJ(apres.pos,sommets)}
    catch(e){throw Error('Polygone OBJ '+id+' après déplacement — '+e.message)}
    if(triangles.every((k,i)=>rangs[3*t+i]===k+1))return;
    if(!retriangules){
      for(const cle of ['faces','uv','coutures','epingles'])if(base[cle])apres[cle]=base[cle].slice();
      const a=base.attributs;
      apres.attributs={...a,coins:a.coins.slice(),champs:a.champs.map(c=>
        c.mode==='coins'?{...c,valeurs:c.valeurs.slice()}:c)};
    }
    retriangulerContourOBJ(base,apres,face,triangles);
    retriangules++;
  });
  if(retriangules)remapperAretesOBJ(base,apres);
  return {base:apres,rapport:{polygones,delta,sommets:points.size,voisins,retriangules}};
}

function extruderPolygone(base,polygone,delta){
  if(!Number.isInteger(polygone)||polygone<1||polygone>200000)throw Error('Numéro de polygone OBJ à partir de 1 attendu.');
  verifierDeltaPolygone(delta);
  let dessus,dernier;
  parcourirPolygonesOBJ(base,p=>{
    if(p.id===polygone)dessus=p;
    dernier=p.id;
  });
  if(!dessus)throw Error('Polygone OBJ introuvable.');
  const {sommets,bords,t,fin,rangs}=dessus,n=sommets.length,v=base.pos.length/3,m=base.faces.length;
  if(v+n>300000||m/3+2*n>200000)throw Error(limiteMaillageBord);
  if(dernier+n>200000)throw Error('Limite de numéros de polygones OBJ atteinte.');
  const avant=topologieElements(base),{oppose,normales}=voisinageAretes(base,avant);
  const hauteur=delta.reduce((s,d,k)=>s+d*normales[3*t+k],0);
  if(Math.abs(hauteur)<=1e-9*Math.hypot(...delta))throw Error('Déplacement tangent au polygone OBJ.');
  const ferme=!oppose.includes(-1);
  verifierTopologieRattle(base,ferme);

  const pos=new Float64Array(base.pos.length+3*n),faces=new Uint32Array(m+6*n);
  pos.set(base.pos);faces.set(base.faces);
  const sortie={pos,faces};
  if(base.uv){
    sortie.uv=new Float32Array(2*faces.length);sortie.uv.set(base.uv);
    sortie.coutures=new Uint8Array(faces.length);sortie.coutures.set(base.coutures);
  }
  for(let i=3*t;i<3*fin;i++)faces[i]=v+rangs[i]-1;
  const flancs=[];
  for(let k=0;k<n;k++){
    const j=(k+1)%n,c=m+6*k;
    for(let d=0;d<3;d++){
      const x=base.pos[3*sommets[k]+d]+delta[d];
      if(Math.abs(x)>1e6)throw Error('Sommet trop éloigné.');
      pos[3*(v+k)+d]=x;
    }
    // Un flanc par arête du contour, dans l’ordre OBJ, jamais sur une diagonale.
    faces.set([sommets[k],sommets[j],v+j,sommets[k],v+j,v+k],c);
    flancs.push(dernier+k+1);
    if(base.uv){
      sortie.uv.set([0,0,1,0,1,1, 0,0,1,1,0,1],2*c);
      sortie.coutures.set([1,1,0,0,1,1],c);
      sortie.coutures[bords[k]]=1;
      if(oppose[bords[k]]>=0)sortie.coutures[oppose[bords[k]]]=1;
    }
  }
  verifierTopologieRattle(sortie,ferme);
  const resultat=conserverEpinglesUV(base,sortie,{
    sommets:Int32Array.from({length:v+n},(_,i)=>i<v?i:sommets[i-v]),
    coins:Int32Array.from({length:faces.length},(_,i)=>i<m?i:-1)
  });
  // Les diagonales du dessus changent de sommets mais n’ont aucun double à la base.
  if(n>3){
    const apres=topologieElements(sortie),a=base.attributs,b=resultat.attributs;
    for(let i=3*t;i<3*fin;i++)if(oppose[i]>i&&oppose[i]<3*fin){
      const source=avant.coins[i],cible=apres.coins[i];
      b.aretes[cible]=a.aretes[source];
      for(const [j,c] of a.champs.entries())if(c.mode==='aretes'){
        const l=c.type==='vecteur'?3:1;
        b.champs[j].valeurs.set(c.valeurs.subarray(l*source,l*source+l),l*cible);
      }
    }
  }
  const ids=champAttribut(resultat,'OBJ:face','faces').valeurs;
  const tailles=champAttribut(resultat,'OBJ:taille','faces').valeurs;
  const coins=champAttribut(resultat,'OBJ:coin','coins').valeurs;
  tailles.fill(4,m/3);
  for(const [k,id] of flancs.entries()){
    ids.fill(id,m/3+2*k,m/3+2*k+2);
    coins.set([1,2,3,1,3,4],m+6*k);
  }
  parcourirPolygonesOBJ(resultat,()=>{});
  return {base:resultat,rapport:{polygone,delta,flancs}};
}

// Le coin du contour porte la couture sortante. Les copies sur les diagonales partagent ses valeurs.
function retriangulerContourOBJ(base,apres,{id,t,fin,sommets,bords,rangs},triangles){
  const a=base.attributs,b=apres.attributs,anciens=new Map();
  const ambigu=nom=>{throw Error('Polygone OBJ '+id+' — valeurs discontinues pour « '+nom+' ».')};
  for(let i=3*t;i<3*fin;i++){
    anciens.set(64*(rangs[i]-1)+rangs[suivantUV(i)]-1,i);
    if(base.epingles&&base.epingles[i]!==base.epingles[bords[rangs[i]-1]])ambigu('épingles');
  }
  for(const c of a.champs){
    const l=c.type==='vecteur'?3:1,v=c.valeurs;
    if(c.mode==='faces'){
      for(let j=t+1;j<fin;j++)for(let k=0;k<l;k++)if(v[l*j+k]!==v[l*t+k])ambigu(c.nom);
    }else if(c.mode==='coins'){
      const carte=estCarteNommeeUV(c);
      for(let i=3*t;i<3*fin;i++){
        const p=bords[rangs[i]-1];
        for(let k=0;k<(carte?2:l);k++)if(v[l*i+k]!==v[l*p+k])ambigu(c.nom);
        if(carte&&i!==p&&v[3*i+2])ambigu(c.nom);
      }
    }
  }
  for(const [j,k] of triangles.entries()){
    const i=3*t+j,p=bords[k],suivant=triangles[suivantUV(j)],bord=suivant===(k+1)%sommets.length;
    const origine=anciens.get(64*k+suivant);
    apres.faces[i]=sommets[k];
    b.coins[i]=origine===undefined?b.prochain++:a.coins[origine];
    if(base.uv){
      apres.uv[2*i]=base.uv[2*p];apres.uv[2*i+1]=base.uv[2*p+1];
      apres.coutures[i]=bord?base.coutures[p]:0;
      if(base.epingles)apres.epingles[i]=base.epingles[p];
    }
    for(const [index,c] of a.champs.entries())if(c.mode==='coins'){
      const l=c.type==='vecteur'?3:1,v=b.champs[index].valeurs;
      for(let d=0;d<l;d++)v[l*i+d]=c.valeurs[l*p+d];
      if(!bord&&estCarteNommeeUV(c))v[3*i+2]=0;
    }
  }
}

function remapperAretesOBJ(base,apres){
  const a=base.attributs,b=apres.attributs,avant=topologieElements(base),ap=topologieElements(apres);
  const index=new Map(),restantes=new Uint8Array(a.aretes.length);
  for(let i=0;i<base.faces.length;i++)index.set(areteUV(base.faces,i),avant.coins[i]);
  const sources=new Int32Array(ap.aretes.length/2).fill(-1);
  const conflit=()=>{throw Error('Diagonale OBJ confondue avec une autre arête.')};
  if(sources.length!==a.aretes.length)conflit();
  for(let i=0;i<apres.faces.length;i++){
    const source=index.get(areteUV(apres.faces,i));
    if(source!==undefined){
      if(b.coins[i]>=a.prochain)conflit();
      sources[ap.coins[i]]=source;
      restantes[source]=1;
    }
  }
  b.aretes=Uint32Array.from(sources,s=>s<0?b.prochain++:a.aretes[s]);
  if(b.prochain>1e9)throw Error('Limite d’identifiants atteinte.');
  for(const [index,c] of a.champs.entries())if(c.mode==='aretes'){
    const l=c.type==='vecteur'?3:1,v=c.valeurs,valeurs=new v.constructor(v.length);
    for(let i=0;i<v.length;i++)if(v[i]&&!restantes[Math.floor(i/l)])
      throw Error('Diagonale OBJ à retirer marquée par « '+c.nom+' ».');
    for(let j=0;j<sources.length;j++)if(sources[j]>=0)
      for(let k=0;k<l;k++)valeurs[l*j+k]=v[l*sources[j]+k];
    b.champs[index]={...c,valeurs};
  }
}
