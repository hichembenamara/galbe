const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const zlib=require('node:zlib');
const contexte={};
vm.runInNewContext(fs.readFileSync(__dirname+'/../studio/normales.js','utf8'),contexte);
vm.runInNewContext(fs.readFileSync(__dirname+'/../studio/glb.js','utf8'),contexte);
const objet={nom:'Triangle',pos:new Float64Array([0,0,0,1,0,0,0,1,0]),faces:new Uint32Array([0,1,2]),
  uv:new Float32Array([0,0,1,0,0,1]),rgb:[128,32,12],metal:.25,rough:.4};
const carte={largeur:1,hauteur:1,pixels:Uint8Array.of(17,99,231)};
function lire(o){
  const b=Buffer.from(contexte.exporterGLB([o])), n=b.readUInt32LE(12), doc=JSON.parse(b.toString('ascii',20,20+n)), bin=b.subarray(28+n);
  const vue=i=>{const v=doc.bufferViews[i];return bin.subarray(v.byteOffset,v.byteOffset+v.byteLength);};
  return {doc,vue};
}
function tangentes(g){
  const p=g.doc.meshes[0].primitives[0], a=g.doc.accessors[p.attributes.TANGENT];
  assert.equal(a.type,'VEC4');assert.equal(a.componentType,5126);
  const d=g.vue(a.bufferView);return Array.from({length:a.count},(_,i)=>[0,1,2,3].map(k=>d.readFloatLE(16*i+4*k)));
}
for(const [uv,signe] of [[objet.uv,1],[new Float32Array([0,0,0,1,1,0]),-1]]){
  const g=lire({...objet,uv,carteNormale:carte});
  const p=g.doc.meshes[0].primitives[0], mat=g.doc.materials[0].pbrMetallicRoughness;
  assert(p.attributes.TANGENT!==undefined);assert.equal(g.doc.materials[0].normalTexture.index,0);assert(!mat.normalTexture);
  assert.equal(mat.metallicFactor,.25);assert.equal(mat.roughnessFactor,.4);
  const ts=tangentes(g);
  assert.deepEqual(ts.map(t=>t[3]),[signe,signe,signe]);
  assert(ts.every(t=>Math.abs(Math.hypot(...t.slice(0,3))-1)<1e-6));
  if(signe<0) assert(ts.every(t=>t[2]===-1));
  assert.deepEqual([...g.vue(g.doc.images[g.doc.textures[0].source].bufferView).subarray(0,8)],
    [137,80,78,71,13,10,26,10]);
  const png=g.vue(g.doc.images[g.doc.textures[0].source].bufferView), idat=png.subarray(41,png.length-16);
  assert.deepEqual([...zlib.inflateSync(idat)],[0,17,99,231]);
}
const damier=lire({...objet,damier:true,carteNormale:{pixels:[]}}).doc.materials[0];
assert(!damier.normalTexture);
assert.throws(()=>contexte.exporterGLB([{...objet,carteNormale:{...carte,largeur:0}}]),/dimensions de texture/);
assert.throws(()=>contexte.exporterGLB([{...objet,carteNormale:{...carte,pixels:Uint8Array.of(1)}}]),/pixels RGB/);
assert.throws(()=>contexte.exporterGLB([{...objet,carteNormale:carte,uv:undefined}]),/texture exige des coordonnées UV/);
assert.equal(lire(objet).doc.meshes[0].primitives[0].attributes.TANGENT,undefined);
const degen=lire({...objet,carteNormale:carte,uv:new Float32Array([0,0,1,0,2,0])});
assert(tangentes(degen).every(t=>t.every(Number.isFinite)&&Math.abs(Math.hypot(...t.slice(0,3))-1)<1e-6&&t[3]===1));
const partage=lire({carteNormale:carte,nom:'Tangentes distinctes',pos:new Float64Array([0,0,0,1,0,0,0,1,0,-1,1,0]),
  faces:new Uint32Array([0,1,2,0,2,3]),uv:new Float32Array([0,0,1,0,0,1,0,0,0,1,-1,0]),
  rgb:[255,255,255],metal:0,rough:1});
assert.equal(tangentes(partage).length,6);
console.log('Export normales et tangentes GLB OK');
