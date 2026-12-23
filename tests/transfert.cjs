const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const lire=nom=>fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8');
const {editerFaces,primitiveScene}=vm.runInNewContext(lire('operations')+'\n'+lire('scene')+'\n({editerFaces,primitiveScene})');
const indices=n=>Array.from({length:n},(_,i)=>i);
const parCoin=mesh=>({
  ...mesh, attributs:[],
  uv:Float32Array.from(indices(2*mesh.faces.length)),
  coutures:new Uint8Array(mesh.faces.length)
});
const cube=parCoin(primitiveScene('cube'));
const plan=parCoin({
  pos:Float64Array.of(-1,-1,0, 1,-1,0, 1,1,0, -1,1,0, 0,0,0),
  faces:Uint32Array.of(0,1,4, 1,2,4, 2,3,4, 3,0,4)
});
const avant=JSON.stringify([cube,plan]);

function verifier(mesh,r,sommets,coins){
  const c=r.correspondance;
  for(const [nom,attendu] of Object.entries({sommets,coins})){
    assert.equal(Object.prototype.toString.call(c[nom]),'[object Int32Array]');
    assert.deepEqual([...c[nom]],attendu);
  }
  assert.equal(sommets.length,r.pos.length/3);
  assert.equal(coins.length,r.faces.length);
  for(const [i,source] of coins.entries()) if(source!==-1){
    assert.equal(sommets[r.faces[i]],mesh.faces[source]);
    assert.deepEqual([...r.uv.subarray(2*i,2*i+2)],[...mesh.uv.subarray(2*source,2*source+2)]);
  }
}

for(const [mesh,selection,doubles] of [[cube,[2,3],[4,5,6,7]],[plan,indices(4),[0,1,2,3]]]){
  const r=editerFaces(mesh,selection,'extruder',2);
  verifier(mesh,r,[...indices(mesh.pos.length/3),...doubles],[...indices(mesh.faces.length),...Array(24).fill(-1)]);
  const uvMur=[0,0,1,0,1,1,0,0,1,1,0,1];
  assert.deepEqual([...r.uv.subarray(2*mesh.faces.length)],Array(4).fill(uvMur).flat());
  if(mesh===plan) assert.equal(r.pos[3*4+2],2);
}

const garde=editerFaces(plan,[3,0],'supprimer');
verifier(plan,garde,[1,2,3,4],[3,4,5,6,7,8]);
assert.deepEqual([...garde.pos],[...plan.pos.slice(3)]);
const permutes=indices(cube.faces.length);
permutes.splice(6,3,6,8,7);
verifier(cube,editerFaces(cube,[2,2],'inverser'),indices(8),permutes);
for(const op of ['extruder','supprimer','inverser']){
  verifier(plan,editerFaces(plan,[],op,1),indices(5),indices(12));
  assert.equal(Object.hasOwn(editerFaces({...plan,attributs:undefined},[0],op,1),'correspondance'),false);
}
verifier(plan,editerFaces(plan,[1],'extruder',0),indices(5),indices(12));
for(const op of ['etendre','reduire','liees','coplanaires'])
  assert.equal(Object.hasOwn(editerFaces(cube,[0],op,0),'correspondance'),false);

assert.throws(()=>editerFaces(plan,indices(4),'supprimer'),/toutes les faces/);
assert.throws(()=>editerFaces(cube,indices(12),'extruder',1),/Normale moyenne nulle/);
assert.throws(()=>editerFaces(plan,[4],'inverser'),/triangle absent/);
assert.equal(JSON.stringify([cube,plan]),avant);
console.log('Transfert : sources des sommets et des coins, UV et entrées immuables vérifiées.');
