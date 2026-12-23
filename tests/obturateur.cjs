'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['rendu.js','obturateur.cjs'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom,'utf8'),{filename:nom});

for(const images of [1,3]){
  assert.deepEqual(obturateurFilm({},images),{});
  assert.deepEqual(obturateurFilm({obturateur:0},images),{});
  assert.deepEqual(obturateurFilm({obturateur:45.5},images),{obturateur:45.5,pasTemporels:4});
  for(const pasTemporels of [2,16]){
    const options=Object.freeze({obturateur:360,pasTemporels});
    assert.deepEqual(obturateurFilm(options,images),options);
  }
}
for(const angle of [null,false,'180',-1,361,NaN,Infinity])
  assert.throws(()=>obturateurFilm({obturateur:angle},2),/obturateur/);
for(const pasTemporels of [null,true,'4',1,17,2.5,NaN,Infinity])
  assert.throws(()=>obturateurFilm({obturateur:90,pasTemporels},2),/pas temporels/);
for(const options of [{pasTemporels:2},{obturateur:0,pasTemporels:4}])
  assert.throws(()=>obturateurFilm(options,1),/angle/);
for(const images of [0,1.5,NaN])
  assert.throws(()=>obturateurFilm({},images),/images/);

const ouvert=obturateurFilm({obturateur:360},3);
assert.deepEqual(instantsFilm(ouvert,0,3),[.0625,.1875,.3125,.4375]);
assert.deepEqual(instantsFilm(ouvert,1,3),[.625,.875,1.125,1.375]);
assert.deepEqual(instantsFilm(ouvert,2,3),[1.5625,1.6875,1.8125,1.9375]);
assert.deepEqual(instantsFilm({obturateur:180,pasTemporels:2},1,3),[.875,1.125]);
assert.deepEqual(instantsFilm(ouvert,0,1),[0]);
assert.deepEqual(instantsFilm({},1,3),[1]);

// Tous les octets sRGB, y compris les couleurs cachées, ressortent intacts d’une pose fixe.
const fixe=Uint8ClampedArray.from({length:256*4},(_,j)=>{
  const i=j>>2;
  return [i,255-i,(i*17)%256,i][j%4];
});
for(const n of [1,2,3,16]){
  const instants=Array.from({length:n},(_,i)=>i),appels=[];
  assert.deepEqual(exposerFilm(instants,t=>{appels.push(t);return fixe}),fixe);
  assert.deepEqual(appels,instants);
}

const a=Uint8ClampedArray.of(0,0,0,255, 255,0,0,64, 250,5,120,128, 9,8,7,0);
const b=Uint8ClampedArray.of(255,255,255,255, 0,255,0,192, 40,255,0,0, 7,8,9,0);
const copieA=a.slice(),copieB=b.slice();
// Noir et blanc : 0,5 linéaire → 188 sRGB. Rouge et vert : poids relatifs 1/4 et 3/4.
const attendu=Uint8ClampedArray.of(188,188,188,255, 137,225,0,128, 250,5,120,64, 0,0,0,0);
assert.deepEqual(exposerFilm([.25,.75],t=>t===.25?a:b),attendu);
assert.deepEqual(a,copieA);
assert.deepEqual(b,copieB);
const tampon=new Uint8ClampedArray(a.length);
assert.deepEqual(exposerFilm([0,1],i=>{tampon.set(i?b:a);return tampon}),attendu);
assert.throws(()=>exposerFilm([],()=>a),/instant/);
assert.throws(()=>exposerFilm([0],()=>new Uint8Array(4)),/RGBA/);
assert.throws(()=>exposerFilm([0,1],i=>i?a.subarray(0,4):a),/RGBA/);
console.log('Obturateur vérifié : options, instants aux bords, identité statique, moyenne linéaire et alpha.');
