const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),{deflateSync}=require('node:zlib');
const racine=__dirname+'/..',ctx={Blob,DecompressionStream,TextDecoder,Uint8Array};
for(const f of ['animation','texture','png','uv','conteneur-glb','geometrie-glb','cartes-glb'])
  vm.runInNewContext(fs.readFileSync(racine+'/studio/'+f+'.js','utf8'),ctx);

function png(w,h,lignes,type=2){
  const ihdr=Buffer.alloc(13);
  ihdr.writeUInt32BE(w);ihdr.writeUInt32BE(h,4);ihdr[8]=8;ihdr[9]=type;
  function bloc(nom,donnees){
    const b=Buffer.alloc(12+donnees.length);
    b.writeUInt32BE(donnees.length);b.write(nom,4);donnees.copy(b,8);
    b.writeUInt32BE(ctx.controlePNG()(b,4,b.length-4),b.length-4);
    return b;
  }
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),bloc('IHDR',ihdr),
    bloc('IDAT',deflateSync(Buffer.from(lignes))),bloc('IEND',Buffer.alloc(0))]);
}
function conteneur(...vues){
  return {doc:{images:vues.map((_,bufferView)=>({bufferView,mimeType:'image/png'})),
    textures:vues.map((_,source)=>({source}))},vue:i=>vues[i]};
}

async function verifier(){
  const glb=ctx.lireConteneurGLB(fs.readFileSync(racine+'/dist/Orion.glb'));
  const m=glb.doc.meshes.findIndex(x=>x.name==='Ouïe');
  glb.cartes=await ctx.lireCartesGLB(glb);
  const normale=ctx.lireGeometrieGLB(glb,m).carteNormale;
  const {image}=JSON.parse(fs.readFileSync(racine+'/examples/Orion.json')).etapes.find(e=>e.canal==='normale');
  assert.equal(normale.largeur,48);assert.equal(normale.hauteur,1);
  assert(normale.pixels instanceof Uint8Array);
  assert.deepEqual(Buffer.from(normale.pixels),Buffer.from(image.pixels,'base64'));
  assert.equal(glb.cartes(glb.doc.materials[glb.doc.meshes[m].primitives[0].material]).carteNormale,normale);

  const lignes=[1,10,20,255,1,2,0,2,0,3,0,0,4,0];
  const valide=png(2,2,lignes),c=conteneur(valide);
  c.doc.images.push({...c.doc.images[0]});c.doc.textures.push({source:1});
  let inflations=0;
  ctx.DecompressionStream=class extends DecompressionStream{constructor(type){super(type);inflations++}};
  const cartes=await ctx.lireCartesGLB(c);
  assert.equal(inflations,1);
  const p={baseColorTexture:{index:0},metallicRoughnessTexture:{index:1}};
  const trois=cartes({pbrMetallicRoughness:p,normalTexture:{index:1}});
  assert.equal(trois.texture,trois.carteNormale);assert.equal(trois.texture,trois.carteRugosite);
  assert.deepEqual([...trois.texture.pixels],[10,20,255,11,22,255,10,23,255,11,26,255]);
  assert.throws(()=>cartes({normalTexture:{index:0,scale:.5}}),/échelle/);
  assert.throws(()=>cartes({normalTexture:{index:0,texCoord:1}}),/TEXCOORD_0/);
  assert.throws(()=>cartes({normalTexture:{index:0,extensions:{KHR_texture_transform:{}}}}),/transformation/);
  assert.throws(()=>cartes({normalTexture:{index:2}}),/indice/);
  assert.throws(()=>cartes({pbrMetallicRoughness:{...p,baseColorFactor:[1,.5,1,1]}}),/teinte/);
  assert.equal(cartes({emissiveTexture:{index:0}}).carteEmission,trois.texture);
  assert.throws(()=>cartes({occlusionTexture:{index:0}}),/occlusion/);
  const carteMetal=await ctx.lireCartesGLB(conteneur(png(1,1,[0,0,24,80])));
  const composite=carteMetal({pbrMetallicRoughness:{metallicRoughnessTexture:{index:0}}});
  assert.equal(composite.carteMetal,composite.carteRugosite);
  assert.deepEqual([...carteMetal({pbrMetallicRoughness:{metallicRoughnessTexture:{index:0},metallicFactor:0}}).carteRugosite.pixels],[0,24,80]);

  for(const [modifier,motif] of [
    [d=>{d.images[0].uri='externe.png'},/embarquée/],[d=>{d.images[0].mimeType='image/jpeg'},/PNG/],
    [d=>{d.textures[0].source=-1},/source/],[d=>{d.textures[0].sampler=null},/sampler/],
    [d=>{d.samplers=[{wrapT:33071}]},/répétition/],[d=>{d.samplers=[{minFilter:9987}]},/filtrage/],
    [d=>{d.bufferViews=[{byteStride:4}]},/bufferView/]
  ]){
    const c=conteneur(valide);modifier(c.doc);
    await assert.rejects(()=>ctx.lireCartesGLB(c),motif);
  }
  const avant=inflations;
  await assert.rejects(()=>ctx.lireCartesGLB(conteneur(valide,png(2048,2048,[]))),/12 Mio/);
  await assert.rejects(()=>ctx.lireCartesGLB(conteneur(valide,png(2049,1,[]))),/Dimensions/);
  await assert.rejects(()=>ctx.lireCartesGLB(conteneur(png(1,1,[0,1,2,3,255],6))),/sans alpha/);
  const casse=Buffer.from(valide);casse[42]^=1;
  await assert.rejects(()=>ctx.lireCartesGLB(conteneur(casse)),/PNG invalide/);
  assert.equal(inflations,avant);
  await assert.rejects(()=>ctx.lireCartesGLB(conteneur(png(1,1,[0,1]))),/Données PNG/);
  await assert.rejects(()=>ctx.lireCartesGLB(conteneur(png(1,1,[0,1,2,3,4]))),/trop long/);
  console.log('Cartes GLB : Ouïe 48 × 1, 144 octets identiques, partage, PBR et limites vérifiés.');
}
verifier().catch(e=>{console.error(e);process.exitCode=1});
