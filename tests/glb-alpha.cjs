const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const fichier of ['animation','texture','png','uv','glb','conteneur-glb','geometrie-glb','cartes-glb'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+fichier+'.js','utf8'));

const base={pos:Float64Array.of(0,0,0,1,0,0,0,1,0,1,1,0),faces:Uint32Array.of(0,1,2,1,3,2),
  uv:Float32Array.of(0,0,1,0,0,1,1,0,1,1,0,1)};
const texture={largeur:1,hauteur:1,pixels:Uint8Array.of(12,46,87)};
const face={nom:'Bord',rgb:[7,23,48],metal:0,rough:.4};
const obj={...base,base,pile:[],nom:'Plaque',rgb:[2,40,80],metal:.25,rough:.5,texture,
  matieres:[face],affectation:Uint8Array.of(0,1)};
const variante=(opacite,opaciteFace)=>({...obj,opacite,matieres:[{...face,opacite:opaciteFace}]});

async function verifier(){
  const opaque=variante(1,1),vitre=variante(.375,0),bordOpaque=variante(.375,1);
  assert.deepEqual(exporterGLB([opaque]),exporterGLB([obj]));
  const glb=lireConteneurGLB(exporterGLB([obj,opaque,vitre,{...vitre},bordOpaque],()=>{}));
  const {doc}=glb;
  assert.deepEqual(doc.nodes.map(n=>n.mesh),[0,0,1,1,2]);
  assert.equal(doc.images.length,1);
  for(const [index,alpha] of [1,1,.375,0,.375,1].entries()){
    const m=doc.materials[index];
    assert.equal(m.pbrMetallicRoughness.baseColorFactor[3],alpha);
    assert.equal(m.alphaMode,alpha<1?'BLEND':undefined);
    assert.equal(m.doubleSided,alpha<1?true:undefined);
  }
  assert.deepEqual(doc.materials[2].pbrMetallicRoughness.baseColorFactor,[1,1,1,.375]);
  glb.cartes=await lireCartesGLB(glb);
  const relu=lireGeometrieGLB(glb,1);
  assert.equal(relu.opacite,.375);
  assert.equal(relu.matieres[0].opacite,0);
  assert.deepEqual(relu.affectation,obj.affectation);
  assert.deepEqual(relu.texture,texture);
  const damier=lireConteneurGLB(exporterGLB([{...vitre,damier:true}]));
  assert.equal(damier.doc.materials[0].pbrMetallicRoughness.baseColorFactor[3],.375);
  const m=doc.materials[2];
  for(const valeur of [-.01,1.01,NaN,Infinity,'0.5',null]){
    assert.throws(()=>exporterGLB([variante(valeur,1)]),/opacité/);
    assert.throws(()=>exporterGLB([variante(1,valeur)]),/matière/);
    m.pbrMetallicRoughness.baseColorFactor[3]=valeur;
    assert.throws(()=>lireGeometrieGLB(glb,1),/facteurs PBR/);
  }
  m.pbrMetallicRoughness.baseColorFactor[3]=.25;
  m.alphaMode='MASK';
  assert.throws(()=>lireGeometrieGLB(glb,1),/transparence/);
  m.alphaMode='OPAQUE';
  delete m.doubleSided;
  assert.equal(lireGeometrieGLB(glb,1).opacite,undefined);
  console.log('GLB alpha OK : instances, faces, textures, double face, import et refus.');
}
verifier().catch(e=>{console.error(e);process.exitCode=1});
