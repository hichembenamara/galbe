const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const contexte={
  instantsMouvement:o=>o.mouvement?[0,.017,1]:[0],
  evaluerCanaux(o,t){
    return {os:[[t*90,0,0]],formes:o.formes?.map((f,i)=>o.mouvement?(i?t:1-t):f.poids)};
  },
  evaluerOs(rig,t,angles){
    const a=angles?angles[0][0]*Math.PI/360:0;
    return {poses:[{q:[Math.sin(a),0,0,Math.cos(a)]}]};
  }
};
vm.runInNewContext(fs.readFileSync(__dirname+'/../studio/glb.js','utf8'),contexte);
const rig={os:[{nom:'Os',parent:-1,tete:[0,0,0],cles:[]}],ik:[],
  indices:new Uint8Array(16),poids:Float32Array.of(1,0,0,0,1,0,0,0,1,0,0,0,1,0,0,0)};
const nu={nom:'Carré',base:{},pile:[],pos:Float64Array.of(0,0,0,1000,0,0,1000,1000,0,0,1000,0),
  faces:Uint32Array.of(0,1,2,0,2,3),uv:Float32Array.of(0,0,1,0,1,1,.25,.25,1,1,0,1),
  rgb:[100,100,100],metal:0,rough:.4};
const formes=[
  {nom:'Translation',indices:Uint32Array.of(3,0,2,1),delta:Float64Array.from(Array(4).fill([100,200,-50]).flat()),poids:.25},
  {nom:'Pli',indices:Uint32Array.of(3),delta:Float64Array.of(0,0,2000),poids:.5}
];
const o={...nu,formes,mouvement:{}};
function lire(objets,hierarchie=()=>{}){
  const glb=contexte.exporterGLB(objets,hierarchie),b=Buffer.from(glb),n=b.readUInt32LE(12);
  const doc=JSON.parse(b.toString('ascii',20,20+n));
  function acces(id){
    const a=doc.accessors[id],v=doc.bufferViews[a.bufferView],debut=28+n+v.byteOffset;
    if(a.componentType===5123)return Array.from({length:a.count},(_,i)=>b.readUInt16LE(debut+2*i));
    assert.equal(a.componentType,5126);
    return Array.from({length:v.byteLength/4},(_,i)=>b.readFloatLE(debut+4*i));
  }
  return {glb,doc,acces};
}
function proches(valeurs,reference){
  assert.equal(valeurs.length,reference.length);
  valeurs.forEach((v,i)=>assert.ok(Math.abs(v-reference[i])<1e-6,`${v} au lieu de ${reference[i]}`));
}

const {glb,doc,acces}=lire([o,{...o,squelette:rig},o]);
assert.equal(doc.meshes.length,3);
for(const [i,m] of doc.meshes.entries()){
  assert.deepEqual(m.extras.targetNames,['Translation','Pli']);
  assert.equal(m.weights,undefined);
  const p=m.primitives[0], attr=p.attributes, ids=acces(p.indices);
  const repos=acces(attr.POSITION),dn=acces(p.targets[1].NORMAL),dp=acces(p.targets[1].POSITION);
  const translation=acces(p.targets[0].POSITION),norm=acces(attr.NORMAL),uv=acces(attr.TEXCOORD_0);
  // Même UV au sommet 2, mais le pli transforme la diagonale en arête vive.
  assert.notEqual(ids[2],ids[4]);
  assert.equal(doc.accessors[attr.POSITION].count,6);
  for(const [coin,s] of nu.faces.entries()){
    const n=ids[coin],d=3*n,pos=Array.from(nu.pos.subarray(3*s,3*s+3));
    proches(repos.slice(d,d+3),[pos[0]/1000,pos[2]/1000,-pos[1]/1000]);
    proches(uv.slice(2*n,2*n+2),[nu.uv[2*coin],1-nu.uv[2*coin+1]]);
    proches(translation.slice(d,d+3),[.1,-.05,-.2]);
    proches(dp.slice(d,d+3),s===3?[0,2,0]:[0,0,0]);
    proches(norm.slice(d,d+3).map((v,k)=>v+dn[d+k]),coin<3?[0,1,0]:[2/3,1/3,2/3]);
  }
  assert.ok(acces(p.targets[0].NORMAL).every(v=>v===0));
  for(const champ of ['min','max'])assert.deepEqual(doc.accessors[p.targets[0].POSITION][champ],[.1,-.05,-.2].map(Math.fround));
  assert.deepEqual(doc.accessors[p.targets[1].POSITION].min,[0,0,0]);
  assert.deepEqual(doc.accessors[p.targets[1].POSITION].max,[0,2,0]);

  const porteur=doc.nodes.findIndex(n=>n.mesh===i),animation=doc.animations[0];
  const piste=animation.channels.find(c=>c.target.path==='weights'&&c.target.node===porteur);
  const sampler=animation.samplers[piste.sampler];
  assert.deepEqual(doc.nodes[porteur].weights,[1,0]);
  assert.deepEqual(acces(sampler.input),[0,Math.fround(.017),1]);
  proches(acces(sampler.output),[1,0,.983,.017,0,1]);
  assert.equal(doc.accessors[sampler.output].type,'SCALAR');
  assert.equal(doc.accessors[sampler.output].count,6);
  if(i===1){
    assert.notEqual(porteur,1);
    assert.equal(doc.nodes[porteur].skin,0);
    assert.equal(doc.nodes[1].weights,undefined);
    assert.ok(attr.JOINTS_0!==undefined&&attr.WEIGHTS_0!==undefined);
    const os=doc.skins[0].joints[0];
    const canal=animation.channels.find(c=>c.target.node===os&&c.target.path==='rotation');
    const rotation=acces(animation.samplers[canal.sampler].output);
    proches(rotation.slice(-4),[Math.SQRT1_2,0,0,Math.SQRT1_2]);
  }
}
const constante=lire([{...nu,formes:[formes[0]]}]);
assert.equal(constante.doc.animations,undefined);
assert.deepEqual(constante.doc.nodes[0].weights,[.25]);
assert.equal(constante.doc.accessors[constante.doc.meshes[0].primitives[0].attributes.POSITION].count,5);
const osSeul=lire([{...nu,mouvement:{},squelette:rig}]).doc;
assert.deepEqual(osSeul.animations[0].channels.map(c=>c.target.path),['rotation']);
assert.deepEqual(lire([o],null).glb,lire([nu],null).glb);
const pliee=lire([{...nu,formes:[{...formes[1],delta:Float64Array.of(0,-1000,0)}]}]);
assert.ok(pliee.acces(pliee.doc.meshes[0].primitives[0].targets[0].NORMAL).every(Number.isFinite));
for(const f of [
  {...formes[1],indices:Uint32Array.of(4)}, {...formes[1],poids:NaN}, {...formes[1],delta:Float64Array.of(0,NaN,0)},
  {...formes[1],indices:Uint32Array.of(0,0),delta:new Float64Array(6)}
])assert.throws(()=>lire([{...nu,formes:[f]}]),/forme/);
assert.throws(()=>lire([{...nu,uv:undefined,formes:Array(8).fill(formes[0]),faces:new Uint32Array(360000)}]),/64 Mio/);
if(process.env.VALIDER_GLB){
  require('gltf-validator').validateBytes(glb).then(r=>{
    assert.equal(r.issues.numErrors,0,JSON.stringify(r.issues));
    assert.equal(r.issues.numWarnings,0,JSON.stringify(r.issues));
  });
}
