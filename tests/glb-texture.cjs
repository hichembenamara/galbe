const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const zlib=require('node:zlib');
const contexte={};
vm.runInNewContext(fs.readFileSync(__dirname+'/../studio/glb.js','utf8'),contexte);
const {exporterGLB}=contexte;

const objet={nom:'Triangle',pos:new Float64Array([0,0,0,1,0,0,0,1,0]),faces:new Uint32Array([0,1,2]),
  uv:new Float32Array([-.25,1.25,1.25,.25,0,0]),rgb:[128,32,12],metal:.25,rough:.4};
const couleurs=[255,0,0,0,255,0,0,0,255,255,224,16];
const texture={largeur:2,hauteur:2,pixels:Uint8Array.from([99,...couleurs,99]).subarray(1,-1)};

function lire(objets){
  const glb=Buffer.from(exporterGLB(objets)), tailleJSON=glb.readUInt32LE(12);
  const doc=JSON.parse(glb.toString('ascii',20,20+tailleJSON)), bin=glb.subarray(28+tailleJSON);
  const lireVue=i=>{
    const {byteOffset,byteLength}=doc.bufferViews[i];
    assert.equal(byteOffset%4,0);
    assert(byteOffset+byteLength<=bin.length);
    return bin.subarray(byteOffset,byteOffset+byteLength);
  };
  return {doc,lireVue,mat:doc.materials.map(m=>m.pbrMetallicRoughness)};
}

function decodagePNG({doc,lireVue},index){
  const {bufferView,mimeType}=doc.images[doc.textures[index].source];
  assert.equal(mimeType,'image/png');
  assert.equal(doc.bufferViews[bufferView].target,undefined);
  const png=lireVue(bufferView);
  assert.deepEqual([...png.subarray(0,8)],[137,80,78,71,13,10,26,10]);
  const blocs=[];
  let ihdr, position=8;
  while(position<png.length){
    const taille=png.readUInt32BE(position), type=png.toString('ascii',position+4,position+8);
    const fin=position+8+taille, donnees=png.subarray(position+8,fin);
    assert(fin+4<=png.length);
    let crc=0xffffffff;
    for(const octet of png.subarray(position+4,fin)){
      crc^=octet;
      for(let bit=0;bit<8;bit++) crc=crc&1?0xedb88320^(crc>>>1):crc>>>1;
    }
    assert.equal((~crc)>>>0,png.readUInt32BE(fin),type);
    if(type==='IHDR') ihdr=donnees;
    else if(type==='IDAT') blocs.push(donnees);
    position=fin+4;
    if(type==='IEND'){
      assert.equal(taille,0);
      assert.equal(position,png.length);
      return {ihdr,brutes:zlib.inflateSync(Buffer.concat(blocs))};
    }
  }
  assert.fail('IEND absent');
}

const damier={...objet,damier:true,texture:{...texture,pixels:Uint8Array.of(7)}};
const avecImage={...objet,texture}, partage={...avecImage,nom:'Partage'}, copie={...objet,texture:{...texture}};
for(const objets of [[avecImage,damier,partage,copie,objet],[damier,avecImage,partage,copie,objet]]){
  const glb=lire(objets), {doc,lireVue,mat}=glb;
  const [indiceImage,indiceDamier]=objets[0]===avecImage?[0,1]:[1,0];
  const [image,carreaux]=[mat[indiceImage],mat[indiceDamier]];
  assert.equal(doc.images.length,3);
  assert.equal(doc.textures.length,3);
  assert.equal(doc.samplers.length,2);
  assert.deepEqual(mat.map(m=>m.baseColorTexture?.index),[0,1,indiceImage,2,undefined]);
  assert.deepEqual(image,{baseColorFactor:[1,1,1,1],metallicFactor:.25,roughnessFactor:.4,baseColorTexture:{index:indiceImage}});
  assert.deepEqual(carreaux.baseColorFactor,mat[4].baseColorFactor);
  for(const [index,filtre] of [[indiceImage,9729],[indiceDamier,9728],[2,9729]])
    assert.deepEqual(doc.samplers[doc.textures[index].sampler],{magFilter:filtre,minFilter:filtre,wrapS:10497,wrapT:10497});

  const {ihdr,brutes}=decodagePNG(glb,indiceImage);
  assert.deepEqual([...ihdr],[0,0,0,2,0,0,0,2,8,2,0,0,0]);
  assert.deepEqual([...brutes],[0,...couleurs.slice(0,6),0,...couleurs.slice(6)]);
  const {ihdr:ihdrDamier}=decodagePNG(glb,indiceDamier);
  assert.equal(ihdrDamier.readUInt32BE(0),8);
  const uv=doc.accessors[doc.meshes[indiceImage].primitives[0].attributes.TEXCOORD_0], donnees=lireVue(uv.bufferView);
  assert.deepEqual(Array.from({length:6},(_,i)=>donnees.readFloatLE(i*4)),[-.25,-.25,1.25,.75,0,1]);
}

// Une rangée traverse une frontière de bloc DEFLATE au-delà de 65 535 octets.
const large={largeur:2048,hauteur:12,pixels:new Uint8Array(2048*12*3)};
for(let i=0;i<large.pixels.length;i++) large.pixels[i]=i%251;
const {brutes}=decodagePNG(lire([{...objet,texture:large}]),0);
for(let y=0;y<large.hauteur;y++){
  const stride=large.largeur*3, debut=y*(stride+1);
  assert.equal(brutes[debut],0);
  assert(brutes.subarray(debut+1,debut+1+stride).equals(large.pixels.subarray(y*stride,(y+1)*stride)));
}

for(const variante of [null,{}, {...texture,largeur:0},{...texture,largeur:2049},{...texture,hauteur:1.5}])
  assert.throws(()=>exporterGLB([{...objet,texture:variante}]),/dimensions de texture/);
for(const pixels of [undefined,[],new Uint8Array(11),new Uint8ClampedArray(12),new Uint16Array(12),
  {length:12,[Symbol.toStringTag]:'Uint8Array'}])
  assert.throws(()=>exporterGLB([{...objet,texture:{...texture,pixels}}]),/pixels RGB/);
assert.throws(()=>exporterGLB([avecImage,{...partage,uv:undefined}]),/la texture exige des coordonnées UV/);
assert.throws(()=>exporterGLB([{...damier,uv:undefined}]),/le damier exige des coordonnées UV/);

// Deux images à 12 Mio atteignent la limite, même si plusieurs objets les partagent.
const maxi={largeur:2048,hauteur:2048,pixels:new Uint8Array(2048*2048*3)};
const limite=[{...objet,texture:maxi},{...objet,texture:{...maxi}},{...objet,texture:maxi},damier];
const mini={...objet,texture:{largeur:1,hauteur:1,pixels:Uint8Array.of(5,6,7)}};
assert.deepEqual([...decodagePNG(lire([mini]),0).brutes],[0,5,6,7]);
assert.equal(lire(limite).doc.images.length,3);
assert.throws(()=>exporterGLB([...limite,mini]),/textures dépassent 24 Mio/);
console.log('Export textures PNG GLB OK');
