const assert=require('node:assert/strict'), crypto=require('node:crypto'), fs=require('node:fs'), vm=require('node:vm');
for(const n of ['rendu','animation','modificateurs','uv','texture','normales','scene','glb'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+n+'.js','utf8'));

function lire(octets){
  const b=Buffer.from(octets), fin=20+b.readUInt32LE(12);
  assert.equal(b.toString('ascii',0,4),'glTF');
  assert.equal(b.readUInt32LE(8),b.length);
  const doc=JSON.parse(b.subarray(20,fin));
  assert.equal(doc.buffers[0].byteLength,b.length-fin-8);
  function flottants(i){
    const a=doc.accessors[i], v=doc.bufferViews[a.bufferView];
    assert.equal(a.componentType,5126);
    return Array.from({length:v.byteLength/4},(_,j)=>b.readFloatLE(fin+8+v.byteOffset+4*j));
  }
  return {doc,flottants};
}
const scene=objets=>({galbeScene:versionScene(objets),actif:objets[0].id,objets});
const base=objetScene(1,'Base',primitiveScene('plan'));
const copie={...base,id:2,nom:'Copie',p:[250,0,0]};
const separe={...copie,base:primitiveScene('plan')};
const historique=scene([base,separe]);
// Octets exportés par 1d00f34 pour deux bases indépendantes de même forme.
const empreinte=b=>crypto.createHash('sha256').update(b).digest('hex');
assert.equal(empreinte(exporterSceneAnimee(historique)),'48a12f5f6a8ae3cb0da4d0b71903a12b2ef647af4b1abb3428b23f15351e7db5');
const statique=exporterGLB(evaluerScene(scene([base,copie])));
assert.equal(empreinte(statique),'36f54823322a1e3ab4bb1e3d2768d5d612a44078ce9c7d574d5141457f4ae0a1');
const monde=lire(statique);
assert.deepEqual(monde.doc.nodes.map(n=>n.mesh),[0,1]);
assert.equal(monde.flottants(monde.doc.meshes[1].primitives[0].attributes.POSITION)[0],Math.fround(.235));

const parent={...base,id:3,nom:'Support',visible:false};
const mobile={...copie,parent:3,s:[2,3,4],r:[0,0,90]};
mobile.cles=[0,1].map(t=>({t,p:[250+1000*t,10,20],s:mobile.s,r:mobile.r}));
const anime=lire(exporterSceneAnimee(scene([base,parent,mobile])));
const {doc}=anime;
assert.deepEqual(doc.nodes.map(n=>[n.name,n.mesh]),[['Base',0],['Copie',0],['Support',undefined]]);
assert.equal(doc.meshes.length,1);assert.equal(doc.materials.length,1);
assert.deepEqual(doc.scenes[0].nodes,[0,2]);assert.deepEqual(doc.nodes[2].children,[1]);
assert.deepEqual(doc.nodes[1].translation,[.25,.02,-.01]);
assert.deepEqual(doc.nodes[1].scale,[2,4,3]);
assert.deepEqual(doc.nodes[1].rotation,[0,Math.fround(Math.SQRT1_2),0,Math.fround(Math.SQRT1_2)]);
const [animation]=doc.animations;
assert.deepEqual(animation.channels,[{sampler:0,target:{node:1,path:'translation'}}]);
assert.deepEqual(anime.flottants(animation.samplers[0].output).slice(-3),[1.25,Math.fround(.02),Math.fround(-.01)]);
assert.equal(anime.flottants(doc.meshes[0].primitives[0].attributes.POSITION)[0],Math.fround(-.015));

const local={...base,...projeterUV(base.base,'xy')};
function variantes(changement){
  const variante={...local,...changement};
  return lire(exporterGLB([local,{...local},variante,{...variante}],()=>{})).doc;
}
const image={largeur:1,hauteur:1,pixels:Uint8Array.of(128,128,255)};
for(const cle of ['texture','carteRugosite','carteNormale']){
  const avecImage={...local,[cle]:image};
  const autre={...local,[cle]:{...image,pixels:Uint8Array.of(32,64,96)}};
  const g=lire(exporterGLB([avecImage,{...avecImage},autre],()=>{})).doc;
  assert.deepEqual(g.nodes.map(n=>n.mesh),[0,0,1]);
  assert.equal(g.images.length,2);
}
for(const changement of [{metal:.9},{rough:.8},{rgb:[0,1,2]},{damier:true},{texture:image},{carteRugosite:image},
    {carteNormale:image},{base:{...local.base}},{uv:local.uv.map(u=>u+.25)},{faces:local.faces.slice().reverse()},
    {pos:local.pos.map(v=>v*2)}]){
  const variante=variantes(changement);
  assert.deepEqual(variante.nodes.map(n=>n.mesh),[0,0,1,1]);
  assert.deepEqual(variante.meshes.map(m=>m.primitives[0].material),[0,1]);
  if(changement.carteNormale){
    assert.equal(variante.materials[1].normalTexture.index,0);
    assert.equal(variante.materials[0].normalTexture,undefined);
  }
}
for(const actif of [false,true]){
  const modifie={...copie,pile:[{type:'reseau',axe:'x',valeur:2,actif}]};
  const g=lire(exporterSceneAnimee(scene([base,modifie,{...modifie,id:3}]))).doc;
  assert.deepEqual(g.nodes.map(n=>n.mesh),[0,1,2]);
  assert.equal(g.accessors[g.meshes[1].primitives[0].indices].count,actif?12:6);
}
for(const [changement,erreur] of [
    [{pos:local.pos.map(()=>0)},/triangle dégénéré/],[{faces:local.faces.map(()=>100)},/sommet inexistant/],
    [{uv:local.uv.map(()=>NaN)},/coordonnée UV/],[{texture:{...image,hauteur:0}},/dimensions de texture/]]){
  assert.throws(()=>variantes(changement),erreur);
}
console.log('GLB instances OK, partage local, hiérarchie, piste, variantes, refus et octets historiques.');
