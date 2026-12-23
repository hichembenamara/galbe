const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const binaire=process.argv[2]||__dirname+'/../dist/galbe';
const wasm=fs.readFileSync(process.env.GALBE_WASM||__dirname+'/../dist/galbe.wasm');
const js=fs.readFileSync(__dirname+'/../portable/moteur.js','utf8').replace('/*WASM*/',wasm.toString('base64'));
const projeter=vm.runInThisContext('(()=>{'+js+'\nreturn projectionRattle})()');
const triangle=pos=>({pos:new Float64Array(pos),faces:new Uint32Array([0,1,2])});
const cible=triangle([1,1,2, 2,-2,0, -3,-4,0]),source=triangle([0,0,0, 4,0,0, 0,4,0]);
const obj=({pos})=>[0,3,6].map(i=>'v '+pos.slice(i,i+3).join(' ')).join('\n')+'\nf 1 2 3\n';
const natif=(a,b)=>JSON.parse(execFileSync(binaire,['stats','projection'],{input:obj(a)+'---\n'+obj(b)}));
const attendu=[0,.5,.25,.25,2, 0,.5,.5,0,2, 0,1,0,0,5];
const r=projeter(cible,source);
assert.deepEqual([...r],attendu);
assert.deepEqual(natif(cible,source),attendu);
const retour=natif(source,cible);
projeter(source,cible).forEach((v,i)=>assert(Math.abs(v-retour[i])<1e-10));
assert.throws(()=>projeter(source,triangle(Array(9).fill(0))));
assert.throws(()=>projeter(source,null));
assert.deepEqual([...r],attendu);
assert.deepEqual([...projeter(cible,source)],attendu);
const lancer=vm.runInThisContext('(()=>{'+js+'\nreturn projeterRayonsRattle})()');
const origines=new Float64Array([1,1,2,2,2,-1,1,1,4,0,0,0,3,3,0]);
const axes=new Float64Array([0,0,1,0,0,1,0,0,1,0,0,1,0,0,1]);
const donnees=obj(source)+'---\n1 1 2 0 0 1\n2 2 -1 0 0 1\n1 1 4 0 0 1\n0 0 0 0 0 1\n3 3 0 0 0 1\n';
const oracle=[0,.5,.25,.25,-2, 0,0,.5,.5,1, -1,0,0,0,0, 0,1,0,0,0, -1,0,0,0,0];
const egal=v=>assert.deepEqual(Array.from(v,x=>x+0),oracle);
egal(JSON.parse(execFileSync(binaire,['stats','rayons','2'],{input:donnees})));
for(const param of [[origines,axes,0],[origines,axes,NaN],[origines,axes.slice(3),2],
  [origines,new Float64Array(15),2],[origines.map(()=>Infinity),axes,2]]){
  assert.throws(()=>lancer(source,...param));
}
egal(lancer(source,origines,axes,2));
const abri={pos:new Float64Array([-4,-4,0,4,-4,0,0,4,0,-4,-4,.5,4,-4,.5,0,4,.5]),faces:new Uint32Array([0,1,2,3,5,4])};
const input=Array.from({length:6},(_,i)=>'v '+abri.pos.slice(3*i,3*i+3).join(' ')).join('\n')+
  '\nf 1 2 3\nf 4 6 5\n---\n0 0 0.1 0 0 1\n';
const ao=(rayonMm,echantillons)=>Array.from(lancer(abri,new Float64Array([0,0,.1]),axes.slice(0,3),.2,{rayonMm,echantillons}));
for(const n of [4,16,64]){
  assert.deepEqual(ao(1,n),[0,.25,.25,.5,-.1,.25]);
  assert.deepEqual(ao(1,n),JSON.parse(execFileSync(binaire,['stats','occlusion','.2','1',String(n)],{input})));
  assert.equal(ao(.4,n)[5],1);
}
for(const args of [[1,NaN],[1,1],[1,4.2],[1,70],[0,16],[1e7,16]])assert.throws(()=>ao(...args));
egal(lancer(source,origines,axes,2));
console.log('Occlusion, horizon analytique, rejets et reprise en natif/Wasm OK.');
console.log('Projection, rayons avant et arrière, bornes, parité natif/Wasm et réutilisation OK.');
