const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');

const read = file => readFileSync(join(__dirname,'..',file));
const source = read('portable/moteur.js').toString()
  .replace('/*WASM*/',read('dist/galbe.wasm').toString('base64'));
const peau = vm.runInNewContext(source+'\npeauGalbe', {atob,TextDecoder,TextEncoder});
const points = [[0,0,0],[1,1,0],[0,2,1]];
const pos = Float64Array.from(points.flat());
const bone = x => ({tete:[x,0,0],queue:[x,1,0],rayon:1});
const identity = [1,0,0,0,0,1,0,0,0,0,1,0];
const rotation = [0,-1,0,2,1,0,0,3,0,0,1,4];

function close(actual,expected,tolerance) {
  assert.equal(actual.length,expected.length);
  actual.forEach((v,i)=>assert(Math.abs(v-expected[i])<=tolerance,`indice ${i} : ${v} contre ${expected[i]}`));
}

function check(os,matrices,expected) {
  const rig = {os,exposant:2};
  Object.assign(rig,peau(pos,rig));
  close(peau(pos,rig,matrices.flat()),expected,1e-8);
  if(process.argv[2]) {
    const input = [...points.map(p=>'v '+p.join(' ')),'f 1 2 3','---',
      ...os.map((b,i)=>[...b.tete,...b.queue,b.rayon,...matrices[i]].join(' '))].join('\n');
    const obj = execFileSync(process.argv[2],['obj','deformer','2'],{input,encoding:'utf8'});
    const lines = obj.trimEnd().split('\n').slice(1);
    assert.equal(lines.pop(),'f 1 2 3');
    close(lines.flatMap(l=>l.split(' ').slice(1).map(Number)),expected,1e-8);
  }
  return rig;
}

const one = check([bone(0)],[rotation],[2,3,4,1,4,4,0,3,5]);
close(one.poids,[1,0,0,0,1,0,0,0,1,0,0,0],0);
const far = [...identity];
far[3] = 999999;
check([bone(0)],[far],points.flatMap(([x,y,z])=>[x+999999,y,z]));
far[3]++;
assert.throws(()=>peau(pos,one,far),/hors limites/);

// Distances aux deux segments verticaux, y compris au-delà de leur queue.
const os = [bone(-1),bone(1)];
const weights = points.map(([x,y,z])=>{
  const raw = os.map(b=>(1+Math.hypot(x-b.tete[0],Math.max(0,y-1),z))**-2);
  return raw.map(w=>Math.fround(w/(raw[0]+raw[1])));
});
const expected = points.flatMap(([x,y,z],i)=>{
  const [a,b] = weights[i];
  return [x, y, z].map((v,j)=>(a*v+b*[2-y,3+x,4+z][j])/(a+b));
});
const mixed = check(os,[identity,rotation],expected);
weights.forEach((w,i)=>{
  const order = w[0]>=w[1]?[0,1]:[1,0];
  close(mixed.indices.slice(i*4,i*4+4),[...order,0,0],0);
  close(mixed.poids.slice(i*4,i*4+4),[...order.map(j=>w[j]),0,0],1e-7);
});
const five = peau(pos,{os:Array.from({length:5},()=>bone(0)),exposant:16});
close(five.indices.slice(0,4),[0,1,2,3],0);
close(five.poids.slice(0,4),[.25,.25,.25,.25],0);
close(pos,points.flat(),0);
console.log('Enveloppes, rotation, poses extrêmes et mélange vérifiés'+(process.argv[2]?' en WASM et CLI.':' en WASM.'));
