const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const zlib=require('node:zlib');
const contexte={};
vm.runInNewContext(fs.readFileSync(__dirname+'/../studio/glb.js','utf8'),contexte);
const {exporterGLB}=contexte;
const objet={nom:'Triangle',pos:new Float64Array([0,0,0,1,0,0,0,1,0]),faces:new Uint32Array([0,1,2]),
  uv:new Float32Array([0,1,1,1,0,0]),rgb:[128,32,12],metal:.25,rough:.4};
function lire(objets){
  const glb=Buffer.from(exporterGLB(objets)), tailleJSON=glb.readUInt32LE(12);
  const doc=JSON.parse(glb.toString('ascii',20,20+tailleJSON)), bin=glb.subarray(28+tailleJSON);
  const lireVue=i=>{const v=doc.bufferViews[i]; return bin.subarray(v.byteOffset,v.byteOffset+v.byteLength);};
  return {doc,lireVue};
}
function pixels({doc,lireVue},index){
  const png=lireVue(doc.images[doc.textures[index].source].bufferView), blocs=[];
  for(let p=8;p<png.length;){const n=png.readUInt32BE(p),type=png.toString('ascii',p+4,p+8); if(type==='IDAT')blocs.push(png.subarray(p+8,p+8+n)); p+=n+12;}
  return zlib.inflateSync(Buffer.concat(blocs));
}
const couleur={largeur:1,hauteur:1,pixels:Uint8Array.of(10,20,30)};
const rug={largeur:1,hauteur:1,pixels:Uint8Array.of(4,77,9)};
const partage={...objet,texture:couleur,carteRugosite:rug};
const identique={...objet,nom:'Partage',texture:couleur,carteRugosite:rug};
const damier={...objet,damier:true,texture:couleur,carteRugosite:rug};
const g=lire([partage,identique,damier]), {doc}=g;
assert.deepEqual(doc.materials.map(m=>m.pbrMetallicRoughness.baseColorTexture?.index),[0,0,2]);
assert.deepEqual(doc.materials.map(m=>m.pbrMetallicRoughness.metallicRoughnessTexture?.index),[1,1,undefined]);
assert.equal(doc.images.length,3);
assert.deepEqual([...pixels(g,0).subarray(1,4)],[10,20,30]);
assert.deepEqual([...pixels(g,1).subarray(1,4)],[255,77,255]);
assert.equal(doc.materials[0].pbrMetallicRoughness.metallicFactor,.25);
assert.equal(doc.materials[0].pbrMetallicRoughness.roughnessFactor,.4);
const double=lire([{...objet,texture:couleur,carteRugosite:couleur}]);
assert.deepEqual([...pixels(double,0)],[0,10,20,30]);
assert.deepEqual([...pixels(double,1)],[0,255,20,255]);
const seule=lire([{...objet,carteRugosite:rug}]).doc.materials[0].pbrMetallicRoughness;
assert.equal(seule.metallicRoughnessTexture.index,0);assert(!seule.baseColorTexture);
assert.notEqual(seule.baseColorFactor[0],1);
assert.throws(()=>exporterGLB([{...objet,carteRugosite:rug,uv:undefined}]),/texture exige des coordonnées UV/);
assert.throws(()=>exporterGLB([{...objet,carteRugosite:{...rug,largeur:0}}]),/dimensions de texture/);
assert.throws(()=>exporterGLB([{...objet,carteRugosite:{...rug,pixels:Uint8Array.of(1)}}]),/pixels RGB/);
const maxi={largeur:2048,hauteur:2048,pixels:new Uint8Array(2048*2048*3)};
assert.doesNotThrow(()=>exporterGLB([{...objet,texture:maxi,carteRugosite:maxi}]));
assert.throws(()=>exporterGLB([{...objet,texture:maxi},{...objet,carteRugosite:{...maxi,pixels:new Uint8Array(maxi.pixels.length)}},{...objet,carteRugosite:rug}]),/textures dépassent 24 Mio/);
console.log('Export rugosité PNG GLB OK');
