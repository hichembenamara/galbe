const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const contexte={
  evaluerOs(rig,t){
    const signe=t>.5?-1:1;
    return {poses:[{q:[0,0,0,1]},{q:[0,signe*Math.sin(t),0,signe*Math.cos(t)]}]};
  }
};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../studio/glb.js'),'utf8'),contexte);
const rig={os:[
  {nom:'A',parent:-1,tete:[10,20,30],cles:[]},
  {nom:'B',parent:0,tete:[10,40,30],cles:[]}
],ik:[{cibles:[{t:.017},{t:1}]}],
indices:Uint8Array.of(0,1,0,0,1,0,0,0,0,0,0,0,0,0,0,0),
poids:Float32Array.of(.25,.75,0,0,1,0,0,0,1,0,0,0,1,0,0,0)};
const o={nom:'Objet',base:{},pile:[],pos:Float64Array.of(0,0,0,1,0,0,1,1,0,0,1,0),
  faces:Uint32Array.of(0,1,2,0,2,3),uv:Float32Array.of(0,0,1,0,1,1,.25,.25,1,1,0,1),
  rgb:[1,2,3],rough:.5,metal:0,squelette:rig};
const glb=contexte.exporterGLB([o,o],doc=>{
  doc.nodes[0].translation=[1,2,3];
  doc.nodes[0].children=[1];
  doc.scenes[0].nodes=[0];
});
const buf=Buffer.from(glb), taille=buf.readUInt32LE(12), doc=JSON.parse(buf.toString('utf8',20,20+taille));
function lire(id){
  const a=doc.accessors[id], v=doc.bufferViews[a.bufferView], debut=28+taille+v.byteOffset;
  return Array.from({length:v.byteLength/(a.componentType===5121?1:4)},(_,k)=>
    a.componentType===5121?buf[debut+k]:buf.readFloatLE(debut+4*k));
}
assert.equal(doc.meshes.length,2);
assert.equal(doc.skins.length,2);
assert.equal(doc.scenes[0].nodes.length,3);
assert.deepEqual(doc.nodes[0].translation,[1,2,3]);
assert.equal(doc.nodes[0].mesh,undefined);
for(const [i,skin] of doc.skins.entries()){
  const [a,b]=skin.joints;
  assert.ok(doc.nodes[i].children.includes(a));
  assert.deepEqual(doc.nodes[a].children,[b]);
  assert.deepEqual(doc.nodes[b].translation,[0,0,-.02]);
  const mesh=doc.nodes[doc.scenes[0].nodes[i+1]];
  assert.deepEqual(mesh,{name:'Objet',mesh:i,skin:i});
  const m=lire(skin.inverseBindMatrices);
  assert.deepEqual(m.slice(28,32),[-.01,-.03,.04,1].map(Math.fround));
  const attr=doc.meshes[i].primitives[0].attributes;
  assert.equal(doc.accessors[attr.POSITION].count,5);
  for(const [k,id] of [['indices',attr.JOINTS_0],['poids',attr.WEIGHTS_0]]){
    assert.deepEqual(lire(id),[0,1,2,0,3].flatMap(j=>Array.from(rig[k].subarray(4*j,4*j+4))));
  }
  const anim=doc.animations[0], canal=anim.channels.find(c=>c.target.node===b);
  assert.equal(canal.target.path,'rotation');
  const piste=anim.samplers[canal.sampler], temps=lire(piste.input), valeurs=lire(piste.output);
  assert.equal(temps.length,32);
  assert.equal(temps[1],Math.fround(.017));
  temps.forEach((t,k)=>{
    assert.ok(Math.abs(valeurs[k*4+2]+Math.sin(t))<1e-6);
    assert.ok(Math.abs(valeurs[k*4+3]-Math.cos(t))<1e-6);
  });
}
if(process.env.VALIDER_GLB){
  require('gltf-validator').validateBytes(glb).then(r=>assert.equal(r.issues.numErrors,0,JSON.stringify(r.issues)));
}

// Deux tours entre deux images de 30 Hz doivent survivre à la conversion en quaternions.
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../studio/ossements.js'),'utf8'),contexte);
const cles=[{t:0,r:[0,0,0]},{t:.02,r:[720,0,0]}];
const os=rig.os.map((b,i)=>({...b,queue:[10,60,30],cles:i?cles:[]}));
const rapide={...o,squelette:{...rig,os,ik:[]}};
const rendu=()=>Buffer.from(contexte.exporterGLB([rapide],()=>{}));
const tours=rendu(),tailleTours=tours.readUInt32LE(12);
const documentTours=JSON.parse(tours.toString('utf8',20,20+tailleTours));
const pisteTours=documentTours.accessors[documentTours.animations[0].samplers[0].output];
assert.equal(pisteTours.count,13);
const depart=28+tailleTours+documentTours.bufferViews[pisteTours.bufferView].byteOffset;
for(let i=0;i<13;i++)assert.ok(Math.abs(tours.readFloatLE(depart+16*i)-Math.sin(i*Math.PI/6))<1e-6);
cles[0].t=1;cles[1].t=1.0000002;
assert.throws(rendu,/trop rapide/);
