const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');

const read = file => readFileSync(join(__dirname,'..',file));
const source = read('portable/moteur.js').toString()
  .replace('/*WASM*/',read('dist/galbe.wasm').toString('base64'));
const formesGalbe = vm.runInNewContext(source+'\nformesGalbe',{atob,TextDecoder,TextEncoder});
const forme = (nom,ids,delta) => ({nom,indices:Uint32Array.from(ids),delta:Float64Array.from(delta),poids:0});
const pos = Float64Array.of(1e6,0,0,1,2,3,4,5,6);
const a = forme('Plier',[1,0],[2,4,6,4,0,0]);
const b = forme('Lever',[0,1],[-2,0,0,1,-2,3]);
const formes = [a,b], poids = [.5,1];
const avant = structuredClone({pos,formes,poids});
const resultat = formesGalbe(pos,formes,poids);
assert.equal(Object.prototype.toString.call(resultat),'[object Float64Array]');
assert.deepEqual([...resultat],[1e6,0,0,3,2,9,4,5,6]);
resultat[0]=42;
assert.deepEqual({pos,formes,poids},avant);
assert.deepEqual([...formesGalbe(pos,formes,[0,0])],[...pos]);

for(const f of [forme('Doublon',[1,1],[0,0,0,0,0,0]),forme('Indice',[3],[0,0,0]),
    forme('Infini',[0],[Infinity,0,0]),forme('Grand',[0],[1e6+1,0,0]),
    forme('Longueur',[1],[1]),forme('Vide',[],[]),{...a,poids:-1},{...a,nom:'  '},
    {...a,indices:new Int32Array(2)},{...a,delta:new Float32Array(6)}]){
  assert.throws(()=>formesGalbe(pos,[f],[0]));
}
for(const w of [[],[NaN],[1.01],['1'],Float64Array.of(1)])assert.throws(()=>formesGalbe(pos,[a],w));
assert.throws(()=>formesGalbe(pos,[a],[1]),/hors limites/);
assert.throws(()=>formesGalbe(pos,[a,a],[0,0]));
assert.throws(()=>formesGalbe(pos,[],[]));
assert.throws(()=>formesGalbe(pos,new Array(9).fill(a),new Array(9).fill(0)));
for(const p of [[],new Float32Array(9),new Float64Array(0),new Float64Array(4),
    new Float64Array(900003),Float64Array.of(Infinity,0,0)])
  assert.throws(()=>formesGalbe(p,[b],[0]));
const petites = Array.from({length:8},(_,i)=>forme('Petite '+i,[0],[2e-11,0,0]));
assert.equal(formesGalbe(Float64Array.of(999999,0,0),petites,Array(8).fill(1))[0],999999+8*2e-11);
const grand = new Float64Array(900000);
const dernier = forme('Dernier',[299999],[2,3,4]);
assert.deepEqual([...formesGalbe(grand,[dernier],[.25]).slice(-3)],[.5,.75,1]);
console.log('Formes relatives WASM, bornes, compensations et conservation des entrées vérifiées.');
