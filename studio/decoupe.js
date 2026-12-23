const vecteurDecoupe=(v,n)=>Array.isArray(v)&&v.length===n&&[...v].every(x=>Number.isFinite(x)&&Math.abs(x)<=1e9);
function verifierRayonDecoupe(r){
  if(!Number.isFinite(r)||r<0||r>1e6)throw Error('Rayon d’accrochage invalide.');
}
function verifierTailleDecoupe(base){
  if(base.faces.length>600000||base.pos.length>900000)throw Error('Découpe limitée à 200 000 triangles et 300 000 sommets.');
}

// Projection orthographique dans la base locale. La paire de vecteurs peut inclure
// les échelles et les rotations des parents à l'instant du tracé.
function projectionDecoupe(plan){
  const axes={xy:[[1,0,0],[0,1,0]],xz:[[1,0,0],[0,0,1]],yz:[[0,1,0],[0,0,1]]};
  const repere=typeof plan==='string'&&Object.hasOwn(axes,plan)?axes[plan]:plan;
  if(!Array.isArray(repere)||repere.length!==2||![...repere].every(v=>vecteurDecoupe(v,3)))throw Error('Plan de découpe invalide.');
  const [u,v]=repere,w=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
  if(!(Math.hypot(...w)>1e-10*Math.hypot(...u)*Math.hypot(...v)))throw Error('Axes de projection confondus.');
  return pos=>{
    const proj=new Float64Array(pos.length);
    for(let i=0;i<pos.length;i+=3){
      const produit=d=>pos[i]*d[0]+pos[i+1]*d[1]+pos[i+2]*d[2];
      proj[i]=produit(u);proj[i+1]=produit(v);proj[i+2]=produit(w);
    }
    return proj;
  };
}

function preparerAccrochage(base,plan='xy',topo){
  verifierTailleDecoupe(base);
  return accrochageProjete(base.faces,projectionDecoupe(plan)(base.pos),topo??topologieElements(base));
}

function accrochageProjete(f,proj,{coins,aretes},compter=()=>{}){
  const triangles=[];
  for(let i=0;i<f.length;i+=3){
    const a=3*f[i],b=3*f[i+1],c=3*f[i+2],x=proj[a],y=proj[a+1],z=proj[a+2];
    const p=proj[b]-x,q=proj[b+1]-y,r=proj[c]-x,s=proj[c+1]-y,det=p*s-q*r;
    if(!(det>1e-12*(p*p+q*q+r*r+s*s)))continue;
    const dz=proj[b+2]-z,ez=proj[c+2]-z;
    triangles.push({i,x,y,z,p,q,r,s,det,dz,ez,tol:32*Number.EPSILON*Math.max(Math.abs(z),Math.abs(dz),Math.abs(ez)),
      x0:Math.min(x,proj[b],proj[c]),x1:Math.max(x,proj[b],proj[c]),
      y0:Math.min(y,proj[b+1],proj[c+1]),y1:Math.max(y,proj[b+1],proj[c+1])});
  }
  // Les mêmes boîtes servent à chercher les cibles et les faces qui les masquent.
  function arbre(debut,fin,niveau){
    let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
    for(let i=debut;i<fin;i++){
      const t=triangles[i];
      x0=Math.min(x0,t.x0);y0=Math.min(y0,t.y0);x1=Math.max(x1,t.x1);y1=Math.max(y1,t.y1);
    }
    const n={x0,y0,x1,y1,debut,fin};
    if(fin-debut<=8||niveau===24)return n;
    const horizontal=x1-x0>=y1-y0,milieu=horizontal?(x0+x1)/2:(y0+y1)/2;
    let pivot=debut;
    for(let i=debut;i<fin;i++){
      const t=triangles[i],centre=horizontal?(t.x0+t.x1)/2:(t.y0+t.y1)/2;
      if(centre>=milieu)continue;
      triangles[i]=triangles[pivot];triangles[pivot++]=t;
    }
    if(pivot===debut||pivot===fin)pivot=(debut+fin)>>1;
    n.gauche=arbre(debut,pivot,niveau+1);n.droite=arbre(pivot,fin,niveau+1);
    return n;
  }
  const index=arbre(0,triangles.length,0);
  function poids(t,x,y,z){
    const dx=x-t.x,dy=y-t.y,m=(dx*t.s-dy*t.r)/t.det,n=(t.p*dy-t.q*dx)/t.det;
    return [m+1e-9,n+1e-9,1+1e-9-m-n,t.z+m*t.dz+n*t.ez-z-t.tol];
  }
  const ordre=(a,b)=>a.distance-b.distance||b.z-a.z||a.indice-b.indice;
  return (point,rayon)=>{
    verifierRayonDecoupe(rayon);
    if(!vecteurDecoupe(point,2))throw Error('Point d’accrochage invalide.');
    if(!rayon)return null;
    const [X,Y]=point,x0=X-rayon,y0=Y-rayon,x1=X+rayon,y1=Y+rayon;
    let travail=0;
    function borner(n){
      travail+=n;
      if(travail>1000000)throw Error('Accrochage trop complexe. Réduire le rayon.');
    }
    function parcourir(a,b,c,d,voir,n=index){
      borner(1);
      if(n.x1<a||n.y1<b||n.x0>c||n.y0>d)return false;
      if(n.gauche)return parcourir(a,b,c,d,voir,n.gauche)||parcourir(a,b,c,d,voir,n.droite);
      borner(n.fin-n.debut);
      for(let i=n.debut;i<n.fin;i++){
        const t=triangles[i];
        if(t.x1>=a&&t.y1>=b&&t.x0<=c&&t.y0<=d&&voir(t))return true;
      }
      return false;
    }
    const sommets=new Set(),bords=new Set();
    parcourir(x0,y0,x1,y1,({i})=>{
      for(let j=i;j<i+3;j++){sommets.add(f[j]);bords.add(coins[j])}
    });
    const mesure=(x,y,z,indice)=>({x,y,z,indice,distance:Math.hypot(x-X,y-Y)});
    function masque({x,y,z},ignore){
      return parcourir(x,y,x,y,t=>{
        if(ignore(t.i))return false;
        const p=poids(t,x,y,z);
        return p[0]>=0&&p[1]>=0&&p[2]>=0&&p[3]>0;
      });
    }
    function cible({x,y,indice},type){
      compter(travail);
      return {point:[x,y],type,indice};
    }
    const candidats=[];
    for(const i of sommets){
      const p=mesure(proj[3*i],proj[3*i+1],proj[3*i+2],i);
      if(p.distance<=rayon)candidats.push(p);
    }
    for(const p of candidats.sort(ordre)){
      const i=p.indice;
      if(!masque(p,j=>f[j]===i||f[j+1]===i||f[j+2]===i))return cible(p,'sommet');
    }
    candidats.length=0;
    for(const i of bords){
      const a=3*aretes[2*i],b=3*aretes[2*i+1],x=proj[a],y=proj[a+1],z=proj[a+2];
      const dx=proj[b]-x,dy=proj[b+1]-y,dz=proj[b+2]-z,l=Math.max(Math.abs(dx),Math.abs(dy));
      if(!l)continue;
      const u=dx/l,v=dy/l,t=Math.max(0,Math.min(1,((X-x)*u+(Y-y)*v)/(dx*u+dy*v)));
      const mesurer=t=>t===1?mesure(proj[b],proj[b+1],proj[b+2],i):mesure(x+t*dx,y+t*dy,z+t*dz,i);
      const p=mesurer(t);
      if(p.distance<=rayon)candidats.push({...p,t,mesurer});
    }
    let meilleur;
    for(const p of candidats.sort(ordre)){
      if(meilleur&&p.distance>meilleur.distance)break;
      const {t,mesurer,indice}=p,incident=j=>coins[j]===indice||coins[j+1]===indice||coins[j+2]===indice;
      if(!masque(p,incident)){
        if(!meilleur||ordre(p,meilleur)<0)meilleur=p;
        continue;
      }
      const A=mesurer(0),B=mesurer(1),occultes=[];
      parcourir(Math.max(x0,Math.min(A.x,B.x)),Math.max(y0,Math.min(A.y,B.y)),
        Math.min(x1,Math.max(A.x,B.x)),Math.min(y1,Math.max(A.y,B.y)),tri=>{
          if(incident(tri.i))return;
          const L=poids(tri,A.x,A.y,A.z),R=poids(tri,B.x,B.y,B.z);
          if(L[3]<=0&&R[3]<=0)return;
          let debut=0,fin=1;
          for(let k=0;k<4;k++){
            if(L[k]<0&&R[k]<0)return;
            if(L[k]<0)debut=Math.max(debut,L[k]/(L[k]-R[k]));
            if(R[k]<0)fin=Math.min(fin,L[k]/(L[k]-R[k]));
          }
          if(debut<fin)occultes.push([debut,fin]);
        });
      // Seules les limites de la portion masquée qui contient le point le plus proche comptent.
      let debut=-1,fin=-1;
      for(const [a,b] of occultes.sort((a,b)=>a[0]-b[0])){
        if(a>t&&a>fin)break;
        if(a>fin){debut=a;fin=b}else fin=Math.max(fin,b);
      }
      if(debut<=t&&t<=fin)for(const e of [debut,fin]){
        if(e<=0||e>=1)continue;
        const choix=mesurer(e);
        if(choix.distance<=rayon&&(!meilleur||ordre(choix,meilleur)<0))meilleur=choix;
      }
    }
    if(meilleur)return cible(meilleur,'arete');
    compter(travail);
    return null;
  };
}

function decouperLibre(base,points,plan='xy',traverser=false,accrochage=0,pasAngle){
  verifierTailleDecoupe(base);
  const projeter=projectionDecoupe(plan);
  if(typeof traverser!=='boolean')throw Error('Option traverser invalide.');
  verifierRayonDecoupe(accrochage);
  if(pasAngle!==undefined&&(!Number.isInteger(pasAngle)||pasAngle<1||pasAngle>180||360%pasAngle!==0))
    throw Error('Pas angulaire invalide. Choisir un diviseur entier de 360 entre 1 et 180 degrés.');
  if(!Array.isArray(points)||points.length<2||points.length>64||![...points].every(p=>vecteurDecoupe(p,2)))
    throw Error('Tracer de 2 à 64 points de deux coordonnées.');
  const cle=(a,b)=>Math.min(a,b)*300000+Math.max(a,b);
  const traces=new Set(),eps=1e-9;
  let travail=0;
  function borner(n){
    travail+=n;
    if(travail>16000000)throw Error('Découpe trop complexe. Raccourcir le tracé.');
  }

  // Les poids barycentriques et la profondeur sont affines le long du trait.
  function intersections(f,proj,a,b){
    const portions=[];
    for(let i=0;i<f.length;i+=3){
      const A=3*f[i],B=3*f[i+1],C=3*f[i+2];
      const x=proj[A],y=proj[A+1],p=proj[B]-x,q=proj[B+1]-y,r=proj[C]-x,s=proj[C+1]-y;
      const det=p*s-q*r;
      if((traverser?Math.abs(det):det)<=1e-12*(p*p+q*q+r*r+s*s))continue;
      const poids=([X,Y])=>{
        const m=((X-x)*s-(Y-y)*r)/det,n=(p*(Y-y)-q*(X-x))/det;
        return [1-m-n,m,n];
      };
      const L=poids(a),R=poids(b);
      let debut=0,fin=1;
      for(let k=0;k<3;k++){
        if(Math.abs(L[k])<eps)L[k]=0;
        if(Math.abs(R[k])<eps)R[k]=0;
        if(L[k]<0&&R[k]<0){fin=-1;break}
        if(L[k]<0)debut=Math.max(debut,L[k]/(L[k]-R[k]));
        if(R[k]<0)fin=Math.min(fin,L[k]/(L[k]-R[k]));
      }
      if(fin-debut<=eps)continue;
      const profondeur=P=>P[0]*proj[A+2]+P[1]*proj[B+2]+P[2]*proj[C+2];
      portions.push({i,L,R,debut,fin,z0:profondeur(L),z1:profondeur(R)});
    }
    if(traverser||portions.length<2)return portions;
    // Un changement de triangle au premier plan peut cacher une partie d'une face.
    const evenements=[];
    for(const p of portions)evenements.push([p.debut,p,true],[p.fin,p,false]);
    evenements.sort((a,b)=>a[0]-b[0]);
    const actifs=new Set(),visibles=[];
    let precedent=0;
    for(const [t,p,entree] of evenements){
      if(t-precedent>eps&&actifs.size){
        borner(actifs.size);
        let premier,z=-Infinity;
        const milieu=(precedent+t)/2;
        for(const portion of actifs){
          const d=portion.z0*(1-milieu)+portion.z1*milieu;
          if(d>z){premier=portion;z=d}
        }
        const dernier=visibles.at(-1);
        if(dernier?.i===premier.i&&precedent-dernier.fin<=eps)dernier.fin=t;
        else visibles.push({...premier,debut:precedent,fin:t});
      }
      if(entree)actifs.add(p);else actifs.delete(p);
      precedent=t;
    }
    return visibles;
  }

  function segment(m,a,b,projectionBase){
    if(Math.hypot(a[0]-b[0],a[1]-b[1])<eps)throw Error('Deux points successifs du tracé sont confondus.');
    const {faces:f,pos,uv,coutures}=m;
    borner(f.length/3);
    const proj=projectionBase??projeter(pos);
    const portions=intersections(f,proj,a,b);
    if(!portions.length)return m;
    const positions=Array.from(pos),bords=new Map(),interieurs=new Map();
    function ajouter(i,poids){
      if(positions.length>=900000)throw Error('Découpe limitée à 300 000 sommets.');
      const id=positions.length/3;
      for(let k=0;k<3;k++)positions.push(poids[0]*pos[3*f[i]+k]+poids[1]*pos[3*f[i+1]+k]+poids[2]*pos[3*f[i+2]+k]);
      return id;
    }
    function inserer({i,L,R},t){
      const poids=L.map((v,k)=>v*(1-t)+R[k]*t);
      const sommet=poids.findIndex(x=>x>=1-eps);
      if(sommet>=0)return f[i+sommet];
      const nul=poids.findIndex(x=>x<=eps);
      if(nul<0){
        if(!interieurs.has(i))interieurs.set(i,[]);
        const id=ajouter(i,poids);
        interieurs.get(i).push({id,poids,t});return id;
      }
      const j=(nul+1)%3,k=(nul+2)%3,ab=cle(f[i+j],f[i+k]);
      const direct=f[i+j]<f[i+k],fraction=direct?poids[k]:poids[j];
      if(!bords.has(ab))bords.set(ab,[]);
      const liste=bords.get(ab);
      borner(liste.length);
      const deja=liste.find(p=>Math.abs(p.fraction-fraction)<eps);
      if(deja)return deja.id;
      poids[nul]=0;poids[j]=direct?1-fraction:fraction;poids[k]=1-poids[j];
      const id=ajouter(i,poids);
      liste.push({id,fraction,t});return id;
    }
    for(const p of portions){
      const A=inserer(p,p.debut),B=inserer(p,p.fin);
      if(A!==B)traces.add(cle(A,B));
    }
    if(positions.length===pos.length)return m;
    // Une intersection d'arête est partagée par toutes ses faces, même vues de profil.
    for(const [ab,liste] of bords)if(traces.delete(ab)){
      let debut=Math.floor(ab/300000);
      for(const p of liste.sort((a,b)=>a.fraction-b.fraction)){
        traces.add(cle(debut,p.id));debut=p.id;
      }
      traces.add(cle(debut,ab%300000));
    }
    const faces=[],carte=[],marques=[];
    for(let i=0;i<f.length;i+=3){
      const nouveaux=interieurs.get(i)||[];
      for(let k=0;k<3;k++){
        const j=(k+1)%3,liste=bords.get(cle(f[i+k],f[i+j]));
        if(!liste)continue;
        for(const {id,fraction,t} of liste){
          const poids=[0,0,0];
          poids[j]=f[i+k]<f[i+j]?fraction:1-fraction;poids[k]=1-poids[j];
          nouveaux.push({id,poids,t});
        }
      }
      if(!nouveaux.length){
        faces.push(f[i],f[i+1],f[i+2]);
        if(uv)for(let k=i;k<i+3;k++){carte.push(uv[2*k],uv[2*k+1]);marques.push(coutures[k])}
        continue;
      }
      if(faces.length+f.length-i+3*nouveaux.length>600000)throw Error('Découpe limitée à 200 000 triangles.');
      // Dans le triangle de référence, insérer dans l'ordre du trait relie chaque paire successive.
      const coins=[0,1,2].map(k=>({id:f[i+k],poids:[+(k===0),+(k===1),+(k===2)]}));
      const aire=({poids:a},{poids:b},{poids:c})=>(b[1]-a[1])*(c[2]-a[2])-(b[2]-a[2])*(c[1]-a[1]);
      let morceaux=[coins];
      for(const p of nouveaux.sort((a,b)=>a.t-b.t)){
        borner(morceaux.length);
        const suite=[];
        let trouve=false;
        for(const tri of morceaux){
          const parts=tri.map((a,k)=>aire(a,tri[(k+1)%3],p));
          const tol=1e-10*aire(...tri);
          if(parts.some(x=>x< -tol)){suite.push(tri);continue}
          trouve=true;
          for(let k=0;k<3;k++)if(parts[k]>tol)suite.push([tri[k],tri[(k+1)%3],p]);
        }
        if(!trouve)throw Error('Tracé trop proche d’un sommet.');
        morceaux=suite;
      }
      if(faces.length+f.length-i-3+3*morceaux.length>600000)throw Error('Découpe limitée à 200 000 triangles.');
      for(const tri of morceaux){
        verifierTriangleElements(positions,tri[0].id,tri[1].id,tri[2].id);
        for(let k=0;k<3;k++){
          const {id,poids}=tri[k];
          faces.push(id);
          if(!uv)continue;
          for(let d=0;d<2;d++)carte.push(poids[0]*uv[2*i+d]+poids[1]*uv[2*i+2+d]+poids[2]*uv[2*i+4+d]);
          const cote=poids.findIndex((x,l)=>!x&&!tri[(k+1)%3].poids[l]);
          marques.push(cote<0?0:coutures[i+(cote+1)%3]);
        }
      }
    }
    const resultat={pos:Float64Array.from(positions),faces:Uint32Array.from(faces)};
    if(uv){resultat.uv=Float32Array.from(carte);resultat.coutures=Uint8Array.from(marques)}
    return resultat;
  }

  const topo=topologieElements(base),voisins=voisinageAretes(base,topo);
  if(voisins.oppose.includes(-2))throw Error('Découpe impossible sur un maillage non-manifold ou mal orienté.');
  let projectionBase,cible;
  if(accrochage){
    projectionBase=projeter(base.pos);
    cible=accrochageProjete(base.faces,projectionBase,topo,borner);
  }
  points=points.map(p=>cible?.(p,accrochage)?.point??p.slice());
  if(cible&&!points.every(p=>vecteurDecoupe(p,2)))throw Error('Point d’accrochage trop éloigné.');
  if(pasAngle!==undefined){
    const premier=points[0],dernier=points.at(-1),ferme=premier[0]===dernier[0]&&premier[1]===dernier[1];
    const pas=pasAngle*Math.PI/180;
    for(let i=1;i<points.length;i++){
      const [x,y]=points[i-1],dx=points[i][0]-x,dy=points[i][1]-y;
      const longueur=Math.hypot(dx,dy),angle=Math.atan2(dy,dx);
      if(longueur<eps)throw Error('Deux points successifs du tracé sont confondus.');
      const degres=Math.round(angle/pas)*pasAngle,corrige=degres*Math.PI/180;
      // Garder les coordonnées exactes si seule la précision trigonométrique les distingue.
      if(Math.abs(corrige-angle)<=32*Number.EPSILON)continue;
      if(ferme&&i===points.length-1)throw Error('Fermeture du tracé incompatible avec le pas angulaire.');
      const cos=Math.abs(degres%180)===90?0:Math.cos(corrige);
      const sin=degres%180===0?0:Math.sin(corrige);
      points[i]=[x+longueur*cos,y+longueur*sin];
      if(!vecteurDecoupe(points[i],2))throw Error('Point corrigé trop éloigné.');
    }
  }
  let resultat=base;
  for(let i=1;i<points.length;i++)resultat=segment(resultat,points[i-1],points[i],resultat===base?projectionBase:undefined);
  if(resultat===base)throw Error('Le tracé ne crée aucune arête. Traverser une face de la pièce.');
  const sortie=topologieElements(resultat),selection=[];
  for(let i=0;i<sortie.aretes.length;i+=2)
    if(traces.has(cle(sortie.aretes[i],sortie.aretes[i+1])))selection.push(i/2);
  if(selection.length!==traces.size)throw Error('Raccord de découpe ambigu.');
  const apres=voisinageAretes(resultat,sortie);
  if(apres.oppose.includes(-2)||(!voisins.oppose.includes(-1)&&apres.oppose.includes(-1)))throw Error('Raccord de découpe ouvert ou mal orienté.');
  if(resultat.uv)verifierCoutures(resultat);
  return {base:resultat,selection,points};
}
