// Pont entre deux boucles de bord d'un même maillage triangulé. Sans DOM.

// indices : deux arêtes germes de boucles distinctes, ou toutes les arêtes de deux boucles de bord.
// Rend la base pontée, les arêtes longitudinales créées, les deux boucles d'origine et le décalage d'appariement retenu.
function relierBoucles(base,indices,segments=1,torsion=0){
  const {faces,pos,uv}=base,s=segments,lourd='Maillage trop lourd : 200000 triangles et 300000 sommets au plus.';
  if(!Number.isInteger(s)||s<1||s>8)throw Error('Entre 1 et 8 segments.');
  if(!Number.isSafeInteger(torsion))throw Error('Torsion invalide : un nombre entier de pas.');
  if(faces.length/3>200000||pos.length/3>300000)throw Error(lourd);
  const topo=topologieElements(base),{coins,aretes}=topo,{oppose,premier}=voisinageAretes(base,topo);
  const ne=aretes.length/2,n0=pos.length/3;
  if(!Array.isArray(indices)||indices.length<2||!indices.every(e=>Number.isInteger(e)&&e>=0&&e<ne))throw Error('Arête inconnue.');
  const tri=[...indices].sort((a,b)=>a-b);
  if(tri.some((e,i)=>i&&e===tri[i-1]))throw Error('Arête répétée.');

  // Arc de bord sortant de chaque sommet. 1 : sommet sur une arête non-manifold, 2 : sommet pincé entre deux bords.
  const sortant=new Int32Array(n0).fill(-1),douteux=new Uint8Array(n0);
  for(let c=0;c<faces.length;c++){
    const v=faces[c];
    if(oppose[c]===-2)douteux[v]=douteux[faces[suivantUV(c)]]=1;
    else if(oppose[c]===-1){
      if(sortant[v]>=0&&douteux[v]!==1)douteux[v]=2;
      sortant[v]=c;
    }
  }
  const boucle=e=>{
    const c0=premier[e],tour=[];
    if(oppose[c0]===-2)throw Error('Arête non-manifold ou mal orientée.');
    if(oppose[c0]!==-1)throw Error('Arête intérieure : choisir des arêtes de bord.');
    for(let c=c0;;){
      if(douteux[faces[c]]===1)throw Error('Bord non-manifold.');
      if(douteux[faces[c]]===2)throw Error('Bord pincé : un sommet touche deux fois le bord.');
      tour.push(c);
      c=sortant[faces[suivantUV(c)]];
      if(c===c0)break;
      if(c<0||tour.length>ne)throw Error('Bord ouvert ou mal orienté.');
    }
    return tour;
  };
  // Ordre canonique : la première boucle porte la plus petite arête, quel que soit l'ordre des indices reçus.
  const c1=boucle(tri[0]),e1=new Set(c1.map(c=>coins[c])),germe=tri.find(e=>!e1.has(e));
  if(germe===undefined)throw Error('Une seule boucle désignée : il en faut deux.');
  const c2=boucle(germe),e2=new Set(c2.map(c=>coins[c]));
  if(tri.length!==2&&(tri.length!==c1.length+c2.length||!tri.every(e=>e1.has(e)||e2.has(e))))
    throw Error('Sélection ambiguë : deux arêtes germes, ou toutes les arêtes de deux boucles de bord.');

  // A suit le sens de ses faces, B est retournée : les deux tournent alors du même côté du pont. Départ au plus petit sommet.
  const tourner=(l,k)=>l.slice(k).concat(l.slice(0,k)),debut=l=>tourner(l,l.indexOf(l.reduce((a,b)=>Math.min(a,b))));
  const A=debut(c1.map(c=>faces[c])),B0=debut(c2.map(c=>faces[c]).reverse()),n=A.length,m=B0.length,K=Math.max(n,m);
  // Les anneaux intermédiaires ont la taille de la grande boucle : la transition se fait contre la petite.
  const compte=r=>r===0?n:r===s?m:K;
  let nt=0;
  for(let r=0;r<s;r++)nt+=compte(r)+compte(r+1);
  if(faces.length/3+nt>200000||n0+(s-1)*K>300000)throw Error(lourd);

  // shortcut: au-delà de 4 millions de distances la phase est estimée sur un sommet tous les `pas`, à affiner si de très grandes boucles s'apparient mal.
  const pas=Math.ceil(n*m/4e6);
  let phase=0,mieux=Infinity;
  for(let k=0;k<m;k++){
    let somme=0;
    for(let i=0;i<n&&somme<mieux;i+=pas){
      const a=3*A[i],b=3*B0[(Math.floor(i*m/n)+k)%m];
      somme+=(pos[a]-pos[b])**2+(pos[a+1]-pos[b+1])**2+(pos[a+2]-pos[b+2])**2;
    }
    // Marge relative : à égalité d'arrondi près, le plus petit décalage gagne.
    if(somme<mieux*(1-1e-12)){mieux=somme;phase=k}
  }
  const decalage=((phase+torsion%m)%m+m)%m,B=tourner(B0,decalage);

  const points=new Float64Array(pos.length+3*(s-1)*K);
  points.set(pos);
  // Point de la boucle l au paramètre i/K, sur le segment entre ses deux sommets voisins.
  const sur=(l,i)=>{
    const c=l.length,q=Math.floor(i*c/K),t=(i*c%K)/K,a=3*l[q],b=3*l[(q+1)%c];
    return [0,1,2].map(x=>pos[a+x]+(pos[b+x]-pos[a+x])*t);
  };
  for(let r=1;r<s;r++)for(let i=0;i<K;i++){
    const a=sur(A,i),b=sur(B,i);
    for(let x=0;x<3;x++)points[3*(n0+(r-1)*K+i)+x]=a[x]+(b[x]-a[x])*r/s;
  }

  const id=(r,i)=>r===0?A[i%n]:r===s?B[i%m]:n0+(r-1)*K+i%K,cle=(a,b)=>Math.min(a,b)*300000+Math.max(a,b);
  const F=new Uint32Array(faces.length+3*nt),longues=new Set();
  F.set(faces);
  const U=uv&&new Float32Array(2*F.length),S=uv&&new Uint8Array(F.length);
  if(uv){
    U.set(uv);
    if(base.coutures)S.set(base.coutures);
    // Les deux boucles deviennent le contour de l'îlot : marquées aussi du côté des faces d'origine.
    for(const c of c1)S[c]=1;
    for(const c of c2)S[c]=1;
  }
  let o=faces.length;
  for(let r=0;r<s;r++){
    const cx=compte(r),cy=compte(r+1);
    // Les deux anneaux avancent ensemble en paramètre : des quads à tailles égales, sinon des triangles répartis régulièrement.
    for(let i=0,j=0;j<cy;){
      const haut=i<cx&&(i+1)*cy<=(j+1)*cx,T=haut?[[r,i+1],[r,i],[r+1,j]]:[[r,i],[r+1,j],[r+1,j+1]];
      for(let k=0;k<3;k++){
        const [p,a]=T[k],[q,b]=T[(k+1)%3];
        F[o+k]=id(p,a);
        if(p!==q&&(cx!==cy||a===b))longues.add(cle(id(p,a),id(q,b)));
        if(!uv)continue;
        // Îlot en bande : u le long des boucles avec la couture au paramètre 0, v d'une boucle à l'autre.
        U[2*(o+k)]=a/compte(p);U[2*(o+k)+1]=p/s;
        S[o+k]=p===q?p===0||p===s:a%compte(p)===0&&b%compte(q)===0;
      }
      verifierTriangleElements(points,F[o],F[o+1],F[o+2]);
      o+=3;
      if(haut)i++;else j++;
    }
  }
  const resultat={...base,pos:points,faces:F};
  if(uv){resultat.uv=U;resultat.coutures=S;verifierCoutures(resultat)}
  // Une arête du pont qui existait déjà porte trois faces ou plus.
  const neuf=topologieElements(resultat),{oppose:voisins,normales}=voisinageAretes(resultat,neuf),selection=[];
  for(let c=faces.length;c<F.length;c++)if(voisins[c]<0)throw Error('Le pont recouvre des arêtes existantes : boucles déjà reliées ou trop proches.');
  verifierIntersectionsPont(points,F,normales,faces.length);
  for(let e=0;e<neuf.aretes.length/2;e++)if(longues.has(cle(neuf.aretes[2*e],neuf.aretes[2*e+1])))selection.push(e);
  return {base:resultat,selection,bords:[[...e1].sort((a,b)=>a-b),[...e2].sort((a,b)=>a-b)],decalage};
}

function verifierIntersectionsPont(pos,faces,normales,debut){
  const ordre=Uint32Array.from({length:faces.length/3},(_,i)=>3*i),boites=new Float64Array(2*faces.length);
  for(const f of ordre)for(let k=0;k<3;k++){
    const a=pos[3*faces[f]+k],b=pos[3*faces[f+1]+k],c=pos[3*faces[f+2]+k];
    boites[2*f+k]=Math.min(a,b,c);boites[2*f+3+k]=Math.max(a,b,c);
  }
  // Découpe médiane des centres de boîtes, même quand les faces se recouvrent en projection.
  function arbre(l,h){
    const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
    const cmin=min.slice(),cmax=max.slice();
    let premier=faces.length;
    for(let i=l;i<h;i++){
      const f=ordre[i],b=2*f;
      premier=Math.min(premier,f);
      for(let k=0;k<3;k++){
        const a=boites[b+k],z=boites[b+k+3],c=a+z;
        min[k]=Math.min(min[k],a);max[k]=Math.max(max[k],z);
        cmin[k]=Math.min(cmin[k],c);cmax[k]=Math.max(cmax[k],c);
      }
    }
    const noeud={l,h,min,max,premier};
    if(h-l>8){
      const tailles=cmax.map((c,k)=>c-cmin[k]),k=tailles.indexOf(Math.max(...tailles)),m=(l+h)>>1;
      ordre.subarray(l,h).sort((a,b)=>boites[2*a+k]+boites[2*a+k+3]-boites[2*b+k]-boites[2*b+k+3]);
      noeud.gauche=arbre(l,m);noeud.droite=arbre(m,h);
    }
    return noeud;
  }
  const racine=arbre(0,ordre.length),lourd='Contrôle des intersections du pont trop lourd.';
  // Les visites bornent le parcours d'un arbre peu sélectif, les paires bornent les tests géométriques.
  let visites=0,paires=0;
  function chercher(f,noeud){
    if(++visites>16000000)throw Error(lourd);
    const {l,h,min,max,premier,gauche,droite}=noeud,b=2*f;
    if(premier>=f||min[0]>boites[b+3]||max[0]<boites[b]||min[1]>boites[b+4]||max[1]<boites[b+1]||min[2]>boites[b+5]||max[2]<boites[b+2])return;
    if(gauche){chercher(f,gauche);chercher(f,droite);return}
    for(let i=l;i<h;i++){
      const g=ordre[i],c=2*g;
      if(g>=f||boites[c]>boites[b+3]||boites[c+3]<boites[b]||boites[c+1]>boites[b+4]||boites[c+4]<boites[b+1]||boites[c+2]>boites[b+5]||boites[c+5]<boites[b+2])continue;
      if(++paires>2000000)throw Error(lourd);
      if(intersectionTrianglesPont(pos,faces,normales,f,g))throw Error('Le pont crée une intersection de triangles.');
    }
  }
  for(let f=debut;f<faces.length;f+=3)chercher(f,racine);
}

function intersectionTrianglesPont(pos,faces,normales,f,g){
  const a=[3*faces[f],3*faces[f+1],3*faces[f+2]],b=[3*faces[g],3*faces[g+1],3*faces[g+2]];
  const arrondi=32*Number.EPSILON,auDela=(d,e)=>Math.abs(d)>arrondi*e?d:0;
  function distances(source,cible,face){
    return source.map(p=>{
      if(cible.includes(p))return 0;
      const o=cible[0],x=(pos[p]-pos[o])*normales[face],y=(pos[p+1]-pos[o+1])*normales[face+1],z=(pos[p+2]-pos[o+2])*normales[face+2];
      return auDela(x+y+z,Math.abs(x)+Math.abs(y)+Math.abs(z));
    });
  }
  const hors=d=>Math.min(...d)>0||Math.max(...d)<0;
  const da=distances(a,b,g);
  if(hors(da))return false;
  const db=distances(b,a,f);
  if(hors(db))return false;
  const coplanaires=da.every(d=>d===0)&&db.every(d=>d===0);
  const communs=a.filter(p=>b.includes(p)).length;
  if(communs===3)return true;
  if(!coplanaires&&communs===2)return false;

  function projeter(face){
    const n=[Math.abs(normales[face]),Math.abs(normales[face+1]),Math.abs(normales[face+2])];
    const k=n.indexOf(Math.max(...n)),x=(k+1)%3,y=(k+2)%3;
    return (u,v,p,q=p,t=0)=>{
      const dx=pos[v+x]-pos[u+x],dy=pos[v+y]-pos[u+y];
      const px=(1-t)*(pos[p+x]-pos[u+x]),qx=t*(pos[q+x]-pos[u+x]);
      const py=(1-t)*(pos[p+y]-pos[u+y]),qy=t*(pos[q+y]-pos[u+y]);
      return Math.sign(auDela(dx*(py+qy)-dy*(px+qx),Math.abs(dx)*(Math.abs(py)+Math.abs(qy))+Math.abs(dy)*(Math.abs(px)+Math.abs(qx))));
    };
  }
  function touche(source,cible,d,orienter){
    const [u,v,w]=cible,sens=orienter(u,v,w);
    const dedans=(p,q,t)=>orienter(u,v,p,q,t)!==-sens&&orienter(v,w,p,q,t)!==-sens&&orienter(w,u,p,q,t)!==-sens;
    // Hors plan commun, les extrémités de l'intersection sont sur une arête de l'un des deux triangles.
    for(let i=0;i<3;i++){
      const j=(i+1)%3,p=source[i],q=source[j];
      if(d[i]===0&&!cible.includes(p)&&dedans(p))return true;
      if(Math.sign(d[i])*Math.sign(d[j])<0&&dedans(p,q,d[i]/(d[i]-d[j])))return true;
    }
    if(!coplanaires)return false;
    // Dans le même plan, il reste les croisements d'intérieurs d'arêtes sans sommet inclus.
    for(let i=0;i<3;i++)for(let j=0;j<3;j++){
      const p=source[i],q=source[(i+1)%3],r=cible[j],s=cible[(j+1)%3];
      if(orienter(p,q,r)*orienter(p,q,s)<0&&orienter(r,s,p)*orienter(r,s,q)<0)return true;
    }
    return false;
  }
  return touche(a,b,da,projeter(g))||touche(b,a,db,projeter(f));
}
