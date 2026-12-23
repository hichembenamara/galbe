'use strict';
// Rendu studio par lancer de rayons : BVH, softbox trois points, GGX, occlusion, un rebond.
// Tout est déterministe : le bruit d'un pixel ne dépend que de ses coordonnées,
// donc le découpage en bandes ne change pas l'image.
function creerBVHRendu(mesh,matiereDefaut={}){
  const {pos,faces}=mesh,nt=faces.length/3,Inf=Infinity;
  // ---- BVH : découpe SAH par casiers sur l'axe le plus étendu des centres.
  const idx=new Uint32Array(nt), cen=new Float64Array(3*nt), tb=new Float64Array(6*nt);
  for(let i=0;i<nt;i++){
    idx[i]=i;
    for(let k=0;k<3;k++){
      const a=pos[3*faces[3*i]+k], b=pos[3*faces[3*i+1]+k], c=pos[3*faces[3*i+2]+k];
      const lo=Math.min(a,b,c), hi=Math.max(a,b,c);
      tb[6*i+k]=lo; tb[6*i+3+k]=hi; cen[3*i+k]=(lo+hi)/2;
    }
  }
  const nb=new Float64Array(12*nt+6), ng=new Uint32Array(2*nt+1), nc=new Uint32Array(2*nt+1);
  const CASES=12, bc=new Uint32Array(CASES), bb=new Float64Array(6*CASES), gauche=new Float64Array(CASES);
  const box=new Float64Array(6);
  const vider=(b,k)=>{b[k]=b[k+1]=b[k+2]=Inf;b[k+3]=b[k+4]=b[k+5]=-Inf;};
  const unir=(b,k,s,j)=>{for(let a=0;a<3;a++){if(s[j+a]<b[k+a])b[k+a]=s[j+a];if(s[j+3+a]>b[k+3+a])b[k+3+a]=s[j+3+a];}};
  const aire=(b,k)=>{const x=b[k+3]-b[k],y=b[k+4]-b[k+1],z=b[k+5]-b[k+2];return x*y+y*z+z*x;};
  let nn=1; nc[0]=nt;
  const afaire=[0,0];
  while(afaire.length){
    const prof=afaire.pop(), n=afaire.pop(), deb=ng[n], cnt=nc[n];
    const c0=[Inf,Inf,Inf], c1=[-Inf,-Inf,-Inf];
    vider(nb,6*n);
    for(let i=deb;i<deb+cnt;i++){
      const t=idx[i]; unir(nb,6*n,tb,6*t);
      for(let k=0;k<3;k++){const c=cen[3*t+k]; if(c<c0[k])c0[k]=c; if(c>c1[k])c1[k]=c;}
    }
    let axe=0; for(let k=1;k<3;k++) if(c1[k]-c0[k]>c1[axe]-c0[axe]) axe=k;
    const ext=c1[axe]-c0[axe];
    // La profondeur bornée garde la pile de parcours dans ses 128 cases.
    if(cnt<=4 || !(ext>0) || prof>60) continue;
    const casier=t=>Math.min(CASES-1,(cen[3*t+axe]-c0[axe])/ext*CASES|0);
    bc.fill(0); for(let b=0;b<CASES;b++) vider(bb,6*b);
    for(let i=deb;i<deb+cnt;i++){const t=idx[i], b=casier(t); bc[b]++; unir(bb,6*b,tb,6*t);}
    vider(box,0);
    for(let b=0,m=0;b<CASES-1;b++){ if(bc[b]) unir(box,0,bb,6*b); m+=bc[b]; gauche[b]=m*aire(box,0); }
    vider(box,0);
    let coupe=0, mieux=Inf;
    for(let b=CASES-1,m=0;b>0;b--){
      if(bc[b]) unir(box,0,bb,6*b); m+=bc[b];
      const cout=gauche[b-1]+m*aire(box,0);
      if(cout<mieux){mieux=cout;coupe=b-1;}
    }
    let i=deb, j=deb+cnt-1;
    while(i<=j){ if(casier(idx[i])<=coupe) i++; else {const t=idx[i];idx[i]=idx[j];idx[j]=t;j--;} }
    const g=nn; nn+=2; ng[n]=g; nc[n]=0; ng[g]=deb; nc[g]=i-deb; ng[g+1]=i; nc[g+1]=deb+cnt-i;
    afaire.push(g,prof+1,g+1,prof+1);
  }
  // Triangles rangés dans l'ordre des feuilles : sommet, deux arêtes.
  const T=new Float64Array(9*nt);
  for(let p=0;p<nt;p++){
    const f=3*idx[p], a=3*faces[f], b=3*faces[f+1], c=3*faces[f+2];
    for(let k=0;k<3;k++){T[9*p+k]=pos[a+k];T[9*p+3+k]=pos[b+k]-pos[a+k];T[9*p+6+k]=pos[c+k]-pos[a+k];}
  }

  function entree(n,ox,oy,oz,ix,iy,iz,best){
    const k=6*n;
    let a=(nb[k]-ox)*ix, b=(nb[k+3]-ox)*ix, t0=a<b?a:b, t1=a<b?b:a;
    a=(nb[k+1]-oy)*iy; b=(nb[k+4]-oy)*iy;
    if(a<b){if(a>t0)t0=a;if(b<t1)t1=b;}else{if(b>t0)t0=b;if(a<t1)t1=a;}
    a=(nb[k+2]-oz)*iz; b=(nb[k+5]-oz)*iz;
    if(a<b){if(a>t0)t0=a;if(b<t1)t1=b;}else{if(b>t0)t0=b;if(a<t1)t1=a;}
    return t1>=t0&&t1>0&&t0<best?t0:Inf;
  }
  const st=new Int32Array(128), sd=new Float64Array(128);
  const impact={p:0,u:0,v:0};
  // Distance du premier impact, ou tmax. quelconque=true s'arrête au premier obstacle trouvé.
  function tracer(ox,oy,oz,dx,dy,dz,tmax,quelconque,tmin=0,ignorer=-1){
    const ix=1/(dx||1e-300), iy=1/(dy||1e-300), iz=1/(dz||1e-300);
    let sp=0,n=0,best=tmax;
    if(entree(0,ox,oy,oz,ix,iy,iz,best)===Inf) return tmax;
    for(;;){
      const c=nc[n];
      if(c){
        for(let p=ng[n],fin=p+c;p<fin;p++){
          const k=9*p, ax=T[k+3],ay=T[k+4],az=T[k+5], bx=T[k+6],by=T[k+7],bz=T[k+8];
          const px=dy*bz-dz*by, py=dz*bx-dx*bz, pz=dx*by-dy*bx;
          const inv=1/(ax*px+ay*py+az*pz);
          const sx=ox-T[k], sy=oy-T[k+1], sz=oz-T[k+2], u=(sx*px+sy*py+sz*pz)*inv;
          if(!(u>=0&&u<=1)) continue;
          const qx=sy*az-sz*ay, qy=sz*ax-sx*az, qz=sx*ay-sy*ax, v=(dx*qx+dy*qy+dz*qz)*inv;
          if(!(v>=0&&u+v<=1)) continue;
          const t=(bx*qx+by*qy+bz*qz)*inv;
          if(t>tmin&&t<best&&p!==ignorer&&opacites?.[p]!==0){best=t;impact.p=p;impact.u=u;impact.v=v;if(quelconque)return t;}
        }
      } else {
        // Test des deux boîtes filles écrit sur place : l'appel de fonction coûtait un tiers du rendu.
        const g=ng[n], k=6*g;
        let a=(nb[k]-ox)*ix, b=(nb[k+3]-ox)*ix, t0=a<b?a:b, t1=a<b?b:a;
        a=(nb[k+1]-oy)*iy; b=(nb[k+4]-oy)*iy;
        if(a<b){if(a>t0)t0=a;if(b<t1)t1=b;}else{if(b>t0)t0=b;if(a<t1)t1=a;}
        a=(nb[k+2]-oz)*iz; b=(nb[k+5]-oz)*iz;
        if(a<b){if(a>t0)t0=a;if(b<t1)t1=b;}else{if(b>t0)t0=b;if(a<t1)t1=a;}
        const ta=t1>=t0&&t1>0&&t0<best?t0:Inf;
        a=(nb[k+6]-ox)*ix; b=(nb[k+9]-ox)*ix; t0=a<b?a:b; t1=a<b?b:a;
        a=(nb[k+7]-oy)*iy; b=(nb[k+10]-oy)*iy;
        if(a<b){if(a>t0)t0=a;if(b<t1)t1=b;}else{if(b>t0)t0=b;if(a<t1)t1=a;}
        a=(nb[k+8]-oz)*iz; b=(nb[k+11]-oz)*iz;
        if(a<b){if(a>t0)t0=a;if(b<t1)t1=b;}else{if(b>t0)t0=b;if(a<t1)t1=a;}
        const tc=t1>=t0&&t1>0&&t0<best?t0:Inf;
        if(ta<tc){ if(tc<Inf){st[sp]=g+1;sd[sp++]=tc;} n=g; continue; }
        if(tc<Inf){ if(ta<Inf){st[sp]=g;sd[sp++]=ta;} n=g+1; continue; }
      }
      do { if(!sp) return best; n=st[--sp]; } while(sd[sp]>=best);
    }
  }

  const palette=mesh.matieres??mesh.palette??[matiereDefaut],indices=mesh.indicesMatieres??mesh.indices;
  const opacites=palette.some(m=>(m.opacite??1)!==1)?Float64Array.from(idx,f=>palette[indices?.[f]??0].opacite??1):null;
  return {T,idx,opacites,impact,tracer};
}

function rayonCentralRendu(cam,x,y){
  return cam.rayon(x+.5,y+.5);
}
function idObjetRendu(mesh,face){
  return mesh.palette[mesh.indices[face]].id;
}

function creerRendu(mesh,cam,options){
  const o=Object.assign({},creerRendu.defauts,options);
  const borne=(x,a,b)=>Math.min(b,Math.max(a,+x||0));
  const N=o.samples===96?96:o.samples>=12?12:o.samples>=4?4:1, nS=N===1?4:N===4?3:2, nA=N===1?3:N===4?2:1;
  const {ouverture,miseAuPoint}=o;
  const optique=ouverture!==undefined||miseAuPoint!==undefined;
  if(optique){
    if(!Number.isFinite(ouverture)||ouverture<.5||ouverture>128||
       !Number.isFinite(miseAuPoint)||miseAuPoint<.01||miseAuPoint>1e7)
      throw Error('Ouverture f/0.5 à f/128 et mise au point de 0.01 à 10000000 mm requises ensemble.');
    if(!cam.perspective||typeof cam.rayonOuvert!=='function'||!Number.isFinite(cam.focale)||cam.focale<=0)
      throw Error('Caméra perspective de plateau requise pour l’ouverture.');
    if(N<4)throw Error('Au moins 4 échantillons requis pour l’ouverture.');
  }
  const {norm,mid,size,uv,couleurs}=mesh;
  const {T,idx,opacites,impact,tracer}=creerBVHRendu(mesh,o);
  const Inf=Infinity, TAU=2*Math.PI, G1=.7548776662466927, G2=.5698402909980532;

  // ---- Scène, matière, lumières.
  const w=cam.w, h=cam.h, diam=Math.sqrt(size[0]*size[0]+size[1]*size[1]+size[2]*size[2]);
  const eps=1e-5*diam, z0=o.solZ??(mid[2]-size[2]/2), dAO=.4*diam, dRef=.5*diam;
  const r0=cam.rayon(0,0), r1=cam.rayon(1,0), r2=cam.rayon(0,1);
  const O=r0.origine, DX=r1.origine.map((v,k)=>v-O[k]), DY=r2.origine.map((v,k)=>v-O[k]);
  const [orthoX,orthoY,orthoZ]=r0.direction;
  const transparent=o.background==='transparent';
  const passes=o.passes;
  const captureHDR=passes?.premierHDR!=null&&passes.fondHDR!=null;
  if(captureHDR){
    const taille=3*passes.meta.largeur*passes.meta.hauteur;
    for(const plan of [passes.premierHDR,passes.fondHDR])
      if(!(plan instanceof Float32Array)||plan.length!==taille)throw Error('Plan HDR de passes invalide.');
  }
  let pixel=0;
  // Le sol s'efface quand la vue devient rasante, et disparaît vu de dessous.
  const milieu=o.plateau?.environnement;
  const solActif=!transparent&&milieu?.sol!==false;
  const visibiliteSol=dz=>solActif?borne((-dz-.03)/.2,0,1):0;
  const solOrtho=visibiliteSol(orthoZ);
  const sol=solActif&&(cam.perspective||solOrtho>0);

  const lin=c=>{c=borne(c,0,255)/255;return c<=.04045?c/12.92:Math.pow((c+.055)/1.055,2.4);};
  const grisDamier=lin(96);
  const ciel=milieu?.rgb.map(c=>lin(c)*milieu.intensite);
  const hdr=milieu?.hdr?environnementHDR(milieu,ciel):null;
  const solDiffuse=hdr?hdr(0,0,1,-1).slice():ciel;
  const sources=(o.plateau?.lumieres??[]).map(l=>{
    const axe=l.cible&&l.position.map((v,k)=>v-l.cible[k]);
    const longueur=axe&&Math.hypot(...axe);
    return {type:l.type,position:l.position,axe:axe&&axe.map(v=>v/longueur),
      interieur:Math.cos(l.interieur*Math.PI/180),exterieur:Math.cos(l.exterieur*Math.PI/180),
      ouverture:l.type==='soleil'?Math.tan((l.angle??0)*Math.PI/180):l.rayon??0,
      rgb:l.rgb.map(lin),energie:l.intensite/1000};
  });

  const expo=Math.pow(2,borne(o.exposure,-2,2)), soft=borne(o.soft,0,1);
  // Le centre occupe la première couronne. Les autres ont la même aire et des secteurs permutés.
  const pupille=optique?Array.from({length:N},(_,s)=>{
    const rayon=cam.focale/(2*ouverture)*Math.sqrt((s+.5)/N);
    const angle=TAU*((s-1)*(N===4?2:N===12?7:59)%(N-1))/(N-1);
    return [rayon*Math.cos(angle),rayon*Math.sin(angle)];
  }):null;

  const vers=(az,el)=>[Math.cos(az)*Math.cos(el),Math.sin(az)*Math.cos(el),Math.sin(el)];
  const az=+o.light||0;
  const [Kx,Ky,Kz]=vers(az,.85), [Fx,Fy,Fz]=vers(az+1.75,.3), [Bx,By,Bz]=vers(az+3.3,.6), [Px,Py,Pz]=vers(az+.9,1.2);
  const T1x=-Math.sin(az), T1y=Math.cos(az), T2x=Ky*0-Kz*T1y, T2y=Kz*T1x, T2z=Kx*T1y-Ky*T1x;
  const rK=.03+.3*soft, IK=.92, IF=.2, IB=.34;
  const amb={dark:.45,light:1.15}[o.background]||1;
  const indices=mesh.indicesMatieres??mesh.indices;
  const palette=(mesh.matieres??mesh.palette??[o]).map(m=>{
    const [albR,albG,albB]=m.rgb.map(lin), metal=borne(m.metal,0,1);
    const rough=borne(m.rough,.05,1),alpha=rough*rough,kP=1/(.06+alpha);
    return {albR,albG,albB,rough,alpha,kP,opacite:m.opacite??1,kd:1-metal,rebond:metal>.05||rough<.3,damier:m.damier===true,texture:m.texture,
      emission:m.emission??(m.carteEmission&&!m.damier?[1,1,1]:null),carteEmission:!m.damier&&m.carteEmission,
      metal,carteMetal:!m.damier&&m.carteMetal,carteRugosite:m.carteRugosite,carteNormale:m.carteNormale,
      F0r:.04+(albR-.04)*metal,F0g:.04+(albG-.04)*metal,F0b:.04+(albB-.04)*metal,
      aK:Math.min(1,alpha+.5*rK),aF:Math.min(1,alpha+.25),aB:Math.min(1,alpha+.08)};
  });
  const tangentes=uv&&palette.some(m=>m.carteNormale&&!m.damier)&&tangentesGalbe(mesh);
  const fonds={studio:[[232,234,238],[170,175,184]],dark:[[58,60,66],[13,14,17]],light:[[255,255,255],[233,235,239]]};
  const [fc,fb]=(fonds[o.background]||fonds.studio).map(c=>c.map(lin));

  const frac=x=>x-Math.floor(x);
  const texel=new Float64Array(3);
  const bruit=(x,y)=>frac(52.9829189*frac(.06711056*x+.00583715*y));
  const ton=x=>{x*=expo;return x<.6?x:1-.4*Math.exp((.6-x)/.4);};
  const srgb=c=>255*(c<=.0031308?12.92*c:1.055*Math.pow(c,1/2.4)-.055);
  function env(dx,dy,dz,kP){
    const IP=1.5*kP/16;
    const g=dz>0?.55+.45*dz:.55-.25*Math.min(1,-3*dz);
    return amb*g+IP*Math.exp((dx*Px+dy*Py+dz*Pz-1)*kP);
  }

  let fw=0;
  // D·V·(n·l)·π de GGX ; fw reçoit le poids de Fresnel de Schlick.
  function lobe(nx,ny,nz,vx,vy,vz,lx,ly,lz,nv,a){
    const nl=nx*lx+ny*ly+nz*lz;
    if(nl<=0) return 0;
    const hx=vx+lx, hy=vy+ly, hz=vz+lz, hl=1/Math.sqrt(hx*hx+hy*hy+hz*hz);
    const nh=(nx*hx+ny*hy+nz*hz)*hl, vh=(vx*hx+vy*hy+vz*hz)*hl, a2=a*a, d=nh*nh*(a2-1)+1;
    fw=Math.pow(1-vh,5);
    return a2/(d*d)*.5*nl/(nl*(nv*(1-a)+a)+nv*(nl*(1-a)+a));
  }

  const maxCouches=8;
  function transmission(px,py,pz,dx,dy,dz,distance,ignorer=-1){
    if(!opacites)return tracer(px,py,pz,dx,dy,dz,distance,true,0,ignorer)===distance?1:0;
    let reste=1,t=0;
    for(let couche=0;;couche++){
      t=tracer(px,py,pz,dx,dy,dz,distance,false,t,ignorer);
      if(t===distance)return reste;
      if(couche===maxCouches||opacites[impact.p]===1)return 0;
      reste*=1-opacites[impact.p];
    }
  }

  let lx=0,ly=0,lz=0;
  // 1 000 lx valent une unité avant exposition. Pour une source locale, E = I / distance² en mètres.
  function incident(source,px,py,pz,nx,ny,nz,u0,v0,s){
    let poids=source.energie, distance=Inf;
    if(source.type==='soleil'){
      [lx,ly,lz]=source.axe;
    }else{
      lx=source.position[0]-px; ly=source.position[1]-py; lz=source.position[2]-pz;
      distance=Math.hypot(lx,ly,lz);
      if(!distance)return 0;
      lx/=distance; ly/=distance; lz/=distance;
      poids*=1e6/(distance*distance);
      if(source.type==='spot'){
        const cos=lx*source.axe[0]+ly*source.axe[1]+lz*source.axe[2];
        if(cos<source.exterieur)return 0;
        if(cos<source.interieur){
          const t=(cos-source.exterieur)/(source.interieur-source.exterieur);
          poids*=t*t*(3-2*t);
        }
      }
    }
    if(!poids||nx*lx+ny*ly+nz*lz<=0)return 0;
    if(!source.ouverture)return poids*transmission(px,py,pz,lx,ly,lz,distance);
    // Le disque est perpendiculaire au rayon central, conservé pour la photométrie et GGX.
    const rayon=source.type==='soleil'?source.ouverture:source.ouverture/distance;
    const r=rayon*Math.sqrt(frac(u0+s*G1)), a=TAU*frac(v0+s*G2);
    const ca=r*Math.cos(a), sa=r*Math.sin(a);
    const horizontal=Math.hypot(lx,ly),tx=horizontal?-ly/horizontal:1,ty=horizontal?lx/horizontal:0;
    const dx=lx+ca*tx-sa*lz*ty,dy=ly+ca*ty+sa*lz*tx,dz=lz+sa*(lx*ty-ly*tx);
    const longueur=Math.hypot(dx,dy,dz);
    return poids*transmission(px,py,pz,dx/longueur,dy/longueur,dz/longueur,distance*longueur);
  }

  let Nx=0,Ny=0,Nz=0,Gx=0,Gy=0,Gz=0;
  // Normales lissée et géométrique du dernier impact, tournées vers l'origine du rayon.
  function normales(dx,dy,dz){
    const {p:hP,u:hU,v:hV}=impact;
    const k=9*hP, ax=T[k+3],ay=T[k+4],az=T[k+5], bx=T[k+6],by=T[k+7],bz=T[k+8];
    Gx=ay*bz-az*by; Gy=az*bx-ax*bz; Gz=ax*by-ay*bx;
    let l=1/(Math.sqrt(Gx*Gx+Gy*Gy+Gz*Gz)||1);
    if(Gx*dx+Gy*dy+Gz*dz>0) l=-l;
    Gx*=l; Gy*=l; Gz*=l;
    const c=9*idx[hP], a=1-hU-hV;
    Nx=a*norm[c]+hU*norm[c+3]+hV*norm[c+6]; Ny=a*norm[c+1]+hU*norm[c+4]+hV*norm[c+7]; Nz=a*norm[c+2]+hU*norm[c+5]+hV*norm[c+8];
    l=Math.sqrt(Nx*Nx+Ny*Ny+Nz*Nz);
    if(!(l>0)){Nx=Gx;Ny=Gy;Nz=Gz;return;}
    l=(Nx*Gx+Ny*Gy+Nz*Gz<0?-1:1)/l;
    Nx*=l; Ny*=l; Nz*=l;
  }

  // Tirage d'un triangle selon aire × luminance du facteur × opacité, puis d'un point uniforme.
  const surfaces=[],flux=new Float64Array(3);
  let energie=0;
  if(palette.some(m=>m.emission))for(let p=0;p<idx.length;p++){
    const m=palette[indices?.[idx[p]]??0];
    if(!m.emission||!m.opacite)continue;
    const [r,g,b]=m.emission,L=(.2126*r+.7152*g+.0722*b);
    const i=9*p,x=T[i+4]*T[i+8]-T[i+5]*T[i+7],y=T[i+5]*T[i+6]-T[i+3]*T[i+8],z=T[i+3]*T[i+7]-T[i+4]*T[i+6];
    const l=Math.hypot(x,y,z);
    if(!L||!l)continue;
    energie+=.5*l*L*m.opacite;
    surfaces.push({p,m,L,x:x/l,y:y/l,z:z/l,fin:energie});
  }
  function emissionPoint(m,face,u,v){
    if(m.carteEmission){
      const i=6*face;
      echantillonnerTexture(m.carteEmission,uv[i]+u*(uv[i+2]-uv[i])+v*(uv[i+4]-uv[i]),
        uv[i+1]+u*(uv[i+3]-uv[i+1])+v*(uv[i+5]-uv[i+1]),flux,true);
      for(let c=0;c<3;c++)flux[c]*=m.emission[c];
    }else flux.set(m.emission);
  }
  function echantillonSurface(px,py,pz,nx,ny,nz,u0,v0,s,face){
    const cible=energie*frac(u0+.3123+s*.8191725134);
    let bas=0,haut=surfaces.length-1;
    while(bas<haut){
      const j=(bas+haut)>>1;
      if(cible<surfaces[j].fin)haut=j;else bas=j+1;
    }
    const a=surfaces[bas],i=9*a.p;
    if(idx[a.p]===face)return 0;
    const r=Math.sqrt(frac(v0+.624+s*.6710436067)),u=r*frac(u0*13.987+v0*5.31+s*.5497004779),v=r-u;
    const x=T[i]+u*T[i+3]+v*T[i+6]-px,y=T[i+1]+u*T[i+4]+v*T[i+7]-py,z=T[i+2]+u*T[i+5]+v*T[i+8]-pz;
    const d2=x*x+y*y+z*z,cos=nx*x+ny*y+nz*z;
    if(cos<=0||d2<=4*eps*eps)return 0;
    const d=Math.sqrt(d2);
    const vis=transmission(px,py,pz,x/d,y/d,z/d,d,a.p);
    if(!vis)return 0;
    emissionPoint(a.m,idx[a.p],u,v);
    // Diffus lambertien sur le receveur. Le reflet spéculaire voit la source par le rayon de rebond.
    return vis*energie*cos*Math.abs(a.x*x+a.y*y+a.z*z)/(Math.PI*a.L*d2*d2);
  }

  let cr=0,cg=0,cb=0;
  // Radiance en (p) vue depuis (v). complet=false : version courte pour les points vus par reflet.
  function eclairer(px,py,pz,nx,ny,nz,vx,vy,vz,complet,u0,v0,s,premier=false){
    const {p:hP,u:hU,v:hV}=impact;
    const face=idx[hP], matiere=palette[indices?.[face]??0];
    const {damier,texture,carteRugosite,carteNormale,carteMetal}=matiere;
    let kd=matiere.kd;
    let {rough,alpha,kP,rebond,aK,aF,aB}=matiere;
    let {albR,albG,albB,F0r,F0g,F0b}=matiere;
    // Les rayons d'ombre et d'occlusion réutilisent les coordonnées du dernier impact.
    if(uv&&(damier||texture||carteRugosite||carteNormale||carteMetal)){
      const coin=6*face;
      const U=uv[coin]+hU*(uv[coin+2]-uv[coin])+hV*(uv[coin+4]-uv[coin]);
      const V=uv[coin+1]+hU*(uv[coin+3]-uv[coin+1])+hV*(uv[coin+5]-uv[coin+1]);
      if(damier&&((Math.floor(8*U)+Math.floor(8*V))&1)){
        albR*=grisDamier; albG*=grisDamier; albB*=grisDamier;
        const f=.04*kd*(1-grisDamier);
        F0r=F0r*grisDamier+f; F0g=F0g*grisDamier+f; F0b=F0b*grisDamier+f;
      }
      if(!damier&&carteNormale){
        normaleGalbe(carteNormale,U,V,tangentes,face*3,1-hU-hV,hU,hV,nx,ny,nz,texel);
        if(texel[0]*Gx+texel[1]*Gy+texel[2]*Gz>0){nx=texel[0];ny=texel[1];nz=texel[2]}
      }
      if(!damier&&texture){
        echantillonnerTexture(texture,U,V,texel,true);
        albR=texel[0]; albG=texel[1]; albB=texel[2];
        F0r=.04+(albR-.04)*(1-kd); F0g=.04+(albG-.04)*(1-kd); F0b=.04+(albB-.04)*(1-kd);
      }
      if(carteMetal){
        const metal=matiere.metal*echantillonnerTexture(carteMetal,U,V,null,'metal');
        kd=1-metal;
        F0r=.04+(albR-.04)*metal;F0g=.04+(albG-.04)*metal;F0b=.04+(albB-.04)*metal;
        rebond=metal>.05||rough<.3;
      }
      if(!damier&&carteRugosite){
        // Garder le minimum de la matière uniforme pour borner les lobes.
        rough=Math.max(.05,rough*echantillonnerTexture(carteRugosite,U,V));
        alpha=rough*rough; kP=1/(.06+alpha);
        aK=Math.min(1,alpha+.5*rK); aF=Math.min(1,alpha+.25); aB=Math.min(1,alpha+.08);
        rebond=rebond||rough<.3;
      }
    }
    if(couleurs&&!(damier&&uv)){
      const coin=9*face;
      const r=couleurCoin(couleurs,coin,hU,hV),g=couleurCoin(couleurs,coin+1,hU,hV),b=couleurCoin(couleurs,coin+2,hU,hV);
      albR*=r; albG*=g; albB*=b;
      // Seule la composante métallique de la réflectance dépend de l’albédo.
      F0r=F0r*r+.04*kd*(1-r); F0g=F0g*g+.04*kd*(1-g); F0b=F0b*b+.04*kd*(1-b);
    }
    if(passes&&premier){
      const k=3*pixel;
      passes.normale[k]=nx;passes.normale[k+1]=ny;passes.normale[k+2]=nz;
      passes.objet[pixel]=idObjetRendu(mesh,face);
      passes.matiere[pixel]=1+indices[face];
    }
    let nv=nx*vx+ny*vy+nz*vz; if(nv<1e-3) nv=1e-3;
    const S=complet?nS:1, gKx=Gx, gKy=Gy, gKz=Gz;
    let ao=.8;
    if(complet){
      let occ=0;
      for(let j=0;j<nA;j++){
        const i=s*nA+j, z=1-2*frac(u0+.37+i*G1), r=Math.sqrt(1-z*z), a=TAU*frac(v0+.71+i*G2);
        let dx=nx+r*Math.cos(a), dy=ny+r*Math.sin(a), dz=nz+z;
        const l=1/(Math.sqrt(dx*dx+dy*dy+dz*dz)||1);
        dx*=l; dy*=l; dz*=l;
        const t=tracer(px,py,pz,dx,dy,dz,dAO,false);
        if(t<dAO) occ+=(1-t/dAO)*(opacites?.[impact.p]??1);
        else if(sol&&dz<0){const tf=(z0-pz)/dz; if(tf<dAO) occ+=.5*(1-tf/dAO);}
      }
      ao=1-occ/nA;
    }
    let dif=ciel?0:amb*(.19+.1*nz)*ao, sA=0,sB=0;
    let directR=0,directG=0,directB=0;
    if(matiere.emission){
      emissionPoint(matiere,face,hU,hV);
      directR=flux[0];directG=flux[1];directB=flux[2];
    }
    if(energie&&kd){
      const e=kd*echantillonSurface(px,py,pz,nx,ny,nz,u0,v0,s,face);
      directR+=e*albR*flux[0];directG+=e*albG*flux[1];directB+=e*albB*flux[2];
    }
    if(sources.length){
      for(const source of sources){
        const poids=incident(source,px,py,pz,gKx,gKy,gKz,u0,v0,s);
        const nl=nx*lx+ny*ly+nz*lz;
        if(!poids||nl<=0)continue;
        const spec=lobe(nx,ny,nz,vx,vy,vz,lx,ly,lz,nv,alpha);
        directR+=poids*source.rgb[0]*(kd*albR*nl+spec*(F0r*(1-fw)+fw));
        directG+=poids*source.rgb[1]*(kd*albG*nl+spec*(F0g*(1-fw)+fw));
        directB+=poids*source.rgb[2]*(kd*albB*nl+spec*(F0b*(1-fw)+fw));
      }
    }else{
      let vis=0;
      for(let j=0;j<S;j++){
        let lx=Kx, ly=Ky, lz=Kz;
        if(complet){
          const i=s*S+j, r=rK*Math.sqrt(frac(u0+i*G1)), a=TAU*frac(v0+i*G2), ca=r*Math.cos(a), sa=r*Math.sin(a);
          lx+=ca*T1x+sa*T2x; ly+=ca*T1y+sa*T2y; lz+=sa*T2z;
        }
        if(nx*lx+ny*ly+nz*lz>0) vis+=transmission(px,py,pz,lx,ly,lz,Inf);
      }
      // Adoucit le terminateur des maillages légers (Chiang et al. 2019) : sans cela chaque facette se découpe.
      const gk=gKx*Kx+gKy*Ky+gKz*Kz, nk=nx*Kx+ny*Ky+nz*Kz, gt=gk>0&&nk>0?Math.min(1,gk/(nk*(gKx*nx+gKy*ny+gKz*nz))):0;
      vis*=gt*(1+gt-gt*gt)/S;
      const nlK=Math.max(0,nx*Kx+ny*Ky+nz*Kz), nlF=Math.max(0,nx*Fx+ny*Fy+nz*Fz), nlB=Math.max(0,nx*Bx+ny*By+nz*Bz);
      dif=dif+IK*nlK*vis+IF*nlF*ao+IB*nlB*ao*ao;
      let k=lobe(nx,ny,nz,vx,vy,vz,Kx,Ky,Kz,nv,aK)*IK*vis;
      if(k){sA+=k*(1-fw);sB+=k*fw;}
      k=lobe(nx,ny,nz,vx,vy,vz,Fx,Fy,Fz,nv,aF)*IF*ao;
      if(k){sA+=k*(1-fw);sB+=k*fw;}
      k=lobe(nx,ny,nz,vx,vy,vz,Bx,By,Bz,nv,aB)*IB*ao*ao;
      if(k){sA+=k*(1-fw);sB+=k*fw;}
    }
    // Reflet d'environnement, approximation analytique de l'intégrale BRDF (Karis).
    const q=rough*-1+1, a4=Math.min(q*q,Math.pow(2,-9.28*nv))*q+rough*-.0275+.0425;
    const ea=-1.04*a4+rough*-.572+1.04, eb=1.04*a4+rough*.022-.04;
    let rx=2*nv*nx-vx, ry=2*nv*ny-vy, rz=2*nv*nz-vz, er, eg, ebl;
    let refletObjet=false;
    // Le rebond évalue la première surface visible. AO et reflet du sol pondèrent ce premier impact.
    if(complet&&rebond){
      const z=1-2*frac(u0+.13+s*G1), r=Math.sqrt(1-z*z), a=TAU*frac(v0+.59+s*G2);
      rx+=alpha*r*Math.cos(a); ry+=alpha*r*Math.sin(a); rz+=alpha*z;
      const l=1/(Math.sqrt(rx*rx+ry*ry+rz*rz)||1);
      rx*=l; ry*=l; rz*=l;
      const t=tracer(px,py,pz,rx,ry,rz,Inf,false);
      if(t<Inf){
        normales(rx,ry,rz);
        eclairer(px+t*rx+eps*Gx,py+t*ry+eps*Gy,pz+t*rz+eps*Gz,Nx,Ny,Nz,-rx,-ry,-rz,false,u0,v0,s);
        er=cr; eg=cg; ebl=cb; refletObjet=true;
      }
    }
    if(!refletObjet){
      const attenuation=complet&&rebond?1:ao;
      if(ciel){
        const reflet=hdr?hdr(rx,ry,rz,rough):ciel;
        er=reflet[0]*attenuation; eg=reflet[1]*attenuation; ebl=reflet[2]*attenuation;
      }else er=eg=ebl=env(rx,ry,rz,kP)*attenuation;
    }
    if(ciel){
      const ambiant=hdr?hdr(nx,ny,nz,-1):ciel;
      directR+=albR*kd*ao*ambiant[0]; directG+=albG*kd*ao*ambiant[1]; directB+=albB*kd*ao*ambiant[2];
    }
    cr=albR*kd*dif+F0r*sA+sB+(F0r*ea+eb)*er+directR;
    cg=albG*kd*dif+F0g*sA+sB+(F0g*ea+eb)*eg+directG;
    cb=albB*kd*dif+F0b*sA+sB+(F0b*ea+eb)*ebl+directB;
  }

  return function(y0,y1){
    const out=passes?null:new Uint8ClampedArray(4*w*Math.max(0,y1-y0));
    const rf=.72*Math.max(w,h);
    for(let y=y0,j=0;y<y1;y++) for(let x=0;x<w;x++,j+=4){
      const u0=bruit(x,y), v0=bruit(x+47,y+17);
      let g=Math.min(1,Math.sqrt((x-w/2)*(x-w/2)+(y-.42*h)*(y-.42*h))/rf); g=g*g*(3-2*g);
      let fr=ciel?ton(ciel[0]):fc[0]+(fb[0]-fc[0])*g;
      let fg=ciel?ton(ciel[1]):fc[1]+(fb[1]-fc[1])*g;
      let fl=ciel?ton(ciel[2]):fc[2]+(fb[2]-fc[2])*g;
      let cielR=ciel?.[0]??fr,cielG=ciel?.[1]??fg,cielB=ciel?.[2]??fl;
      // Rotation de la pupille propre au pixel, indépendante du bruit des ombres.
      let cos=1,sin=0;
      if(pupille){
        const graine=Math.imul(x+1,0x9e3779b1)^Math.imul(y+1,0x85ebca77);
        const angle=TAU*((Math.imul(graine^(graine>>>16),0x7feb352d)>>>0)/4294967296);
        cos=Math.cos(angle);sin=Math.sin(angle);
      }
      let premierR=0,premierG=0,premierB=0,fondR=0,fondG=0,fondB=0;
      let R=0,G=0,B=0,pr=0,pg=0,pb=0,couverturePixel=0;
      if(passes)pixel=(o.y0+y)*passes.meta.largeur+o.x0+x;
      for(let s=0;s<N;s++){
        const sx=x+frac(.5+s*G1), sy=y+frac(.5+s*G2);
        let ox,oy,oz,Dx=orthoX,Dy=orthoY,Dz=orthoZ;
        if(cam.perspective){
          let rayon;
          if(s===0)rayon=rayonCentralRendu(cam,x,y);
          else if(pupille){
            const [u,v]=pupille[s];
            rayon=cam.rayonOuvert(sx,sy,u*cos-v*sin,u*sin+v*cos,miseAuPoint);
          }else rayon=cam.rayon(sx,sy);
          [ox,oy,oz]=rayon.origine; [Dx,Dy,Dz]=rayon.direction;
        }else{
          ox=O[0]+sx*DX[0]+sy*DY[0]; oy=O[1]+sx*DX[1]+sy*DY[1]; oz=O[2]+sx*DX[2]+sy*DY[2];
        }
        const gSol=cam.perspective?visibiliteSol(Dz):solOrtho;
        let t=0,reste=1,couverture=0;
        for(let couche=0;;couche++){
          t=tracer(ox,oy,oz,Dx,Dy,Dz,Inf,false,t);
          if(t===Inf)break;
          const opacite=couche===maxCouches?1:opacites?.[impact.p]??1;
          const poids=reste*opacite, premier=s===0&&couche===0;
          normales(Dx,Dy,Dz);
          eclairer(ox+t*Dx+eps*Gx,oy+t*Dy+eps*Gy,oz+t*Dz+eps*Gz,Nx,Ny,Nz,-Dx,-Dy,-Dz,true,u0,v0,s,premier);
          if(captureHDR){
            premierR+=poids*Math.max(0,cr); premierG+=poids*Math.max(0,cg); premierB+=poids*Math.max(0,cb);
          }
          const rouge=poids*ton(cr),vert=poids*ton(cg),bleu=poids*ton(cb);
          R+=rouge; G+=vert; B+=bleu;
          if(passes||opacites){pr+=rouge;pg+=vert;pb+=bleu;}
          if(passes&&premier)passes.profondeur[pixel]=t;
          reste*=1-opacite;
          if(!reste)break;
          couverture+=poids;
        }
        // Choisir la forme précise aux deux extrêmes, y compris pour un alpha inférieur à un ULP de 1.
        couverturePixel+=reste<.5?1-reste:couverture;
        if(!reste||transparent)continue;
        const tf=(z0-oz)/Dz;
        const cielSeul=!gSol||cam.perspective&&tf<=0;
        if(hdr&&(gSol<1||captureHDR&&cielSeul)){
          const fond=hdr(Dx,Dy,Dz,0);
          if(captureHDR){cielR=fond[0];cielG=fond[1];cielB=fond[2];}
          if(gSol<1){fr=ton(fond[0]);fg=ton(fond[1]);fl=ton(fond[2]);}
        }
        if(cielSeul){
          if(captureHDR){fondR+=reste*cielR;fondG+=reste*cielG;fondB+=reste*cielB;}
          R+=reste*fr;G+=reste*fg;B+=reste*fl;continue;
        }
        const px=ox+tf*Dx, py=oy+tf*Dy;
        // Sol : ombre douce de la clé, ombre de contact, reflet flou qui s'éteint avec la hauteur.
        const pz=z0+eps;
        // Hors du cône d'ombre et de la zone de contact, aucun rayon n'est lancé.
        const ex=mid[0]-px, ey=mid[1]-py, ez=mid[2]-z0, ek=ex*Kx+ey*Ky+ez*Kz, rr=diam/2+rK*(ek+diam/2);
        const qx=Math.max(0,Math.abs(ex)-size[0]/2), qy=Math.max(0,Math.abs(ey)-size[1]/2);
        let vis=0, occ=0;
        if(!sources.length){
          if(ek<-diam/2||ex*ex+ey*ey+ez*ez-ek*ek>rr*rr) vis=nS;
          else for(let i=s*nS,fin=i+nS;i<fin;i++){
            const r=rK*Math.sqrt(frac(u0+i*G1)), a=TAU*frac(v0+i*G2), ca=r*Math.cos(a), sa=r*Math.sin(a);
            vis+=transmission(px,py,pz,Kx+ca*T1x+sa*T2x,Ky+ca*T1y+sa*T2y,Kz+sa*T2z,Inf);
          }
        }
        if(qx*qx+qy*qy<dAO*dAO) for(let i=s*nA,fin=i+nA;i<fin;i++){
          const z=1-2*frac(u0+.37+i*G1), r=Math.sqrt(1-z*z), a=TAU*frac(v0+.71+i*G2);
          let dx=r*Math.cos(a), dy=r*Math.sin(a), dz=1+z;
          const l=1/(Math.sqrt(dx*dx+dy*dy+dz*dz)||1);
          const d=tracer(px,py,pz,dx*l,dy*l,dz*l,dAO,false);
          if(d<dAO) occ+=(1-d/dAO)*(opacites?.[impact.p]??1);
        }
        const f=1-gSol*(1-Math.max(.1,.36*(1-occ/nA)+.64*vis/nS));
        let mr=fr*f, mg=fg*f, mb=fl*f;
        let solR,solG,solB;
        if(captureHDR){solR=cielR*f;solG=cielG*f;solB=cielB*f;}
        if(sources.length||ciel||energie){
          // Le sol du plateau est un diffuseur neutre, même sous un ciel noir.
          let r=solDiffuse?.[0]??.36*amb, g=solDiffuse?.[1]??.36*amb, b=solDiffuse?.[2]??.36*amb;
          r*=1-occ/nA; g*=1-occ/nA; b*=1-occ/nA;
          if(energie){
            const poids=echantillonSurface(px,py,pz,0,0,1,u0,v0,s,-1);
            r+=poids*flux[0];g+=poids*flux[1];b+=poids*flux[2];
          }
          if(sources.length){
            for(const source of sources){
              const e=incident(source,px,py,pz,0,0,1,u0,v0,s)*lz;
              r+=e*source.rgb[0]; g+=e*source.rgb[1]; b+=e*source.rgb[2];
            }
          }else{
            const e=IK*Kz*vis/nS+IF*Fz+IB*Bz;
            r+=e; g+=e; b+=e;
          }
          if(captureHDR){
            solR=(1-gSol)*cielR+gSol*.6*r;
            solG=(1-gSol)*cielG+gSol*.6*g;
            solB=(1-gSol)*cielB+gSol*.6*b;
          }
          mr=fr+(ton(.6*r)-fr)*gSol;
          mg=fg+(ton(.6*g)-fg)*gSol;
          mb=fl+(ton(.6*b)-fl)*gSol;
        }
        const d=tracer(px,py,pz,Dx,Dy,-Dz,dRef,false);
        if(d<dRef){
          const opacite=opacites?.[impact.p]??1;
          normales(Dx,Dy,-Dz);
          eclairer(px+d*Dx+eps*Gx,py+d*Dy+eps*Gy,pz-d*Dz+eps*Gz,Nx,Ny,Nz,-Dx,-Dy,Dz,false,u0,v0,s);
          const k=.14*gSol*(1-d/dRef)*(1-d/dRef)*opacite;
          if(captureHDR){
            solR+=(Math.max(0,cr)-solR)*k; solG+=(Math.max(0,cg)-solG)*k; solB+=(Math.max(0,cb)-solB)*k;
          }
          mr+=(ton(cr)-mr)*k; mg+=(ton(cg)-mg)*k; mb+=(ton(cb)-mb)*k;
        }
        if(captureHDR){fondR+=reste*solR;fondG+=reste*solG;fondB+=reste*solB;}
        R+=reste*mr; G+=reste*mg; B+=reste*mb;
      }
      if(passes||opacites){
        // À couverture pleine en Float64, le fond vaut zéro même après des couches quasi opaques.
        const br=couverturePixel===N?0:R-pr,bg=couverturePixel===N?0:G-pg,bb=couverturePixel===N?0:B-pb;
        if(passes){
          const k=3*pixel;
          if(captureHDR){
            passes.premierHDR[k]=couverturePixel===0?0:premierR;
            passes.premierHDR[k+1]=couverturePixel===0?0:premierG;
            passes.premierHDR[k+2]=couverturePixel===0?0:premierB;
            passes.fondHDR[k]=couverturePixel===N?0:fondR;
            passes.fondHDR[k+1]=couverturePixel===N?0:fondG;
            passes.fondHDR[k+2]=couverturePixel===N?0:fondB;
          }
          passes.couverture[pixel]=couverturePixel;
          passes.premier[k]=pr;passes.premier[k+1]=pg;passes.premier[k+2]=pb;
          passes.fond[k]=br;passes.fond[k+1]=bg;passes.fond[k+2]=bb;
          continue;
        }
        R=pr+br; G=pg+bg; B=pb+bb;
      }
      const A=transparent?couverturePixel:N;
      if(!A) continue;
      // Tramage d'un demi-niveau contre les bandes du dégradé.
      const tr=bruit(x+11,y+83)-.5;
      out[j]=srgb(R/A)+tr; out[j+1]=srgb(G/A)+tr; out[j+2]=srgb(B/A)+tr; out[j+3]=255*A/N;
    }
    return out;
  };
}
// Réglés pour la pièce Nœud orange vue à az=.68, el=.53, zoom=.53.
creerRendu.defauts={rgb:[249,106,42],metal:0,rough:.38,exposure:0,light:-1.6,soft:.5,samples:4,background:'studio'};
