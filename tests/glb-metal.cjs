const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const f of ['animation','glb','conteneur-glb','geometrie-glb','cartes-glb','texture','png','uv'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+f+'.js','utf8'));

const base={pos:Float64Array.of(0,0,0,1,0,0,0,1,0,1,1,0),faces:Uint32Array.of(0,1,2,1,3,2),
  uv:Float32Array.of(0,0,1,0,0,1,1,0,1,1,0,1)};
const image=(...pixels)=>({largeur:pixels.length/3,hauteur:1,pixels:Uint8Array.from(pixels)});
const couleur=image(12,65,215,37,44,255),rug=image(31,18,55,14,240,92),metal=image(11,24,52,16,19,250);
const bord={nom:'Bord',rgb:[7,23,48],metal:0,rough:.4,emission:[.25,4,0]};
const objet={...base,base,pile:[],nom:'Plaque',rgb:[2,40,80],metal:.25,rough:.5,texture:couleur,
  carteRugosite:rug,carteMetal:metal,carteEmission:couleur,emission:[8,2,.5],matieres:[bord],affectation:Uint8Array.of(0,1)};
async function verifier(){
  const glb=lireConteneurGLB(exporterGLB([objet,{...objet},{...objet,carteMetal:couleur},
    {...objet,emission:[.5,.25,0]},{...objet,matieres:[{...bord,emission:[0,1,1]}]}],()=>{}));
  const {doc}=glb,[m,face]=doc.materials,extension='KHR_materials_emissive_strength';
  assert.deepEqual(doc.nodes.map(n=>n.mesh),[0,0,1,2,3]);
  assert.equal(doc.images.length,3);
  assert.deepEqual(doc.extensionsUsed,[extension]);
  assert.deepEqual(m.emissiveFactor,[1,.25,.0625]);
  assert.equal(m.extensions[extension].emissiveStrength,8);
  assert.equal(m.emissiveTexture.index,m.pbrMetallicRoughness.baseColorTexture.index);
  assert.equal(face.emissiveTexture,undefined);
  assert.equal(face.pbrMetallicRoughness.metallicRoughnessTexture,undefined);
  glb.cartes=await lireCartesGLB(glb);
  const relu=lireGeometrieGLB(glb,0),autre=lireGeometrieGLB(glb,1);
  assert.deepEqual(relu.emission,objet.emission);
  assert.deepEqual(relu.matieres[0].emission,bord.emission);
  assert.equal(relu.carteRugosite,relu.carteMetal);
  assert.deepEqual([...relu.carteMetal.pixels],[255,18,52,255,240,250]);
  assert.deepEqual([...autre.carteMetal.pixels],[255,18,215,255,240,255]);
  assert.equal(relu.texture,relu.carteEmission);
  assert.deepEqual(relu.carteEmission,couleur);
  assert.equal(relu.metal,.25);
  assert.equal(relu.rough,.5);
  for(const carteMetal of [metal,image(1,2,255,3,4,255)]){
    const unique=lireConteneurGLB(exporterGLB([{...objet,metal:0,carteRugosite:undefined,carteMetal,emission:undefined}]));
    unique.cartes=await lireCartesGLB(unique);
    const lu=lireGeometrieGLB(unique,0);
    assert.deepEqual(lu.emission,[1,1,1]);
    assert.deepEqual([...lu.carteMetal.pixels],[255,255,carteMetal.pixels[2],255,255,carteMetal.pixels[5]]);
    assert.equal(lu.carteRugosite,undefined);
  }
  delete m.emissiveFactor;
  assert.deepEqual(lireGeometrieGLB(glb,0).emission,[0,0,0]);
  m.emissiveFactor=[1,.5,0];
  for(const valeur of [-1,65,Infinity,'2',null]){
    m.extensions[extension].emissiveStrength=valeur;
    assert.throws(()=>lireGeometrieGLB(glb,0),/émission/);
  }
  m.extensions[extension].emissiveStrength=2;
  for(const valeur of [null,[1,1],[1,1,1.1],[0,-1,0]]){
    m.emissiveFactor=valeur;
    assert.throws(()=>lireGeometrieGLB(glb,0),/émission/);
  }
  m.emissiveFactor=[0,0,0];
  face.emissiveTexture={index:0};
  assert.throws(()=>lireGeometrieGLB(glb,0),/textures/);
  delete face.emissiveTexture;
  face.emissiveFactor=[0,0,0];
  assert.deepEqual(lireGeometrieGLB(glb,0).matieres[0].emission,[0,0,0]);
  assert.throws(()=>exporterGLB([{...objet,matieres:[{...bord,carteEmission:couleur}]}]),/matière/);
  const damier=lireConteneurGLB(exporterGLB([{...objet,damier:true}]));
  assert.equal(damier.doc.images.length,1);
  assert.equal(damier.doc.materials[0].emissiveTexture,undefined);
  assert.equal(damier.doc.materials[0].pbrMetallicRoughness.metallicRoughnessTexture,undefined);
  assert.deepEqual(damier.doc.materials[0].emissiveFactor,[1,.25,.0625]);
  assert.throws(()=>exporterGLB([{...objet,carteMetal:image(1,2,3)}]),/mêmes dimensions/);
  for(const emission of [null,[0,1],[0,2,65],[NaN,0,1]]){
    assert.throws(()=>exporterGLB([{...objet,emission}]),/émission/);
    assert.throws(()=>exporterGLB([{...objet,matieres:[{...bord,emission}]}]),/matière/);
  }
  console.log('GLB métal et émission OK : canaux, instances, HDR, partage, palette, damier, valeurs invalides.');
}
verifier().catch(e=>{console.error(e);process.exitCode=1});
