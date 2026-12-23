// Animation de Galbe : poses clés, maillage posé en monde, export APNG. Sans DOM.
// Angles en radians, longueurs en mm. Les modules sont concaténés : le mode strict
// est donc déclaré par fonction et rien d'autre n'est global.

// Pose à l'instant t entre des clés {t,az,el,zoom,pan,rot,pos,scale} triées par t.
function interpoler(cles, t, mode) {
  'use strict';
  if (!['linear','smooth','step'].includes(mode)) throw Error('Mode d’interpolation inconnu.');
  if (!cles.length) return null;
  // Dernière clé atteinte. Un t hors plage ou invalide retombe sur un bord.
  let i=0;
  while (i<cles.length-1 && cles[i+1].t<=t) i++;
  const a=cles[i], b=cles[Math.min(i+1,cles.length-1)];
  let u=mode!=='step' && t>a.t && b.t>a.t ? (t-a.t)/(b.t-a.t) : 0;
  if (mode==='smooth') u=u*u*(3-2*u);
  const mix=(x,y)=>x+(y-x)*u, vec=k=>a[k].map((x,j)=>mix(x,b[k][j]));
  // La caméra prend le chemin court. Les rotations de l'objet gardent leurs tours entiers.
  let tour=(b.az-a.az)%(2*Math.PI);
  if (tour>Math.PI) tour-=2*Math.PI; else if (tour<-Math.PI) tour+=2*Math.PI;
  return {az:a.az+tour*u, el:mix(a.el,b.el), zoom:mix(a.zoom,b.zoom), pan:vec('pan'),
    rot:vec('rot'), pos:vec('pos'), scale:mix(a.scale,b.scale)};
}

// Maillage posé en monde : échelle par axe, rotation X puis Y puis Z autour de
// mesh.mid, puis translation. Les paramètres de caméra de la pose sont ignorés.
function transformer(mesh, pose, facteurs) {
  'use strict';
  const s=facteurs.map(f=>f*pose.scale), [rx,ry,rz]=pose.rot, d=pose.pos;
  if (![...s,rx,ry,rz,...d].every(Number.isFinite) || s.some(f=>!(f>0)))
    throw Error('Pose ou facteurs invalides.');
  if (s.every(f=>f===1) && !rx && !ry && !rz && d.every(v=>!v)) return mesh;
  const R=rotationXYZ(pose.rot);
  const {mid}=mesh, pos=new Float64Array(mesh.pos.length), norm=new Float32Array(mesh.norm.length);
  const min=[Infinity,Infinity,Infinity], max=[-Infinity,-Infinity,-Infinity];
  for (let i=0;i<pos.length;i+=3) {
    const x=(mesh.pos[i]-mid[0])*s[0], y=(mesh.pos[i+1]-mid[1])*s[1], z=(mesh.pos[i+2]-mid[2])*s[2];
    for (let k=0;k<3;k++) {
      const v=pos[i+k]=R[3*k]*x+R[3*k+1]*y+R[3*k+2]*z+mid[k]+d[k];
      if (v<min[k]) min[k]=v;
      if (v>max[k]) max[k]=v;
    }
  }
  // Transposée inverse : la normale reste perpendiculaire à sa face sous une échelle par axe.
  for (let i=0;i<norm.length;i+=3) {
    const x=mesh.norm[i]/s[0], y=mesh.norm[i+1]/s[1], z=mesh.norm[i+2]/s[2];
    const nx=R[0]*x+R[1]*y+R[2]*z, ny=R[3]*x+R[4]*y+R[5]*z, nz=R[6]*x+R[7]*y+R[8]*z;
    const inv=1/(Math.hypot(nx,ny,nz)||1);
    norm[i]=nx*inv; norm[i+1]=ny*inv; norm[i+2]=nz*inv;
  }
  return {pos, faces:mesh.faces, norm, mid:min.map((v,k)=>(v+max[k])/2), size:min.map((v,k)=>max[k]-v)};
}

function rotationXYZ([rx,ry,rz]){
  const cx=Math.cos(rx), sx=Math.sin(rx), cy=Math.cos(ry), sy=Math.sin(ry), cz=Math.cos(rz), sz=Math.sin(rz);
  return [cz*cy, cz*sy*sx-sz*cx, cz*sy*cx+sz*sx,
          sz*cy, sz*sy*sx+cz*cx, sz*sy*cx-cz*sx,
          -sy,   cy*sx,          cy*cx];
}

function controlePNG(){
  const table=new Uint32Array(256);
  for (let n=0;n<256;n++) {
    let c=n;
    for (let k=0;k<8;k++) c=c&1 ? 0xEDB88320^(c>>>1) : c>>>1;
    table[n]=c;
  }
  return (o,debut,fin)=>{
    let c=-1;
    for (let i=debut;i<fin;i++) c=table[(c^o[i])&255]^(c>>>8);
    return ~c>>>0;
  };
}

// Assemble des PNG de même taille et de même format en APNG pleine image.
// Les données compressées sont reprises telles quelles, sans réencodage.
function creerAPNG(nombre, fps, boucle) {
  'use strict';
  const LIMITE=128*2**20;
  const den=Number.isInteger(fps)?fps:1000, num=Math.round(den/fps);
  if (!Number.isInteger(nombre) || nombre<1 || !(fps>0) || den>65535 || num<1 || num>65535)
    throw Error('Nombre d’images ou cadence invalide.');
  const crc=controlePNG();
  const u32=n=>Uint8Array.of(n>>>24,n>>>16,n>>>8,n);
  const bloc=(type,...morceaux)=>{
    const taille=morceaux.reduce((n,m)=>n+m.length,0), o=new Uint8Array(12+taille);
    o.set(u32(taille));
    for (let k=0;k<4;k++) o[4+k]=type.charCodeAt(k);
    let p=8;
    for (const m of morceaux) { o.set(m,p); p+=m.length; }
    o.set(u32(crc(o,4,p)),p);
    return o;
  };
  // Blocs d'un PNG, longueurs et sommes de contrôle vérifiées.
  const lire=png=>{
    if ([137,80,78,71,13,10,26,10].some((v,k)=>png[k]!==v)) throw Error('Image PNG attendue.');
    const vue=new DataView(png.buffer,png.byteOffset,png.byteLength), blocs=[];
    for (let p=8;;) {
      if (p+12>png.length) throw Error('PNG tronqué.');
      const fin=p+8+vue.getUint32(p);
      if (fin+4>png.length || vue.getUint32(fin)!==crc(png,p+4,fin)) throw Error('PNG tronqué ou corrompu.');
      const type=String.fromCharCode(...png.subarray(p+4,p+8));
      blocs.push({type,debut:p+8,fin});
      if (type==='IEND') return blocs;
      p=fin+4;
    }
  };
  const parties=[];
  let images=0, seq=0, taille=0, modele;
  return {
    ajouter(png) {
      if (images===nombre) throw Error('Toutes les images sont déjà ajoutées.');
      const blocs=lire(png), idat=blocs.filter(b=>b.type==='IDAT'), octets=b=>png.subarray(b.debut,b.fin);
      if (blocs[0].type!=='IHDR' || blocs[0].fin-blocs[0].debut!==13 || !idat.length) throw Error('PNG invalide.');
      const forme=blocs.filter(b=>['IHDR','PLTE','tRNS'].includes(b.type)).flatMap(b=>[b.type,...octets(b)]).join();
      if (images && forme!==modele) throw Error('Les images doivent partager taille et format de pixel.');
      // Les blocs d'avant les pixels (palette, profil couleur) viennent de la première image.
      const avant=images ? [] : blocs.slice(1,blocs.indexOf(idat[0])).filter(b=>!['acTL','fcTL','fdAT'].includes(b.type));
      const ajout=(images?0:8+25+20)+38+[...avant,...idat].reduce((n,b)=>n+12+b.fin-b.debut+(images?4:0),0);
      if (taille+ajout+12>LIMITE) throw Error('L’animation dépasse 128 Mio.');
      if (!images) parties.push(png.slice(0,8), bloc('IHDR',octets(blocs[0])), bloc('acTL',u32(nombre),u32(boucle===false?1:0)),
        ...avant.map(b=>bloc(b.type,octets(b))));
      parties.push(bloc('fcTL',u32(seq++),octets(blocs[0]).subarray(0,8),u32(0),u32(0),
        Uint8Array.of(num>>8,num,den>>8,den,0,0)));
      for (const b of idat) parties.push(images ? bloc('fdAT',u32(seq++),octets(b)) : bloc('IDAT',octets(b)));
      modele=forme; images++; taille+=ajout;
    },
    finir() {
      if (images!==nombre) throw Error('Il manque des images.');
      return new Blob([...parties,bloc('IEND')],{type:'image/apng'});
    }
  };
}
