// Main humaine stylisée avec avant-bras, en mm : poignet à l'origine, doigts vers +Y,
// pouce côté -X, paume vers +Z. La peau est une surface implicite maillée une seule fois
// main à plat, puis articulée : la topologie ne dépend donc jamais de la flexion.
function mainHumaine(flexion) {
  'use strict';
  // Dans un contexte vm de Node, chaque accès au global Math coûte cher : on le lit une fois.
  const {abs,cos,exp,hypot,max,min,sin,sqrt}=Math;
  const f=min(1,max(0,+flexion||0)), rad=Math.PI/180;
  const lisse=(a,b,x)=>{const t=min(1,max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
  const union=(a,b,k)=>{const h=max(k-abs(a-b),0)/k;return min(a,b)-h*h*k/4;};
  const croix=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const unite=v=>{const l=hypot(v[0],v[1],v[2]);return [v[0]/l,v[1]/l,v[2]/l];};
  const vers=(o,u,s)=>[o[0]+u[0]*s,o[1]+u[1]*s,o[2]+u[2]*s];

  // Segment charnu : rayon interpolé de ra à rb, taille w au milieu, aplati de kz selon n (n ⟂ axe).
  const fuseau=(a,b,ra,rb,n,kz,w=0)=>{
    const d=[b[0]-a[0],b[1]-a[1],b[2]-a[2]];
    return {a,d,l2:d[0]*d[0]+d[1]*d[1]+d[2]*d[2],ra,rb,n,e:1/kz-1,w};
  };
  const versFuseau=(c,x,y,z)=>{
    let px=x-c.a[0],py=y-c.a[1],pz=z-c.a[2];
    const e=(px*c.n[0]+py*c.n[1]+pz*c.n[2])*c.e;
    px+=e*c.n[0];py+=e*c.n[1];pz+=e*c.n[2];
    const t=min(1,max(0,(px*c.d[0]+py*c.d[1]+pz*c.d[2])/c.l2));
    px-=t*c.d[0];py-=t*c.d[1];pz-=t*c.d[2];
    return sqrt(px*px+py*py+pz*pz)-(c.ra+(c.rb-c.ra)*t-c.w*4*t*(1-t));
  };
  const versGalet=(g,x,y,z)=>{
    const u=(x-g[0])/g[3],v=(y-g[1])/g[4],w=(z-g[2])/g[5];
    const k0=sqrt(u*u+v*v+w*w),k1=sqrt(u*u/(g[3]*g[3])+v*v/(g[4]*g[4])+w*w/(g[5]*g[5]));
    return k1>0?k0*(k0-1)/k1:-min(g[3],g[4],g[5]);
  };

  // Les têtes des métacarpiens suivent un arc, la paume est légèrement voûtée.
  const arcY=x=>74-.1*x-.0075*x*x, vouteZ=x=>.004*x*x;
  // Doigt : origine o (articulation de base), axe u, normale dorsale n, longueurs L des trois
  // segments, rayons r aux quatre nœuds. ecart = angle depuis +Y vers +X ; pose = [f=0, f=1].
  const doigt=(o,ecart,leve,roulis,L,r,kz,k,taille,pose)=>{
    const a=ecart*rad, b=leve*rad;
    const u=[sin(a)*cos(b),cos(a)*cos(b),sin(b)];
    const dos=unite([u[0]*u[2],u[1]*u[2],u[2]*u[2]-1]), cote=croix(u,dos);
    const q=roulis*rad, n=dos.map((v,i)=>v*cos(q)+cote[i]*sin(q));
    const pts=[o,vers(o,u,L[0]),vers(o,u,L[0]+L[1]),vers(o,u,L[0]+L[1]+L[2])];
    const os=[0,1,2].map(i=>fuseau(pts[i],pts[i+1],r[i],r[i+1],n,kz,i<2?taille:0));
    // La pulpe gonfle le dernier segment côté paume seulement.
    const pulpe=t=>vers(vers(pts[2],u,t*L[2]),n,-.17*r[3]), rayon=t=>r[2]+(r[3]-r[2])*t-.12;
    const tout=L[0]+L[1]+L[2];
    return {o,u,n,L,r,k,pts,os,pulpe:fuseau(pulpe(.28),pulpe(.82),rayon(.28),rayon(.82),n,kz),
      ecart,pose,milieu:vers(o,u,tout/2),portee:tout/2+r[0]};
  };
  const main=(x,L,r,ecart,pose)=>doigt([x,arcY(x),vouteZ(x)+.5],ecart,0,0,L,r,.88,5,.3,pose);
  const doigts=[
    // Pouce : métacarpien noyé dans l'éminence thénar, ongle tourné vers l'extérieur.
    doigt([-17,14,4],-36,14,50,[44,34,27],[15,11.2,9.8,8.2],.9,11,0,[[-36,0,5,8],[-34,10,12,20]]),
    main(-28,[44,27,22.5],[8.4,7.7,6.9,6.2],-12,[[-1.8,7,10,6],[-1.2,18,24,13]]),
    main(-9.5,[46,29,23.5],[8.7,8,7.1,6.4],-3,[[-.6,8,12,7],[-.4,21,28,15]]),
    main(9.3,[44,28,23],[8.3,7.6,6.8,6.1],6,[[1,9,12,7],[.8,25,32,17]]),
    main(26.6,[44.5,27.5,23],[7.3,6.7,6,5.4],15,[[2.4,9,12,7],[1.8,28,35,19]]),
  ];
  const versDoigt=(g,x,y,z)=>{
    const d=min(versFuseau(g.os[0],x,y,z),versFuseau(g.os[1],x,y,z),versFuseau(g.os[2],x,y,z));
    return union(d,versFuseau(g.pulpe,x,y,z),2.5);
  };

  const bras=fuseau([0,-90,0],[0,5,0],32.5,25,[0,0,1],.7);
  // Coussinets et reliefs fixes : [x,y,z, rx,ry,rz, fondu].
  const galets=[
    [24,27,5, 12,27,10, 9],      // éminence hypothénar
    [-17,30,7, 15,22,9, 9],      // éminence thénar
    [-1,65,6.5, 31,9,5.5, 7],    // coussinets sous les doigts
    [20,-6,-6.5, 6.5,7.5,6.5, 6],// tête de l'ulna au dos du poignet
    ...doigts.slice(1).map(g=>[g.o[0],g.o[1]-1,g.o[2]-3.2, 6.3,7.4,6.3, 5]), // jointures
  ];
  // Paume : contour arrondi dans le plan, extrudé avec une épaisseur qui fond vers les doigts.
  const versPaume=(x,y,z)=>{
    const dx=abs(x+1)-(24+13*lisse(2,52,y))+10, dy=max(y-arcY(x)-5,-14-y)+10;
    const plan=sqrt(max(dx,0)**2+max(dy,0)**2)+min(max(dx,dy),0)-10;
    const h=13.5-4*lisse(5,70,y), bord=h-1;
    const a=plan+bord, b=abs(z-vouteZ(x)-1)-h+bord;
    return sqrt(max(a,0)**2+max(b,0)**2)+min(max(a,b),0)-bord;
  };
  // Le pouce fait corps avec la paume ; les quatre doigts s'y fondent mais jamais entre eux.
  const peau=(x,y,z)=>{
    let d=union(versPaume(x,y,z),versFuseau(bras,x,y,z),9), m=Infinity;
    for(const g of galets) d=union(d,versGalet(g,x,y,z),g[6]);
    for(let i=0;i<5;i++){
      // Un doigt plus loin que le fondu ne change rien ; au-delà de 6 mm de toute surface seul le signe compte.
      const g=doigts[i], c=g.milieu, loin=sqrt((x-c[0])**2+(y-c[1])**2+(z-c[2])**2)-g.portee;
      const e=loin>=min(d,6)+g.k?d:union(d,versDoigt(g,x,y,z),g.k);
      if(i) m=min(m,e); else d=e;
    }
    return max(m,-80-y);
  };

  // Articulation. Rotation d'angle a autour de l'axe unitaire k passant par c, en matrice 3×4.
  const tourner=(c,k,a)=>{
    const s=sin(a), q=1-cos(a), m=[];
    for(let i=0;i<3;i++){
      for(let j=0;j<3;j++) m.push(q*k[i]*k[j]+(i===j?1-q:s*(i===(j+1)%3?1:-1)*k[3-i-j]));
      m.push(c[i]-m[4*i]*c[0]-m[4*i+1]*c[1]-m[4*i+2]*c[2]);
    }
    return m;
  };
  const composer=(A,B)=>{
    const m=[];
    for(let i=0;i<12;i+=4) for(let j=0;j<4;j++)
      m.push(A[i]*B[j]+A[i+1]*B[4+j]+A[i+2]*B[8+j]+(j===3?A[i+3]:0));
    return m;
  };
  for(const g of doigts){
    // La base se lève vers la paume (+Z) ; les deux autres articulations plient vers la pulpe.
    const [p,q]=g.pose, lever=unite(croix(g.u,[0,0,1])), plier=croix(g.n,g.u), angle=i=>(p[i]+(q[i]-p[i])*f)*rad;
    let M=tourner(g.o,[0,0,1],g.ecart*rad-angle(0));
    g.M=[0,1,2].map(i=>M=composer(M,tourner(g.pts[i],i?plier:lever,angle(i+1))));
  }
  // Mélange linéaire des segments : chaque sommet suit le doigt le plus proche, et dans ce doigt
  // les segments en aval de sa position le long de l'axe. Le partage est net entre deux doigts
  // voisins, progressif entre le pouce et l'index pour que la commissure s'étire sans se plier.
  // shortcut: aucun contact entre doigts ni conservation du volume, à revoir pour une pose plus fermée que ce geste (poing, pince).
  const d5=new Float64Array(5);
  const poser=(x,y,z,out,k)=>{
    let somme=0, X=0, Y=0, Z=0, reste=1;
    for(let i=0;i<5;i++){ d5[i]=versDoigt(doigts[i],x,y,z); if(i) somme+=exp(-min(60,d5[i]/2)); }
    const pouce=1/(1+exp(min(60,(d5[0]-min(d5[1],d5[2],d5[3],d5[4]))/3.5)));
    for(let i=0;i<5;i++){
      const g=doigts[i], d=d5[i];
      const part=(i?(1-pouce)*exp(-min(60,d/2))/somme:pouce)*(1-lisse(1.5,i?7:13,d));
      if(part<1e-6) continue;
      const s=(x-g.o[0])*g.u[0]+(y-g.o[1])*g.u[1]+(z-g.o[2])*g.u[2];
      const b=(i?1.25:.9)*g.r[0];
      let w=part*lisse(-b,b,s), l=0;
      for(let j=0;j<3;j++){
        const c=.75*g.r[j+1], suite=j<2?lisse(l+g.L[j]-c,l+g.L[j]+c,s):0, poids=w*(1-suite), m=g.M[j];
        X+=poids*(m[0]*x+m[1]*y+m[2]*z+m[3]);
        Y+=poids*(m[4]*x+m[5]*y+m[6]*z+m[7]);
        Z+=poids*(m[8]*x+m[9]*y+m[10]*z+m[11]);
        reste-=poids; w*=suite; l+=g.L[j];
      }
    }
    out[k]=X+reste*x; out[k+1]=Y+reste*y; out[k+2]=Z+reste*z;
  };

  // Maillage dual : un sommet par cellule traversée par la surface, un quadrilatère par arête
  // de grille traversée. Le pas en Y s'allonge sur l'avant-bras, qui n'a pas de détail.
  const mailler=()=>{
    const pas=(a,b,h)=>{const v=[];for(let t=a;t<b;t+=h(t))v.push(t);return v;};
    const xs=pas(-90.3,62,()=>1.6), zs=pas(-25.1,47,()=>2.1);
    const ys=pas(-86,186,y=>y<-18?5:y<-6?3:2.45);
    const nx=xs.length, ny=ys.length, nz=zs.length, pasY=nx, pasZ=nx*ny;
    const champ=new Float64Array(nx*ny*nz);
    // Une valeur presque nulle donnerait des triangles minuscules : on l'écarte du zéro.
    const net=v=>abs(v)<.15?(v<0?-.15:.15):v;
    for(let k=0,n=0;k<nz;k++) for(let j=0;j<ny;j++) for(let i=0;i<nx;i++) champ[n++]=net(peau(xs[i],ys[j],zs[k]));
    // Une face de grille aux signes alternés donnerait une arête à quatre triangles :
    // son coin le plus proche de zéro change de camp.
    for(let tour=0,n=1;n&&tour<8;tour++){
      n=0;
      for(let k=0;k<nz-1;k++) for(let j=0;j<ny-1;j++) for(let i=0;i<nx-1;i++) for(let axe=0;axe<3;axe++){
        const c=i+pasY*j+pasZ*k, u=[pasY,pasZ,1][axe], v=[pasZ,1,pasY][axe], A=champ[c]<0;
        if(champ[c+u]<0===A||champ[c+v]<0===A||champ[c+u+v]<0!==A) continue;
        const m=[c,c+u,c+u+v,c+v].reduce((a,b)=>abs(champ[b])<abs(champ[a])?b:a);
        champ[m]=champ[m]<0?.15:-.15; n++;
      }
    }
    const sommet=new Int32Array(champ.length).fill(-1), repos=[];
    const coin=[0,1,pasY,pasY+1,pasZ,pasZ+1,pasZ+pasY,pasZ+pasY+1];
    const aretes=[0,1,2,3,4,5,6,7,0,2,1,3,4,6,5,7,0,4,1,5,2,6,3,7];
    for(let k=0;k<nz-1;k++) for(let j=0;j<ny-1;j++) for(let i=0;i<nx-1;i++){
      const c=i+pasY*j+pasZ*k;
      let n=0, X=0, Y=0, Z=0, bord=0, bx=0, bz=0;
      for(let e=0;e<24;e+=2){
        const a=aretes[e], b=aretes[e+1], va=champ[c+coin[a]], vb=champ[c+coin[b]];
        if(va<0===vb<0) continue;
        const t=va/(va-vb), axe=e>>3;
        const x=xs[i+(a&1)]+(axe===0?t*(xs[i+1]-xs[i]):0), z=zs[k+(a>>2)]+(axe===2?t*(zs[k+1]-zs[k]):0);
        X+=x; Y+=ys[j+(a>>1&1)]+(axe===1?t*(ys[j+1]-ys[j]):0); Z+=z; n++;
        if(axe!==1){ bx+=x; bz+=z; bord++; }
      }
      if(!n) continue;
      sommet[c]=repos.length/3;
      // Rangée de la coupe du bras : plane à Y=-80, son bord suit le contour sans dentelure.
      if(j!==1) repos.push(X/n,Y/n,Z/n); else repos.push(bord?bx/bord:X/n,-80,bord?bz/bord:Z/n);
    }
    const faces=[];
    const long2=(a,b)=>(repos[3*a]-repos[3*b])**2+(repos[3*a+1]-repos[3*b+1])**2+(repos[3*a+2]-repos[3*b+2])**2;
    const quad=(a,b,c,d)=>{
      // Couper selon la diagonale la plus courte évite les triangles en aiguille.
      if(long2(a,c)<=long2(b,d)) faces.push(a,b,c,a,c,d); else faces.push(a,b,d,b,c,d);
    };
    for(let k=1;k<nz-1;k++) for(let j=1;j<ny-1;j++) for(let i=1;i<nx-1;i++){
      const c=i+pasY*j+pasZ*k, dedans=champ[c]<0;
      for(let axe=0;axe<3;axe++){
        const p=[1,pasY,pasZ][axe], u=[pasY,pasZ,1][axe], v=[pasZ,1,pasY][axe];
        if(champ[c+p]<0===dedans) continue;
        const a=sommet[c-u-v], b=sommet[c-v], e=sommet[c], d=sommet[c-u];
        if(dedans) quad(a,b,e,d); else quad(d,e,b,a);
      }
    }
    // Ongles : plaques posées sur la surface exacte du dernier segment, bords enfoncés sous la peau.
    const N=8, ongles=[], facesOngles=[];
    doigts.forEach((g,i)=>{
      const cote=croix(g.u,g.n), base=i*(N+1)*(N+1);
      for(let b=0;b<=N;b++) for(let a=0;a<=N;a++){
        const s=2*a/N-1, t=b/N, bout=abs(2*t-1);
        const q=s*52*rad*(1-.42*bout**3);
        const c=vers(g.pts[2],g.u,g.L[2]*(.4+.6*t)+.35*g.r[3]*t);
        const dir=g.n.map((v,j)=>v*cos(q)+cote[j]*sin(q));
        let bas=0, haut=2*g.r[2];
        for(let n=0;n<24;n++){
          const r=(bas+haut)/2;
          if(peau(c[0]+r*dir[0],c[1]+r*dir[1],c[2]+r*dir[2])<0) bas=r; else haut=r;
        }
        ongles.push(...vers(c,dir,bas+.5-.95*max(abs(s),bout)**4));
        const v=base+b*(N+1)+a;
        if(a<N&&b<N) facesOngles.push(v,v+1,v+N+2,v,v+N+2,v+N+1);
      }
    });
    return {repos,faces:new Uint32Array(faces),ongles,facesOngles:new Uint32Array(facesOngles)};
  };
  // Le maillage au repos ne dépend pas de la flexion : il est calculé au premier appel seulement.
  const base=mainHumaine.repos||(mainHumaine.repos=mailler());
  // Peau et ongles passent par la même articulation : les ongles ne se décollent jamais.
  const articuler=repos=>{
    const pos=new Float64Array(repos.length);
    for(let i=0;i<repos.length;i+=3) poser(repos[i],repos[i+1],repos[i+2],pos,i);
    return pos;
  };
  return {pos:articuler(base.repos),faces:base.faces.slice(),
    ongles:{pos:articuler(base.ongles),faces:base.facesOngles.slice()}};
}
