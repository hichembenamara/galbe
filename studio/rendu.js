// Filtrage bilinéaire avec répétition au bord comme dans le GLB.
const albedoTexture=Float64Array.from({length:256},(_,i)=>{
  const c=i/255;
  return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;
});
const teinteTexture=Uint8ClampedArray.from({length:4097},(_,i)=>{
  const c=i/4096;
  return 255*(c<=.0031308?12.92*c:1.055*c**(1/2.4)-.055);
});
function echantillonnerTexture(texture,u,v,out,lineaire=false) {
  const {largeur:w,hauteur:h,pixels}=texture;
  const x=(u-Math.floor(u))*w-.5, y=(1-(v-Math.floor(v)))*h-.5;
  const x0=Math.floor(x), y0=Math.floor(y), fx=x-x0, fy=y-y0;
  const gauche=x0<0?w-1:x0,droite=x0+1===w?0:x0+1;
  const haut=(y0<0?h-1:y0)*w,bas=(y0+1===h?0:y0+1)*w;
  const a=3*(haut+gauche),b=3*(haut+droite),c=3*(bas+gauche),d=3*(bas+droite);
  // Les cartes scalaires lisent les données brutes, vert pour la rugosité et bleu pour le métal.
  if(!out){
    const channel=lineaire==='metal'?2:1;
    const g0=pixels[a+channel]+(pixels[b+channel]-pixels[a+channel])*fx;
    const g1=pixels[c+channel]+(pixels[d+channel]-pixels[c+channel])*fx;
    return (g0+(g1-g0)*fy)/255;
  }
  if(lineaire==='brut'){
    for(let k=0;k<3;k++){
      const p=pixels[a+k]+(pixels[b+k]-pixels[a+k])*fx,q=pixels[c+k]+(pixels[d+k]-pixels[c+k])*fx;
      out[k]=p+(q-p)*fy;
    }
    return out;
  }
  for(let k=0;k<3;k++){
    const valeur=(albedoTexture[pixels[a+k]]*(1-fx)+albedoTexture[pixels[b+k]]*fx)*(1-fy)+
      (albedoTexture[pixels[c+k]]*(1-fx)+albedoTexture[pixels[d+k]]*fx)*fy;
    out[k]=lineaire?valeur:teinteTexture[Math.round(4096*valeur)];
  }
  return out;
}

function couleurCoin(couleurs,i,b,c){
  const a=couleurs[i];
  return Math.max(0,Math.min(1,a+b*(couleurs[i+3]-a)+c*(couleurs[i+6]-a)));
}

function bornes(pos, surface=false) {
  const min = [Infinity,Infinity,Infinity], max = [-Infinity,-Infinity,-Infinity];
  for (let i=0;i<pos.length;i++) {
    const k=i%3;
    if (pos[i]<min[k]) min[k]=pos[i];
    if (pos[i]>max[k]) max[k]=pos[i];
  }
  if (max.filter((p,i)=>p>min[i]).length<(surface?2:3)) throw Error('Volume vide.');
  const mid = min.map((v,k)=>(v+max[k])/2);
  const size = min.map((v,k)=>max[k]-v);
  return {mid,size};
}

// Bornes et normales lissées d’un maillage.
function preparer(pos, faces, surface=false) {
  if (!faces.length) throw Error('Volume vide.');
  const {mid,size}=bornes(pos,surface);
  // Pondération par angle au sommet. Les grands triangles des plages planes
  // ne doivent pas imposer leur normale aux petits triangles des congés.
  const norm=new Float32Array(faces.length*3), normal=new Float32Array(faces.length);
  const first=new Int32Array(pos.length/3).fill(-1), next=new Int32Array(faces.length);
  const angle=new Float32Array(faces.length);
  for(let i=0;i<faces.length;i+=3){
    for(let k=0;k<3;k++){
      const a=3*faces[i+k], b=3*faces[i+(k+1)%3], c=3*faces[i+(k+2)%3];
      const x=pos[b]-pos[a], y=pos[b+1]-pos[a+1], z=pos[b+2]-pos[a+2];
      const u=pos[c]-pos[a], v=pos[c+1]-pos[a+1], w=pos[c+2]-pos[a+2];
      const nx=y*w-z*v, ny=z*u-x*w, nz=x*v-y*u;
      const len=Math.hypot(nx,ny,nz);
      if(!(len>0)) throw Error('Triangle dégénéré.');
      if(!k){normal[i]=nx/len;normal[i+1]=ny/len;normal[i+2]=nz/len;}
      angle[i+k]=Math.atan2(len,x*u+y*v+z*w);
      next[i+k]=first[faces[i+k]]; first[faces[i+k]]=i+k;
    }
  }
  for(let i=0;i<faces.length;i++){
    const a=i-i%3;
    // Borner le travail par coin même sur un OBJ où tous les triangles partagent un sommet.
    let budget=64;
    for(let j=first[faces[i]];j!==-1 && budget-- > 0;j=next[j]){
      const b=j-j%3;
      if(normal[a]*normal[b]+normal[a+1]*normal[b+1]+normal[a+2]*normal[b+2]<.72) continue;
      for(let k=0;k<3;k++) norm[3*i+k]+=angle[j]*normal[b+k];
    }
    const len=Math.hypot(norm[3*i],norm[3*i+1],norm[3*i+2]);
    for(let k=0;k<3;k++) norm[3*i+k]=len?norm[3*i+k]/len:normal[a+k];
  }
  return {pos, faces, norm, mid, size};
}

// Projection orthographique et tampon de profondeur, sans WebGL.
// La géométrie est déjà dans le repère monde, comme pour le lancer de rayons.
function rendre(mesh, cam, rgb, wire=false, fast=false, edition=false, outil=null) {
  const {pos,faces,norm,uv,couleurs}=mesh;
  const {w:width,h:height,droite,haut,avant}=cam;
  const out=new Uint8ClampedArray(width*height*4);
  const depth=new Float32Array(width*height).fill(-Infinity);
  // Le même test de profondeur gouverne la couleur et l'élément sous le pointeur.
  const cibles=outil&&(outil.cibles=new Uint32Array(width*height));
  const rayon=outil?Math.max(.75,outil.dpi):1;
  const points=new Float32Array(pos.length), normals=new Float32Array(norm.length);
  const texel=new Float64Array(3),rayonnement=new Float64Array(3);
  const tangentes=uv&&mesh.palette?.some(m=>m.carteNormale&&!m.damier)&&tangentesGalbe(mesh);
  if(tangentes)for(let i=0;i<tangentes.length;i+=4){
    const x=tangentes[i],y=tangentes[i+1],z=tangentes[i+2];
    tangentes[i]=droite[0]*x+droite[1]*y;
    tangentes[i+1]=haut[0]*x+haut[1]*y+haut[2]*z;
    tangentes[i+2]=avant[0]*x+avant[1]*y+avant[2]*z;
  }
  const orange=[255,124,39], contour=[255,185,88], rose=[255,105,148];
  const filElement=[39,44,52],bordPoint=[20,24,29,255],pointActif=[255,150,56,255],pointLibre=[229,240,249,255];
  for (let i=0;i<pos.length;i+=3) {
    const p=cam.projeter([pos[i],pos[i+1],pos[i+2]]);
    points[i]=p[0];points[i+1]=p[1];points[i+2]=p[2];
  }
  for(let i=0;i<norm.length;i+=3){
    const x=norm[i],y=norm[i+1],z=norm[i+2];
    normals[i]=droite[0]*x+droite[1]*y;
    normals[i+1]=haut[0]*x+haut[1]*y+haut[2]*z;
    normals[i+2]=avant[0]*x+avant[1]*y+avant[2]*z;
  }
  for (let i=0;i<faces.length;i+=3) {
    const a=faces[i]*3, b=faces[i+1]*3, c=faces[i+2]*3;
    const x=points[a], y=points[a+1], z=points[a+2];
    const u=points[b]-x, v=points[b+1]-y, s=points[c]-x, t=points[c+1]-y;
    const det=u*t-v*s;
    if (det>=-1e-8) continue;
    const ia=i*3, ib=ia+3, ic=ia+6;
    const matiere=mesh.matieres?.[mesh.indicesMatieres[i/3]]??mesh.palette?.[mesh.indices[i/3]];
    const couleur=matiere?.rgb??rgb;
    const damier=uv&&matiere?.damier===true, coin=2*i;
    const marque=mesh.marques?.[i/3];
    const texture=uv&&!damier&&matiere?.texture;
    const teinter=couleurs&&!damier&&marque!==2;
    const normale=tangentes&&!damier&&matiere?.carteNormale;
    const carteRugosite=uv&&!damier&&matiere?.carteRugosite;
    const metal=uv&&!damier&&matiere?.carteMetal,emissive=uv&&!damier&&matiere?.carteEmission;
    const rough=matiere?.rough??.36;
    // À la rugosité de scène par défaut, garder la largeur historique des lobes.
    const lobe=(.36/rough)**2;
    const local=outil&&marque?i-outil.debut:-1;
    const coutures=edition&&marque&&mesh.coutures;
    const surface=marque===2?(damier?orange.map((v,k)=>.3*v+.7*couleur[k]):orange):couleur;
    const left=Math.max(0,Math.ceil(Math.min(x,points[b],points[c])));
    const right=Math.min(width-1,Math.floor(Math.max(x,points[b],points[c])));
    const top=Math.max(0,Math.ceil(Math.min(y,points[b+1],points[c+1])));
    const bottom=Math.min(height-1,Math.floor(Math.max(y,points[b+1],points[c+1])));
    const w0=1/Math.hypot(s-u,t-v), w1=1/Math.hypot(s,t), w2=1/Math.hypot(u,v);
    for(let py=top;py<=bottom;py++) for(let px=left;px<=right;px++) {
      const B=((px-x)*t-(py-y)*s)/det, C=((py-y)*u-(px-x)*v)/det, A=1-B-C;
      if (A < -1e-6 || B < -1e-6 || C < -1e-6) continue;
      const j=py*width+px, distance=A*z+B*points[b+2]+C*points[c+2];
      if(distance<=depth[j]) continue;
      depth[j]=distance;
      if(cibles)cibles[j]=0;
      let nx=A*normals[ia]+B*normals[ib]+C*normals[ic];
      let ny=A*normals[ia+1]+B*normals[ib+1]+C*normals[ic+1];
      let nz=A*normals[ia+2]+B*normals[ib+2]+C*normals[ic+2];
      const inv=1/(Math.sqrt(nx*nx+ny*ny+nz*nz)||1);
      nx*=inv; ny*=inv; nz*=inv;
      if(normale){
        const U=uv[coin]+B*(uv[coin+2]-uv[coin])+C*(uv[coin+4]-uv[coin]);
        const V=uv[coin+1]+B*(uv[coin+3]-uv[coin+1])+C*(uv[coin+5]-uv[coin+1]);
        normaleGalbe(normale,U,V,tangentes,i,A,B,C,nx,ny,nz,texel);
        nx=texel[0];ny=texel[1];nz=texel[2];
      }
      const key=Math.max(0,-0.52*nx+0.74*ny+0.426*nz);
      const rim=Math.max(0,0.82*nx+0.5*ny-0.27*nz);
      const spec=Math.max(0,-0.307*nx+0.438*ny+0.845*nz);
      const fresnel=Math.pow(1-Math.max(nz,0),3);
      const light=0.44+0.60*key+0.11*ny+0.43*rim+0.12*nz;
      const line=wire && -det*Math.min(A*w0,B*w1,C*w2)<0.48;
      const bord=marque===1&&-det*Math.min(A*w0,B*w1,C*w2)<.6;
      const couture=coutures&&(coutures[i]&&-det*C*w2<1.6||coutures[i+1]&&-det*A*w0<1.6||coutures[i+2]&&-det*B*w1<1.6);
      let motif=1, concentration=lobe, metallique=0;
      if(damier||texture||carteRugosite||metal||emissive){
        const U=uv[coin]+B*(uv[coin+2]-uv[coin])+C*(uv[coin+4]-uv[coin]);
        const V=uv[coin+1]+B*(uv[coin+3]-uv[coin+1])+C*(uv[coin+5]-uv[coin+1]);
        if(texture)echantillonnerTexture(texture,U,V,texel,teinter);
        if(damier&&((Math.floor(8*U)+Math.floor(8*V))&1)) motif=96/255;
        if(metal)metallique=matiere.metal*echantillonnerTexture(metal,U,V,null,'metal');
        if(emissive)echantillonnerTexture(emissive,U,V,rayonnement,true);
        if(carteRugosite)concentration=(.36/Math.max(.05,rough*echantillonnerTexture(carteRugosite,U,V)))**2;
      }
      const gloss=96*spec**(32*concentration)+75*rim**(9*concentration)+34*fresnel;
      let trait=couture?rose:bord?contour:null;
      if(local>=0){
        const d0=A*w0,d1=B*w1,d2=C*w2,d=Math.min(d0,d1,d2);
        const arete=outil.topo.coins[local+(d===d0?1:d===d1?2:0)];
        const prise=!outil.sommets&&outil.choisis[arete];
        const proche=-det*d<(prise?2.45:1)*rayon;
        trait=prise&&proche?contour:couture?rose:proche?filElement:null;
        if(outil.sommets){
          const coin=A>B?(A>C?a:c):(B>C?b:c);
          if((px-points[coin])**2+(py-points[coin+1])**2<=2.25*rayon*rayon)
            cibles[j]=1+(coin-outil.offset)/3;
        }else if(proche)cibles[j]=arete+1;
      }
      for(let k=0;k<3;k++){
        let base=texture?(marque===2?.3*orange[k]+.7*texel[k]:texel[k]):surface[k]*motif;
        if(teinter&&!trait&&!line){
          const facteur=couleurCoin(couleurs,ia+k,B,C);
          if(texture||facteur!==1){
            const albedo=texture?texel[k]:albedoTexture[couleur[k]];
            base=teinteTexture[Math.round(4096*albedo*facteur)];
          }
        }
        let valeur=base*light+gloss;
        if(metal)valeur=base*light*(1-.45*metallique)+gloss*(1+metallique);
        if(emissive||matiere?.emission){
          const e=(matiere.emission?.[k]??1)*(emissive?rayonnement[k]:1);
          valeur+=255*e/(1+e);
        }
        out[4*j+k]=trait?trait[k]:line?couleur[k]*motif*.22:valeur;
      }
      out[4*j+3]=255;
    }
  }
  // Les parois proches atténuent la lumière au creux des perçages.
  const offsets=[];
  for(let i=0;i<24;i++) {
    const r=(0.006+0.0038*i)*Math.min(width,height);
    offsets.push([Math.round(r*Math.cos(i*2.4))+width*Math.round(r*Math.sin(i*2.4)),r]);
  }
  if(!fast) for(let j=0;j<depth.length;j++) if(depth[j]!==-Infinity) {
    let occ=0;
    for(let i=0;i<offsets.length;i++) {
      const sample=offsets[i], dz=(depth[j+sample[0]]-depth[j])/sample[1];
      if(dz>0.38) occ+=Math.min(1,dz-0.38)*Math.max(0,1-dz/20);
    }
    const f=Math.max(0.35,1-occ*0.044);
    out[j*4]*=f; out[j*4+1]*=f; out[j*4+2]*=f;
  }
  if(outil?.sommets){
    // Étendre les poignées seulement à partir des fragments visibles après le rendu de toute la scène.
    const vus=new Set();
    for(let i=0;i<cibles.length;i++)if(cibles[i])vus.add(cibles[i]-1);
    for(const actif of [false,true])for(const id of vus){
      if(!!outil.choisis[id]!==actif)continue;
      const i=outil.offset+id*3,x=points[i],y=points[i+1],r=(actif?5:3.6)*rayon;
      for(let py=Math.max(0,Math.ceil(y-r));py<=Math.min(height-1,y+r);py++)
        for(let px=Math.max(0,Math.ceil(x-r));px<=Math.min(width-1,x+r);px++){
          const d=(px-x)**2+(py-y)**2;
          if(d>r*r)continue;
          const j=py*width+px;
          cibles[j]=id+1;
          out.set(d>(r-rayon)**2?bordPoint:actif?pointActif:pointLibre,4*j);
        }
    }
  }
  return out;
}
