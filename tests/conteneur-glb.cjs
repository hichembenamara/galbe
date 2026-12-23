const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const contexte={TextDecoder};
vm.runInNewContext(fs.readFileSync(__dirname+'/../studio/conteneur-glb.js','utf8'),contexte);
const {lireConteneurGLB:lire}=contexte;
assert.deepEqual(Object.keys(contexte),['TextDecoder','lireConteneurGLB']);

function emballer(doc,bin){
  const json=Buffer.from(JSON.stringify(doc));
  const longueur=Math.ceil(json.length/4)*4,debut=28+longueur;
  const fichier=Buffer.alloc(debut+Math.ceil(bin.length/4)*4);
  fichier.write('glTF'); fichier.writeUInt32LE(2,4); fichier.writeUInt32LE(fichier.length,8);
  fichier.writeUInt32LE(longueur,12); fichier.write('JSON',16);
  fichier.fill(32,20,20+longueur); json.copy(fichier,20);
  fichier.writeUInt32LE(fichier.length-debut,debut-8); fichier.write('BIN\0',debut-4);
  bin.copy(fichier,debut);
  return fichier;
}
function exemple(){
  return {asset:{version:'2.0',generator:'Hélice'},buffers:[{byteLength:25}],
    bufferViews:[{buffer:0,byteLength:24,byteStride:12},{buffer:0,byteOffset:24,byteLength:1}],
    accessors:[{bufferView:0,byteOffset:4,type:'VEC2',componentType:5126,count:2},
      {bufferView:1,type:'SCALAR',componentType:5120,count:1}]};
}
const bin=Buffer.alloc(25);
[1,-2,3.5,4].forEach((v,i)=>bin.writeFloatLE(v,[4,8,16,20][i]));
bin.writeInt8(-5,24);
const exempleGLB=emballer(exemple(),bin);
// Un fichier peut arriver dans une tranche de Buffer dont l’adresse de départ est impaire.
const tranche=Buffer.alloc(exempleGLB.length+5);
exempleGLB.copy(tranche,3);
const lu=lire(tranche.subarray(3,-2));
assert.equal(lu.doc.asset.generator,'Hélice');
const uv=lu.acces(0,'VEC2',[5126]);
assert.deepEqual([...uv],[1,-2,3.5,4]);
assert.equal(uv.constructor.name,'Float32Array');
assert.equal(lu.acces(0,'VEC2',[5126]),uv);
assert.equal(lu.acces(1,'SCALAR',[5120])[0],-5);
assert.deepEqual([...lu.vue(1)],[251]);
assert.throws(()=>lu.acces(0,'VEC3',[5126]),/incompatible/);
assert.throws(()=>lu.acces(0,'VEC2',[5125]),/incompatible/);
assert.throws(()=>lu.acces(-1,'VEC2',[5126]),/indice/);
assert.throws(()=>lu.vue('1'),/indice/);

// Les composantes restent typées et la matrice conserve son ordre colonne par colonne.
for(const [componentType,nom,ecrire,largeur] of [[5120,'Int8Array','writeInt8',1],[5121,'Uint8Array','writeUInt8',1],
  [5122,'Int16Array','writeInt16LE',2],[5123,'Uint16Array','writeUInt16LE',2],
  [5125,'Uint32Array','writeUInt32LE',4],[5126,'Float32Array','writeFloatLE',4]]){
  const n=16*largeur,octets=Buffer.alloc(n);
  for(let i=0;i<16;i++)octets[ecrire](i,i*largeur);
  const matrice={asset:{version:'2.0'},buffers:[{byteLength:n}],bufferViews:[{buffer:0,byteLength:n}],
    accessors:[{bufferView:0,type:'MAT4',componentType,count:1}]};
  const valeurs=lire(emballer(matrice,octets)).acces(0,'MAT4',[componentType]);
  assert.equal(valeurs.constructor.name,nom);
  assert.deepEqual([...valeurs],Array.from({length:16},(_,i)=>i));
}

function refuser(modifier,motif){
  const doc=exemple(); modifier(doc);
  assert.throws(()=>lire(emballer(doc,bin)),motif);
}
refuser(d=>d.asset.version='1.0',/version/);
refuser(d=>d.accessors[0].sparse={},/sparse/);
refuser(d=>d.accessors[0].normalized=true,/normalisé/);
refuser(d=>d.accessors[0].count=0,/hors de sa bufferView/);
refuser(d=>d.accessors[0].count=1e14,/hors de sa bufferView/);
refuser(d=>d.accessors[0].byteOffset=2,/alignement/);
refuser(d=>d.bufferViews[0].byteLength=23,/hors de sa bufferView/);
refuser(d=>d.bufferViews[0].byteLength=26,/bufferView hors limites/);
refuser(d=>d.bufferViews[0].byteStride=256,/byteStride/);
refuser(d=>d.bufferViews[0].byteStride=4,/byteStride/);
refuser(d=>d.accessors[0].bufferView=-1,/indice/);
refuser(d=>d.accessors[0].max=[5],/bornes/);
refuser(d=>d.accessors[1].type='__proto__',/type/);
refuser(d=>d.buffers.push({byteLength:1}),/un seul/);
refuser(d=>d.buffers[0].byteLength=29,/taille du buffer/);
refuser(d=>d.buffers[0].uri='externe.bin',/URI/);
refuser(d=>d.images=[{uri:'data:image/png;base64,AAAA'}],/URI/);
refuser(d=>d.images=[{bufferView:2}],/indice/);
refuser(d=>d.extensionsRequired=['KHR_inconnue'],/extension requise/);
refuser(d=>d.meshes=[{primitives:[{extensions:{KHR_draco_mesh_compression:{}}}]}],/compression/);
refuser(d=>d.bufferViews[0].extensions={EXT_meshopt_compression:{}},/compression/);
const lumieres=exemple();
lumieres.extensionsRequired=lumieres.extensionsUsed=['KHR_lights_punctual'];
assert.doesNotThrow(()=>lire(emballer(lumieres,bin)));

function alterer(f,motif){
  const fichier=Buffer.from(exempleGLB); f(fichier);
  assert.throws(()=>lire(fichier),motif);
}
alterer(f=>f.writeUInt32LE(1,4),/en-tête/);
alterer(f=>f.writeUInt32LE(f.length-4,8),/en-tête/);
alterer(f=>f.write('BIN\0',16),/bloc JSON/);
alterer(f=>f.writeUInt32LE(0xffffffff,12),/bloc JSON/);
alterer(f=>f[f.indexOf('Hélice')]=0xfe,/UTF-8/);
alterer(f=>f.writeUInt32LE(0,20+f.readUInt32LE(12)),/bloc BIN/);
alterer(f=>f[f.length-1]=1,/remplissage/);
assert.throws(()=>lire(Buffer.alloc(96*1024**2+1)),/96 Mio/);
assert.throws(()=>lire(new Int8Array(exempleGLB)),/entrée/);
const jsonTropGrand=Buffer.alloc(28+12*1024**2+4);
exempleGLB.copy(jsonTropGrand,0,0,20);
jsonTropGrand.writeUInt32LE(jsonTropGrand.length,8);
jsonTropGrand.writeUInt32LE(jsonTropGrand.length-28,12);
assert.throws(()=>lire(jsonTropGrand),/bloc JSON/);
for(const v of [Infinity,-Infinity,NaN]){
  const mauvais=Buffer.from(bin); mauvais.writeFloatLE(v,20);
  assert.throws(()=>lire(emballer(exemple(),mauvais)).acces(0,'VEC2',[5126]),/non finie/);
}

const million=1024**2;
const aliases=exemple();
aliases.buffers=[{byteLength:million}]; aliases.bufferViews=[{buffer:0,byteLength:million}];
aliases.accessors=Array(97).fill({bufferView:0,type:'SCALAR',componentType:5121,count:million});
assert.throws(()=>lire(emballer(aliases,Buffer.alloc(million))),/volume cumulé/);

for(const nom of ['Orion','Helice','Optique']){
  const fichier=fs.readFileSync(__dirname+'/../dist/'+nom+'.glb'),{doc,acces,vue}=lire(fichier);
  let scalaires=0;
  for(const [i,a] of doc.accessors.entries()){
    const valeurs=acces(i,a.type,[a.componentType]),source=vue(a.bufferView);
    const debut=Buffer.from(source.buffer,source.byteOffset,source.byteLength);
    assert.equal(valeurs[0],a.componentType===5126?debut.readFloatLE(a.byteOffset??0):debut.readUInt16LE(a.byteOffset??0));
    assert.equal(valeurs.length,a.count*({SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type]));
    scalaires+=valeurs.length;
  }
  assert(scalaires>1000);
  console.log(nom+' : '+doc.accessors.length+' accessors et '+scalaires+' scalaires relus.');
}
