// Les bords de la sélection coupent le patron sans marquer de nouvelles coutures.
function deplierUV(base,marge=.01,selection){
  if(!Number.isFinite(marge)||marge<0||marge>.1)throw Error('Marge UV attendue entre 0 et 10 %.');
  const {pos,faces:f}=base,n=f.length,coutures=base.coutures??new Uint8Array(n);
  if(!n||n%3||n>600000||pos.length>900000||pos.length%3||coutures.length!==n)
    throw Error('Dépliage impossible. Vérifier la base, ses coutures et les limites de la scène.');
  if(!coutures.every(v=>v===0||v===1))throw Error('Marques de couture invalides.');
  verifierCoutures({faces:f,coutures});
  verifierEpinglesUV(base);
  // 0 = face conservée, -1 = à ranger, numéro positif = îlot épinglé.
  const zone=new Int32Array(n/3);
  if(selection===undefined)zone.fill(-1);
  else{
    if(!base.uv)throw Error('Créer une carte UV avant de déplier une sélection.');
    if(!Array.isArray(selection)||!selection.length)throw Error('Choisir au moins une face à déplier.');
    for(const t of selection){
      if(!Number.isInteger(t)||t<0||t>=zone.length)throw Error('Face hors limites.');
      if(zone[t])throw Error('Face répétée.');
      zone[t]=-1;
    }
  }
  const local=zone.includes(0),uv=local?base.uv.slice():new Float32Array(2*n);
  const {oppose}=voisinageAretes(base,topologieElements(base));
  const parent=Int32Array.from({length:n},(_,i)=>i);
  function racine(i){
    while(i!==parent[i])i=parent[i]=parent[parent[i]];
    return i;
  }
  for(let i=0;i<n;i++){
    if(!zone[i/3|0])continue;
    if(oppose[i]===-2)throw Error('Dépliage impossible sur une arête non-manifold ou mal orientée.');
    if(coutures[i]||oppose[i]>=0&&!zone[oppose[i]/3|0])oppose[i]=-1;
    const j=oppose[i];
    if(j>=0)parent[racine(i)]=racine(suivantUV(j));
  }

  const numero=new Int32Array(n).fill(-1),sommet=new Int32Array(n),vus=new Uint8Array(n/3);
  const ordre=new Int32Array(n/3),carte=new Float64Array(2*n),ilots=[];
  let fin=0,travail=0,fixes=0;
  function borner(cout){
    travail+=cout;
    if(travail>52000000)throw Error('Dépliage trop complexe. Diviser les grands îlots avec des coutures.');
  }
  for(let depart=0;depart<n;depart+=3){
    if(!zone[depart/3]||vus[depart/3])continue;
    const debut=fin,bord=[],id=ilots.length+fixes+1,ancres=new Map();
    let nv=0;
    ordre[fin++]=depart;vus[depart/3]=1;
    // Le premier coin de chaque triangle traversé donne le côté déjà posé.
    for(let i=debut;i<fin;i++){
      const c=ordre[i],t=c-c%3;
      for(let j=t;j<t+3;j++){
        const s=racine(j);
        if(numero[s]<0)numero[s]=nv++;
        sommet[j]=numero[s];
        if(base.epingles?.[j]){
          const a=2*sommet[j],k=ancres.get(a);
          if(k!==undefined&&(base.uv[k]!==base.uv[2*j]||base.uv[k+1]!==base.uv[2*j+1]))
            throw Error('Épingles incompatibles sur un même sommet UV. Ajouter une couture ou libérer un coin.');
          ancres.set(a,2*j);
        }
        const k=oppose[j];
        if(k<0)bord.push(j);
        else if(!vus[k/3|0]){vus[k/3|0]=1;ordre[fin++]=k}
      }
    }
    const nf=fin-debut;
    if(!bord.length)throw Error('Îlot '+id+' fermé. Marquer des coutures pour l’ouvrir avant de déplier.');
    if(bord.length<3||2*nv-nf-bord.length!==2)
      throw Error('Îlot '+id+' à ouvrir davantage. Relier ses bords par une couture pour obtenir un disque.');
    const suivant=new Int32Array(nv).fill(-1);
    for(const c of bord){
      if(suivant[sommet[c]]!==-1)throw Error('Îlot '+id+' avec un bord pincé. Vérifier les coutures.');
      suivant[sommet[c]]=sommet[suivantUV(c)];
    }
    const ancre=sommet[bord[0]];
    let autre=ancre,courant=ancre;
    for(let i=1;i<=bord.length;i++){
      courant=suivant[courant];
      if(courant<0||(courant===ancre)!==(i===bord.length))throw Error('Îlot '+id+' au contour ambigu. Vérifier ses coutures.');
      if(i===(bord.length>>1))autre=courant;
    }
    const xy=new Float64Array(2*nv).fill(NaN),tri=new Float64Array(5*nf);
    let aire3=0,exact=true;
    for(let i=debut;i<fin;i++){
      const a=ordre[i],b=suivantUV(a),c=suivantUV(b);
      const A=3*f[a],B=3*f[b],C=3*f[c];
      const x=pos[B]-pos[A],y=pos[B+1]-pos[A+1],z=pos[B+2]-pos[A+2];
      const p=pos[C]-pos[A],q=pos[C+1]-pos[A+1],r=pos[C+2]-pos[A+2];
      const l=x*x+y*y+z*z,aire=Math.hypot(y*r-z*q,z*p-x*r,x*q-y*p);
      if(!(aire>1e-12*Math.sqrt(l*(p*p+q*q+r*r))))throw Error('Triangle trop aplati pour le dépliage UV.');
      aire3+=aire;
      const u=(x*p+y*q+z*r)/l,v=aire/l;
      const h=2*sommet[a],j=2*sommet[b],k=2*sommet[c],t=(i-debut)*5;
      tri[t]=h;tri[t+1]=j;tri[t+2]=k;tri[t+3]=u;tri[t+4]=v;
      if(i===debut){xy[h]=xy[h+1]=xy[j+1]=0;xy[j]=Math.sqrt(l)}
      const dx=xy[j]-xy[h],dy=xy[j+1]-xy[h+1],longueur=Math.hypot(dx,dy);
      const cos=longueur?dx/longueur:1,sin=longueur?dy/longueur:0;
      const X=xy[h]+Math.sqrt(l)*(cos*u-sin*v),Y=xy[h+1]+Math.sqrt(l)*(sin*u+cos*v);
      if(Number.isNaN(xy[k])){xy[k]=X;xy[k+1]=Y}
      else if(Math.hypot(xy[k]-X,xy[k+1]-Y)>1e-8*Math.sqrt(l))exact=false;
      if(Math.abs(longueur-Math.sqrt(l))>1e-8*Math.sqrt(l))exact=false;
    }
    if(ancres.size<2&&!exact){
      const p=2*ancre,q=2*autre;
      if(Math.hypot(xy[p]-xy[q],xy[p+1]-xy[q+1])<1e-6*Math.sqrt(aire3))xy[q]=xy[p]+Math.sqrt(aire3);
      conforme(xy,tri,[p,q],aire3,id);
    }
    if(ancres.size){
      // Une épingle laisse une rotation et une échelle libres. Ajuster ces deux
      // paramètres à la carte précédente autour de ce point sans le déplacer.
      const [a,k]=ancres.entries().next().value,x=xy[a],y=xy[a+1],u=base.uv[k],v=base.uv[k+1];
      let reel=0,imag=0,norme=0;
      for(let i=debut;i<fin;i++){
        const t=ordre[i]-ordre[i]%3;
        zone[t/3]=id;
        for(let j=t;j<t+3;j++){
          const b=2*sommet[j],dx=xy[b]-x,dy=xy[b+1]-y,du=base.uv[2*j]-u,dv=base.uv[2*j+1]-v;
          reel+=dx*du+dy*dv;imag+=dx*dv-dy*du;norme+=dx*dx+dy*dy;
        }
      }
      // Une carte aplatie ne donne parfois aucune direction autour de l'épingle.
      if(Math.hypot(reel,imag)<1e-10*Math.sqrt(norme)){reel=norme/Math.sqrt(aire3);imag=0}
      for(let b=0;b<xy.length;b+=2){
        const dx=xy[b]-x,dy=xy[b+1]-y;
        xy[b]=u+(dx*reel-dy*imag)/norme;
        xy[b+1]=v+(dy*reel+dx*imag)/norme;
      }
      let taille=0;
      for(const [b,j] of ancres){
        xy[b]=base.uv[j];xy[b+1]=base.uv[j+1];
        taille=Math.max(taille,(xy[b]-u)**2+(xy[b+1]-v)**2);
      }
      if(ancres.size>1){
        if(!taille)throw Error('Épingles UV confondues. Libérer un coin ou déplacer une épingle.');
        conforme(xy,tri,[...ancres.keys()],taille,id);
      }
      for(let i=debut;i<fin;i++){
        const t=ordre[i]-ordre[i]%3;
        for(let j=t;j<t+3;j++){
          const b=2*sommet[j];
          uv[2*j]=xy[b];uv[2*j+1]=xy[b+1];
          if(!(Math.abs(uv[2*j])<=1024&&Math.abs(uv[2*j+1])<=1024))throw Error('Épingles hors des limites UV.');
        }
        if(!(orientation(2*t,2*t+2,2*t+4)>0))throw Error('Îlot '+id+' replié ou aplati. Vérifier les épingles et les coutures.');
      }
      verifierBord({id,bord});
      fixes++;
      continue;
    }
    let aire2=0;
    for(let t=0;t<tri.length;t+=5){
      const a=tri[t],b=tri[t+1],c=tri[t+2];
      const d=(xy[b]-xy[a])*(xy[c+1]-xy[a+1])-(xy[c]-xy[a])*(xy[b+1]-xy[a+1]);
      if(!(d>0))throw Error('Îlot '+id+' replié. Ajouter une couture dans la zone courbe.');
      aire2+=d;
    }
    // Une même surface 3D reçoit la même aire UV, quelle que soit la distance entre les deux ancres.
    const e=Math.sqrt(aire3/aire2);
    let x=Infinity,y=Infinity,X=-Infinity,Y=-Infinity;
    for(let i=0;i<xy.length;i+=2){
      x=Math.min(x,xy[i]);X=Math.max(X,xy[i]);y=Math.min(y,xy[i+1]);Y=Math.max(Y,xy[i+1]);
    }
    const pivoter=Y-y>X-x;
    for(let i=debut;i<fin;i++){
      const t=ordre[i]-ordre[i]%3;
      for(let j=t;j<t+3;j++){
        const a=2*sommet[j];
        carte[2*j]=e*(pivoter?xy[a+1]-y:xy[a]-x);
        carte[2*j+1]=e*(pivoter?X-xy[a]:xy[a+1]-y);
      }
    }
    ilots.push({id,debut,fin,bord,w:e*(pivoter?Y-y:X-x),h:e*(pivoter?X-x:Y-y)});
  }

  if(fixes>1||fixes&&local)verifierVoisins();
  if(!ilots.length)return {...base,uv,coutures};
  // Les îlots libres partagent un carré vide. Aucune translation des épingles.
  const [gauche,basUV,cote]=fixes||local?carreLibre():[0,0,1];
  ilots.sort((a,b)=>b.h-a.h||b.w-a.w||a.id-b.id);
  const espace=marge+1e-7;
  function placer(e){
    let x=espace,y=espace,hauteur=0;
    for(const o of ilots){
      const w=o.w*e,h=o.h*e;
      if(x+w>cote-espace){y+=hauteur+espace;x=espace;hauteur=0}
      if(x+w>cote-espace||y+h>cote-espace)return false;
      o.x=x;o.y=y;x+=w+espace;hauteur=Math.max(hauteur,h);
    }
    return true;
  }
  let bas=0,haut=1/ilots.reduce((m,o)=>Math.max(m,o.w),0);
  for(let i=0;i<36;i++){
    const e=(bas+haut)/2;
    if(placer(e))bas=e;else haut=e;
  }
  if(!bas||!placer(bas))throw Error('Marge trop grande pour ces îlots. Réduire la marge UV.');
  const du=gauche+(cote-espace-ilots.reduce((x,o)=>Math.max(x,o.x+o.w*bas),0))/2;
  const dv=basUV+(cote-espace-ilots.reduce((y,o)=>Math.max(y,o.y+o.h*bas),0))/2;
  for(const o of ilots){
    for(let i=o.debut;i<o.fin;i++){
      const t=ordre[i]-ordre[i]%3;
      for(let j=2*t;j<2*t+6;j+=2){
        uv[j]=du+o.x+carte[j]*bas;uv[j+1]=dv+o.y+carte[j+1]*bas;
      }
      if(!(orientation(2*t,2*t+2,2*t+4)>0))throw Error('Îlot '+o.id+' aplati à la précision des UV. Simplifier la pièce.');
    }
    verifierBord(o);
  }
  return {...base,uv,coutures};

  // Moindres carrés conformes (LSCM). Dans chaque triangle, C-A doit approcher
  // (u + iv)(B-A). Les coordonnées fixées restent hors des directions de recherche.
  function conforme(x,tri,contraintes,aire,id){
    const l=x.length,diag=new Float64Array(l),r=new Float64Array(l),d=new Float64Array(l),ad=new Float64Array(l);
    for(let i=0;i<tri.length;i+=5){
      const u=tri[i+3],v=tri[i+4];
      diag[tri[i]]+=((u-1)**2+v*v)/v;
      diag[tri[i+1]]+=(u*u+v*v)/v;
      diag[tri[i+2]]+=1/v;
    }
    for(let i=0;i<l;i+=2)diag[i+1]=diag[i];
    // Produit par la matrice normale sans matérialiser de matrice dense.
    function produit(z,out){
      borner(tri.length/5);
      out.fill(0);
      for(let i=0;i<tri.length;i+=5){
        const a=tri[i],b=tri[i+1],c=tri[i+2],u=tri[i+3],v=tri[i+4];
        const dx=z[b]-z[a],dy=z[b+1]-z[a+1];
        const h=(z[c]-z[a]-u*dx+v*dy)/v,k=(z[c+1]-z[a+1]-v*dx-u*dy)/v;
        const bx=-u*h-v*k,by=v*h-u*k;
        out[a]-=h+bx;out[a+1]-=k+by;
        out[b]+=bx;out[b+1]+=by;out[c]+=h;out[c+1]+=k;
      }
      for(const p of contraintes)out[p]=out[p+1]=0;
    }
    produit(x,ad);
    let erreur=0;
    for(let i=0;i<l;i++){
      r[i]=-ad[i];d[i]=r[i]/diag[i];erreur+=r[i]*d[i];
    }
    for(let tour=0;tour<3072;tour++){
      if(erreur<=aire*1e-20)return;
      produit(d,ad);
      let den=0;
      for(let i=0;i<l;i++)den+=d[i]*ad[i];
      if(!(den>0))break;
      const pas=erreur/den;
      let reste=0;
      for(let i=0;i<l;i++){
        x[i]+=pas*d[i];r[i]-=pas*ad[i];
        reste+=r[i]*r[i]/diag[i];
      }
      const beta=reste/erreur;
      for(let i=0;i<l;i++)d[i]=r[i]/diag[i]+beta*d[i];
      erreur=reste;
    }
    throw Error('Dépliage sans convergence sur l’îlot '+id+'. Ajouter des coutures.');
  }

  function orientation(a,b,c){
    return (uv[b]-uv[a])*(uv[c+1]-uv[a+1])-(uv[b+1]-uv[a+1])*(uv[c]-uv[a]);
  }
  // Balayage sur U puis axes séparateurs. Un bord partagé est permis.
  function verifierVoisins(){
    const triangles=[];
    for(let i=0;i<uv.length;i+=6)if(zone[i/6]>=0&&orientation(i,i+2,i+4)){
      triangles.push({i,min:Math.min(uv[i],uv[i+2],uv[i+4]),max:Math.max(uv[i],uv[i+2],uv[i+4]),
        bas:Math.min(uv[i+1],uv[i+3],uv[i+5]),haut:Math.max(uv[i+1],uv[i+3],uv[i+5])});
    }
    function separe(a,b){
      const sens=Math.sign(orientation(a,a+2,a+4));
      for(let j=a;j<a+6;j+=2){
        const k=j===a+4?a:j+2;
        if(sens*orientation(j,k,b)<=0&&sens*orientation(j,k,b+2)<=0&&sens*orientation(j,k,b+4)<=0)return true;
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
        if(zone[a.i/6]===zone[b.i/6]||b.haut<=a.bas||b.bas>=a.haut)continue;
        if(!separe(a.i,b.i)&&!separe(b.i,a.i))throw Error('Une épingle impose un recouvrement UV. Déplacer ou libérer les épingles.');
      }
      actifs.length=n;actifs.push(a);
    }
  }

  // shortcut: grille conservatrice de 128 cases par côté, affiner si de fines bandes libres sont nécessaires.
  function carreLibre(){
    const m=128,pas=m+1,grille=new Int32Array(pas*pas);
    for(let i=0;i<uv.length;i+=6)if(zone[i/6]>=0){
      const bas=Math.max(0,Math.floor(m*Math.min(uv[i+1],uv[i+3],uv[i+5])));
      const haut=Math.min(m-1,Math.floor(m*Math.max(uv[i+1],uv[i+3],uv[i+5])));
      for(let y=bas;y<=haut;y++){
        let min=Infinity,max=-Infinity;
        for(let j=i;j<i+6;j+=2){
          const k=j===i+4?i:j+2,x=m*uv[j],h=m*uv[j+1],v=m*uv[k+1];
          if(Math.min(h,v)>y+1||Math.max(h,v)<y)continue;
          const bord=t=>h===v?x:x+(m*uv[k]-x)*Math.min(1,Math.max(0,(t-h)/(v-h)));
          const a=bord(y),b=bord(y+1);
          min=Math.min(min,a,b);max=Math.max(max,a,b);
        }
        const ligne=(y+1)*pas;
        const debut=Math.max(0,Math.floor(min)),fin=Math.min(m,Math.floor(max)+1);
        if(debut<fin){grille[ligne+debut+1]++;if(fin<m)grille[ligne+fin+1]--}
      }
    }
    let u=0,v=0,cote=0;
    for(let y=1;y<=m;y++){
      let occupe=0;
      for(let x=1;x<=m;x++){
        const i=y*pas+x;
        occupe+=grille[i];
        grille[i]=occupe?0:1+Math.min(grille[i-1],grille[i-pas],grille[i-pas-1]);
        if(grille[i]>cote){cote=grille[i];u=x-cote;v=y-cote}
      }
    }
    if(!cote)throw Error('Aucun carré UV libre. Réduire les îlots voisins ou élargir la sélection.');
    return [u/m,v/m,cote/m];
  }

  // Pour un disque dont tous les triangles ont une aire positive, un contour
  // simple garantit une seule couverture intérieure. Tester les UV après arrondi.
  function verifierBord({id,bord}){
    const erreur=()=>{throw Error('Recouvrement UV sur l’îlot '+id+'. Ajouter une couture pour le séparer.')};
    const segments=bord.map(i=>{
      const a=2*i,b=2*suivantUV(i);
      return {a,b,min:Math.min(uv[a],uv[b]),max:Math.max(uv[a],uv[b]),
        bas:Math.min(uv[a+1],uv[b+1]),haut:Math.max(uv[a+1],uv[b+1])};
    }).sort((a,b)=>a.min-b.min);
    const actifs=[];
    for(const s of segments){
      const {a,b}=s;
      borner(actifs.length);
      let n=0;
      for(const t of actifs){
        if(t.max<s.min)continue;
        actifs[n++]=t;
        if(t.haut<s.bas||t.bas>s.haut)continue;
        const {a:c,b:d}=t;
        if(sommet[b/2]===sommet[c/2]||sommet[d/2]===sommet[a/2]){
          if(orientation(a,b,c)===0&&orientation(a,b,d)===0&&
            (uv[b]-uv[a])*(uv[d]-uv[c])+(uv[b+1]-uv[a+1])*(uv[d+1]-uv[c+1])<0)erreur();
        }else if(orientation(a,b,c)*orientation(a,b,d)<=0&&orientation(c,d,a)*orientation(c,d,b)<=0)erreur();
      }
      actifs.length=n;actifs.push(s);
    }
  }
}
