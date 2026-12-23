// Sculpture sur le maillage partagé, en mm, dans le repère du maillage non transformé.

// Face visible la plus proche le long du rayon, ou null.
// `toutes` est interne : faces vues de dos comprises, pour sonder l'épaisseur.
function piquer(mesh, rayon, toutes=false) {
  const {pos,faces}=mesh, [ox,oy,oz]=rayon.origine, [dx,dy,dz]=rayon.direction;
  let face=-1, proche=Infinity, normal;
  for(let i=0;i<faces.length;i+=3){
    const a=3*faces[i], b=3*faces[i+1], c=3*faces[i+2];
    const ux=pos[b]-pos[a], uy=pos[b+1]-pos[a+1], uz=pos[b+2]-pos[a+2];
    const vx=pos[c]-pos[a], vy=pos[c+1]-pos[a+1], vz=pos[c+2]-pos[a+2];
    const nx=uy*vz-uz*vy, ny=uz*vx-ux*vz, nz=ux*vy-uy*vx;
    const det=-(dx*nx+dy*ny+dz*nz);
    if(toutes ? det===0 : !(det>0)) continue;
    const sx=ox-pos[a], sy=oy-pos[a+1], sz=oz-pos[a+2];
    const t=(sx*nx+sy*ny+sz*nz)/det;
    if(!(t>0 && t<proche)) continue;
    const hx=sx+t*dx, hy=sy+t*dy, hz=sz+t*dz, nn=nx*nx+ny*ny+nz*nz;
    const beta=(hy*vz-hz*vy)*nx+(hz*vx-hx*vz)*ny+(hx*vy-hy*vx)*nz;
    const gamma=(uy*hz-uz*hy)*nx+(uz*hx-ux*hz)*ny+(ux*hy-uy*hx)*nz;
    // La tolérance évite qu'un rayon passe entre deux faces par leur arête commune.
    const tol=1e-9*nn;
    if(beta<-tol || gamma<-tol || beta+gamma>nn+tol) continue;
    const len=Math.sqrt(nn);
    face=i/3; proche=t; normal=[nx/len,ny/len,nz/len];
  }
  return face<0 ? null : {face, point:[ox+proche*dx,oy+proche*dy,oz+proche*dz], normal};
}

// Une touche de brosse. Rend les nouvelles positions, ou null si rien ne bouge.
function sculpter(mesh, impact, rayonMM, force, mode, miroir, masque) {
  if(!['relief','creux','lisser','pincer','aplatir','gonfler','pli'].includes(mode)) throw Error('Mode de sculpture inconnu.');
  if(masque!==undefined){
    const type=Object.prototype.toString.call(masque);
    if(!ArrayBuffer.isView(masque) || !['[object Uint8Array]','[object Float64Array]'].includes(type)
      || masque.length!==mesh.pos.length/3) throw Error('Masque invalide : un poids Uint8Array ou Float64Array par sommet est requis.');
    for(let v=0;v<masque.length;v++)
      if(!(masque[v]>=0 && masque[v]<=1)) throw Error('Masque invalide : chaque poids doit être compris entre 0 et 1.');
  }
  force=Math.min(1,force);
  if(!impact || !(rayonMM>0) || !(force>0)) return null;
  const {pos,faces}=mesh, V=pos.length/3, r2=rayonMM*rayonMM;
  // mur : la paroi d'en face, dans le sens de la poussée.
  const sens=mode==='relief' || mode==='gonfler' ? 1 : mode==='creux' || mode==='pli' ? -1 : 0;
  let mur=null;
  if(sens){
    const direction=impact.normal.map(x=>sens*x);
    mur=piquer(mesh,{origine:impact.point.map((p,k)=>p+1e-4*rayonMM*direction[k]),direction},true);
  }
  // out cumule les déplacements pondérés, poids leur pondération : là où la touche
  // et son miroir se recouvrent, la moyenne reste symétrique sans doubler l'effet.
  const out=new Float64Array(pos.length), poids=new Float64Array(V), local=new Int32Array(V);
  for(const cote of miroir?[1,-1]:[1]){
    const P=impact.point.slice(), N0=impact.normal.slice();
    if(cote<0){ P[0]=2*mesh.mid[0]-P[0]; N0[0]=-N0[0]; }
    const ids=[];
    local.fill(-1);
    for(let v=0;v<V;v++){
      const x=pos[3*v]-P[0], y=pos[3*v+1]-P[1], z=pos[3*v+2]-P[2];
      if(x*x+y*y+z*z<r2){ local[v]=ids.length; ids.push(v); }
    }
    const n=ids.length, nrm=new Float64Array(3*n), vois=new Float64Array(4*n), proches=[];
    for(let i=0;i<faces.length;i+=3){
      if(local[faces[i]]<0 && local[faces[i+1]]<0 && local[faces[i+2]]<0) continue;
      proches.push(i);
      const a=3*faces[i], b=3*faces[i+1], c=3*faces[i+2];
      const ux=pos[b]-pos[a], uy=pos[b+1]-pos[a+1], uz=pos[b+2]-pos[a+2];
      const vx=pos[c]-pos[a], vy=pos[c+1]-pos[a+1], vz=pos[c+2]-pos[a+2];
      const nx=uy*vz-uz*vy, ny=uz*vx-ux*vz, nz=ux*vy-uy*vx;
      for(let k=0;k<3;k++){
        const l=local[faces[i+k]];
        if(l<0) continue;
        nrm[3*l]+=nx; nrm[3*l+1]+=ny; nrm[3*l+2]+=nz;
        for(const o of [3*faces[i+(k+1)%3], 3*faces[i+(k+2)%3]]){
          vois[4*l]+=pos[o]; vois[4*l+1]+=pos[o+1]; vois[4*l+2]+=pos[o+2]; vois[4*l+3]++;
        }
      }
    }
    const ecart=l=>(pos[3*ids[l]]-P[0])**2+(pos[3*ids[l]+1]-P[1])**2+(pos[3*ids[l]+2]-P[2])**2;
    // regard > 0 : le sommet fait face à la brosse. La paroi arrière et les chants sont écartés.
    const regard=new Float64Array(n), parent=new Int32Array(n);
    let graine=-1, dmin=Infinity;
    for(let l=0;l<n;l++){
      parent[l]=l;
      const len=Math.hypot(nrm[3*l],nrm[3*l+1],nrm[3*l+2]);
      if(!(len>0)) continue;
      for(let k=0;k<3;k++) nrm[3*l+k]/=len;
      regard[l]=nrm[3*l]*N0[0]+nrm[3*l+1]*N0[1]+nrm[3*l+2]*N0[2];
      if(regard[l]>0 && ecart(l)<dmin){ dmin=ecart(l); graine=l; }
    }
    if(graine<0) continue;
    // Seule la nappe reliée au point touché à l'intérieur de la brosse est sculptée.
    const racine=l=>{ while(parent[l]!==l) l=parent[l]=parent[parent[l]]; return l; };
    for(const i of proches){
      let prec=-1;
      for(let k=0;k<3;k++){
        const l=local[faces[i+k]];
        if(l<0 || !(regard[l]>0)) continue;
        if(prec>=0) parent[racine(l)]=racine(prec);
        prec=l;
      }
    }
    const nappe=racine(graine), w=new Float64Array(n);
    let N=[0,0,0], C=[0,0,0], somme=0;
    for(let l=0;l<n;l++){
      if(!(regard[l]>0) || racine(l)!==nappe) continue;
      w[l]=(1-ecart(l)/r2)**2*Math.min(1,regard[l]/.3);
      somme+=w[l];
      for(let k=0;k<3;k++){ N[k]+=w[l]*nrm[3*l+k]; C[k]+=w[l]*pos[3*ids[l]+k]; }
    }
    const len=Math.hypot(...N);
    N=len>1e-9*somme ? N.map(x=>x/len) : N0;
    C=C.map(x=>x/somme);
    // Aucun sommet ne franchit plus de 40 % de ce qui le sépare de la paroi d'en face,
    // prise pour son plan sous la brosse : la matière s'amincit sans jamais percer.
    let portee=.2*force*rayonMM;
    if(mur){
      const O=mur.point.slice(), m=mur.normal.slice();
      if(cote<0){ O[0]=2*mesh.mid[0]-O[0]; m[0]=-m[0]; }
      const marge=p=>(p[0]-O[0])*m[0]+(p[1]-O[1])*m[1]+(p[2]-O[2])*m[2];
      // pli ramène les sommets sous l'impact : sans ce film de matière, la sonde du mur partirait de derrière la paroi.
      const face=Math.sign(marge(P)), film=mode==='pli' ? 1e-3*rayonMM : 0;
      for(let l=0;l<n;l++) if(w[l])
        portee=Math.min(portee,.4*Math.max(0,face*marge(pos.subarray(3*ids[l]))-film)/w[l]);
    }
    for(let l=0;l<n;l++){
      if(!w[l]) continue;
      const v=3*ids[l], p=[pos[v],pos[v+1],pos[v+2]];
      let d;
      if(mode==='lisser') d=p.map((x,k)=>.7*force*(vois[4*l+k]/vois[4*l+3]-x));
      else if(mode==='gonfler') d=[0,1,2].map(k=>portee*nrm[3*l+k]); // chaque sommet suit sa propre normale
      else if(mode==='pincer' || mode==='pli'){
        // Glissement dans le plan tangent seulement : pincer ne creuse pas.
        const q=P.map((x,k)=>x-p[k]), h=q[0]*N[0]+q[1]*N[1]+q[2]*N[2], t=q.map((x,k)=>x-h*N[k]);
        // pli : la peau se resserre vers le point touché et un sillon en V, étroit, s'y creuse.
        // Le resserrement suit portee : il s'efface comme le sillon à l'approche de la paroi d'en face.
        const sillon=portee*Math.max(0,1-Math.hypot(...t)/(.3*rayonMM));
        d=mode==='pincer' ? t.map(x=>.5*force*x) : t.map((x,k)=>2.5*portee/rayonMM*x-sillon*N[k]);
      } else {
        const h=mode==='aplatir' ? -force*((p[0]-C[0])*N[0]+(p[1]-C[1])*N[1]+(p[2]-C[2])*N[2]) : sens*portee;
        d=N.map(x=>h*x);
      }
      for(let k=0;k<3;k++) out[v+k]+=w[l]*w[l]*d[k];
      poids[ids[l]]+=w[l];
    }
  }
  let max=0;
  for(let v=0;v<V;v++) if(poids[v]>0) for(let k=0;k<3;k++){
    out[3*v+k]/=poids[v];
    if(masque) out[3*v+k]*=1-masque[v];
    max=Math.max(max,Math.abs(out[3*v+k]));
  }
  if(!(max>1e-9*rayonMM)) return null;
  const croix=(a,b,c,pas)=>{
    const x=(v,k)=>pos[3*v+k]+pas*out[3*v+k];
    const u=[0,1,2].map(k=>x(b,k)-x(a,k)), v=[0,1,2].map(k=>x(c,k)-x(a,k));
    return [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]];
  };
  // Aucune face touchée ne doit se retourner ni s'écraser : sinon la touche est adoucie.
  const sain=pas=>{
    for(let i=0;i<faces.length;i+=3){
      const a=faces[i], b=faces[i+1], c=faces[i+2];
      if(!(poids[a] || poids[b] || poids[c])) continue;
      const avant=croix(a,b,c,0), apres=croix(a,b,c,pas);
      const garde=avant[0]*apres[0]+avant[1]*apres[1]+avant[2]*apres[2];
      if(!(garde>.01*(avant[0]**2+avant[1]**2+avant[2]**2))) return false;
    }
    return true;
  };
  let pas=1;
  while(!sain(pas)) if((pas/=2)<.1) return null;
  let change=false;
  for(let k=0;k<out.length;k++){
    out[k]=masque && masque[Math.floor(k/3)]===1 ? pos[k] : pos[k]+pas*out[k];
    if(out[k]!==pos[k]) change=true;
  }
  return change || !masque ? out : null;
}

// Chaque triangle en quatre, milieux d'arête partagés. La forme ne change pas.
function subdiviser(mesh) {
  const {pos,faces}=mesh, V=pos.length/3;
  if(faces.length/3*4>200000) throw Error('Subdivision refusée : le maillage dépasserait 200 000 triangles.');
  const milieux=new Map(), ajout=[], sortie=new Uint32Array(4*faces.length);
  const milieu=(a,b)=>{
    const cle=a<b ? a*V+b : b*V+a;
    let m=milieux.get(cle);
    if(m===undefined){
      m=V+ajout.length/3;
      milieux.set(cle,m);
      for(let k=0;k<3;k++) ajout.push((pos[3*a+k]+pos[3*b+k])/2);
    }
    return m;
  };
  for(let i=0;i<faces.length;i+=3){
    const a=faces[i], b=faces[i+1], c=faces[i+2], ab=milieu(a,b), bc=milieu(b,c), ca=milieu(c,a);
    sortie.set([a,ab,ca, ab,b,bc, ca,bc,c, ab,bc,ca],4*i);
  }
  const points=new Float64Array(pos.length+ajout.length);
  points.set(pos);
  points.set(ajout,pos.length);
  return {pos:points, faces:sortie};
}
