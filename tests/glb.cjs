// Usage : node tests/glb.cjs [chemin.glb] — le chemin reçoit une scène d’essai à rouvrir dans Blender.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(__dirname+'/../studio/glb.js','utf8');
// Contexte nu : ni DOM, ni TextEncoder, et un seul nom exposé.
const contexte={};
vm.runInNewContext(source,contexte);
assert.deepEqual(Object.keys(contexte),['exporterGLB']);
const {exporterGLB}=contexte;

const lin=c=>{c/=255; return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;};
function pave([x0,y0,z0],[x1,y1,z1]) {
  const pos=[];
  for(const z of [z0,z1]) for(const y of [y0,y1]) for(const x of [x0,x1]) pos.push(x,y,z);
  return {pos:new Float64Array(pos),faces:new Uint32Array([0,2,3,0,3,1,4,5,7,4,7,6,0,1,5,0,5,4,
    2,6,7,2,7,3,0,4,6,0,6,2,1,3,7,1,7,5])};
}
function sphere(c,r,seg=16,rangs=8) {
  const pos=[c[0],c[1],c[2]+r], faces=[];
  for(let i=1;i<rangs;i++) for(let j=0;j<seg;j++) {
    const t=Math.PI*i/rangs, p=2*Math.PI*j/seg;
    pos.push(c[0]+r*Math.sin(t)*Math.cos(p),c[1]+r*Math.sin(t)*Math.sin(p),c[2]+r*Math.cos(t));
  }
  pos.push(c[0],c[1],c[2]-r);
  const bas=pos.length/3-1, id=(i,j)=>1+(i-1)*seg+j%seg;
  for(let j=0;j<seg;j++) {
    faces.push(0,id(1,j),id(1,j+1),bas,id(rangs-1,j+1),id(rangs-1,j));
    for(let i=1;i<rangs-1;i++) faces.push(id(i,j),id(i+1,j),id(i+1,j+1),id(i,j),id(i+1,j+1),id(i,j+1));
  }
  return {pos:new Float64Array(pos),faces:new Uint32Array(faces)};
}

// Lecture indépendante du conteneur, avec les contrôles de format au passage.
function lire(glb) {
  assert.equal(Object.prototype.toString.call(glb),'[object Uint8Array]');
  const b=Buffer.from(glb.buffer,glb.byteOffset,glb.byteLength);
  assert.equal(b.toString('latin1',0,4),'glTF');
  assert.equal(b.readUInt32LE(4),2);
  assert.equal(b.readUInt32LE(8),b.length);
  const nj=b.readUInt32LE(12);
  assert.equal(b.readUInt32LE(16),0x4E4F534A);
  assert.equal(nj%4,0);
  const texte=b.toString('latin1',20,20+nj);
  assert(/^[\x20-\x7e]*$/.test(texte),'JSON en ASCII');
  const g=JSON.parse(texte), nb=b.readUInt32LE(20+nj);
  assert.equal(b.readUInt32LE(24+nj),0x004E4942);
  assert.equal(nb%4,0);
  assert.equal(28+nj+nb,b.length);
  assert.deepEqual(g.asset.version,'2.0');
  assert.equal(g.buffers.length,1);
  assert.equal(g.buffers[0].byteLength,nb);
  assert.equal(g.extensionsRequired,undefined);
  const bin=b.subarray(28+nj);
  const acces=i=>{
    const a=g.accessors[i], v=g.bufferViews[a.bufferView];
    const [T,n]={5123:[Uint16Array,1],5125:[Uint32Array,1],5126:[Float32Array,3]}[a.componentType];
    assert.equal(v.byteOffset%4,0);
    assert.equal(v.byteLength,a.count*n*T.BYTES_PER_ELEMENT);
    assert(v.byteOffset+v.byteLength<=nb);
    assert.equal(v.target,n===1?34963:34962);
    assert.equal(a.type,n===1?'SCALAR':'VEC3');
    return Object.assign(new T(bin.buffer.slice(bin.byteOffset+v.byteOffset,bin.byteOffset+v.byteOffset+v.byteLength)),{a});
  };
  assert.deepEqual(g.scenes[g.scene].nodes,g.nodes.map((_,i)=>i));
  return {g,objets:g.nodes.map((n,i)=>{
    const m=g.meshes[n.mesh], [p]=m.primitives;
    assert.equal(m.primitives.length,1);
    assert.equal(p.material,i);
    assert(p.mode===undefined||p.mode===4);
    return {nom:n.name,mat:g.materials[p.material],indices:acces(p.indices),
      pos:acces(p.attributes.POSITION),norm:acces(p.attributes.NORMAL)};
  })};
}

// Géométrie : mêmes triangles, mêmes points au repère près, normales unitaires du bon côté.
function comparer(lu,src) {
  const {indices,pos,norm}=lu;
  assert.equal(indices.length,src.faces.length);
  assert.equal(norm.length,pos.length);
  assert.equal(pos.a.count,pos.length/3);
  const vus=new Uint8Array(pos.length/3), min=[1/0,1/0,1/0], max=[-1/0,-1/0,-1/0];
  let volume=0;
  for(let i=0;i<indices.length;i+=3) {
    const t=[0,1,2].map(k=>{
      const j=indices[i+k], s=3*src.faces[i+k];
      assert(j<vus.length);
      vus[j]=1;
      const p=[pos[3*j],pos[3*j+1],pos[3*j+2]];
      // Y haut en mètres : retour à Z haut en mm par (X, −Z, Y)·1000.
      [p[0]*1000,-p[2]*1000,p[1]*1000].forEach((v,c)=>assert(Math.abs(v-src.pos[s+c])<2e-4*(1+Math.abs(v)),'position'));
      return p;
    });
    const [a,b,c]=t, u=b.map((v,k)=>v-a[k]), w=c.map((v,k)=>v-a[k]);
    const n=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]], l=Math.hypot(...n);
    volume+=(a[0]*n[0]+a[1]*n[1]+a[2]*n[2])/6;
    for(let k=0;k<3;k++) {
      const j=3*indices[i+k], v=[norm[j],norm[j+1],norm[j+2]];
      assert(Math.abs(Math.hypot(...v)-1)<1e-5,'normale unitaire');
      assert((v[0]*n[0]+v[1]*n[1]+v[2]*n[2])/l>.7,'normale du côté de la face');
    }
  }
  assert(vus.every(Boolean),'aucun sommet orphelin');
  for(let i=0;i<pos.length;i++) {min[i%3]=Math.min(min[i%3],pos[i]); max[i%3]=Math.max(max[i%3],pos[i]);}
  // Le JSON ne garde pas le signe de −0.
  assert.deepEqual(pos.a.min,min.map(v=>v+0));
  assert.deepEqual(pos.a.max,max.map(v=>v+0));
  return volume;
}

const cube={nom:'Pavé « témoin »',...pave([10,20,30],[40,60,80]),rgb:[249,106,42],metal:0,rough:.38};
const boule={nom:'Théière 🫖',...sphere([100,-40,50],25),rgb:[30,144,255],metal:1,rough:.2};
const blanc={nom:'',...sphere([-60,0,20],20,24,12),rgb:[255,255,0],metal:.5,rough:1};
const scene=[cube,boule,blanc];
const glb=exporterGLB(scene);
const {g,objets}=lire(glb);
assert.deepEqual(objets.map(o=>o.nom),scene.map(o=>o.nom));
assert.deepEqual(g.meshes.map(m=>m.name),scene.map(o=>o.nom));

// Couleurs : sRGB 0..255 vers facteur linéaire, métal et rugosité inchangés.
objets.forEach((o,i)=>{
  const {baseColorFactor:f,metallicFactor,roughnessFactor}=o.mat.pbrMetallicRoughness;
  assert.equal(f.length,4);
  assert.equal(f[3],1);
  scene[i].rgb.forEach((c,k)=>assert(Math.abs(f[k]-lin(c))<1e-6));
  assert.equal(metallicFactor,scene[i].metal);
  assert.equal(roughnessFactor,scene[i].rough);
  assert.equal(o.indices.a.componentType,5123);
});
assert.deepEqual(objets[2].mat.pbrMetallicRoughness.baseColorFactor,[1,1,0,1]);
assert(Math.abs(objets[0].mat.pbrMetallicRoughness.baseColorFactor[1]-.1441)<1e-3);

// Pavé : arêtes vives, donc 24 sommets et des normales exactement axiales, Z monde devenu +Y.
const volume=comparer(objets[0],cube);
assert(Math.abs(volume-30*40*50e-9)<1e-10,"volume "+volume);
assert.equal(objets[0].pos.length,72);
assert(objets[0].norm.every(v=>Object.is(Math.abs(v),0)||Math.abs(v)===1));
[[.01,.03,-.06],[.04,.08,-.02]].forEach((b,k)=>b.forEach((v,c)=>
  assert(Math.abs(objets[0].pos.a[k?'max':'min'][c]-v)<1e-8)));
for(let i=0;i<24;i++) if(objets[0].norm[3*i+1]===1) assert(Math.abs(objets[0].pos[3*i+1]-.08)<1e-8);

// Sphères : surface lisse, aucun sommet dédoublé et des normales radiales.
for(const [o,s,c,r] of [[objets[1],boule,[100,-40,50],25],[objets[2],blanc,[-60,0,20],20]]) {
  const v=comparer(o,s);
  assert(v>0&&v<4/3*Math.PI*r**3*1e-9&&v>.9*4/3*Math.PI*r**3*1e-9);
  assert.equal(o.pos.length,s.pos.length);
  const centre=[c[0]/1000,c[2]/1000,-c[1]/1000];
  for(let i=0;i<o.pos.length;i+=3) {
    const d=[0,1,2].map(k=>o.pos[i+k]-centre[k]), l=Math.hypot(...d);
    assert((d[0]*o.norm[i]+d[1]*o.norm[i+1]+d[2]*o.norm[i+2])/l>.999,'normale radiale');
  }
}
// Poids : moins du tiers d’un export à trois sommets par triangle (24 octets par coin).
assert(glb.length<8*scene.reduce((n,o)=>n+o.faces.length,0),'poids '+glb.length);

// Au-delà de 65535 sommets, les indices passent en 32 bits.
const cote=260, grille={nom:'Drapé',pos:new Float64Array(3*cote*cote),faces:new Uint32Array(6*(cote-1)**2),rgb:[0,0,0],metal:0,rough:0};
for(let j=0,f=0;j<cote;j++) for(let i=0;i<cote;i++) {
  grille.pos.set([i,j,5*Math.sin(i/30)*Math.cos(j/40)],3*(j*cote+i));
  if(i<cote-1&&j<cote-1) {const a=j*cote+i; grille.faces.set([a,a+1,a+cote+1,a,a+cote+1,a+cote],f); f+=6;}
}
const grand=lire(exporterGLB([grille])).objets[0];
assert.equal(grand.indices.a.componentType,5125);
assert.equal(grand.pos.length,grille.pos.length);
comparer(grand,grille); // surface ouverte : pas de volume à contrôler

// Entrées refusées, en français.
const rejette=(objets,motif)=>assert.throws(()=>exporterGLB(objets),{message:motif});
const avec=champs=>[{...cube,...champs}];
rejette([],/Entre 1 et 64 objets/);
rejette(Array(65).fill(cube),/Entre 1 et 64 objets/);
rejette('cube',/Entre 1 et 64 objets/);
rejette([null],/Objet 1 : nom manquant/);
rejette(avec({nom:7}),/nom manquant/);
rejette(avec({pos:Array.from(cube.pos)}),/positions invalides/);
rejette(avec({pos:cube.pos.subarray(1)}),/positions invalides/);
rejette(avec({faces:cube.faces.subarray(1)}),/faces invalides/);
rejette(avec({faces:new Uint32Array(0)}),/faces invalides/);
rejette(avec({faces:new Uint32Array([0,1,8])}),/sommet inexistant/);
rejette(avec({faces:new Uint32Array([0,1,1])}),/triangle dégénéré/);
rejette(avec({pos:cube.pos.map((v,i)=>i===4?NaN:v)}),/hors limites/);
rejette(avec({pos:cube.pos.map((v,i)=>i===4?2e6:v)}),/hors limites/);
rejette(avec({rgb:[0,0,256]}),/couleur/);
rejette(avec({rgb:[0,.5,1]}),/couleur/);
rejette(avec({rgb:[0,0]}),/couleur/);
rejette(avec({metal:1.5}),/métal/);
rejette(avec({rough:NaN}),/rugosité/);
rejette(avec({rough:'1'}),/rugosité/);
rejette([cube,{...cube,faces:new Uint32Array(3*199989)}],/trop lourd : 200001 triangles/);
rejette([cube,{...cube,pos:new Float64Array(3*299993)}],/trop lourd.*300001 sommets/);

if(process.argv[2]) {
  fs.writeFileSync(process.argv[2],glb);
  console.log('Scène d’essai écrite : '+process.argv[2]+' ('+glb.length+' octets)');
}
console.log('Export GLB OK');
