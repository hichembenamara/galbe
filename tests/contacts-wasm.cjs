const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const binaire=process.argv[2]||__dirname+'/../dist/galbe';
const wasm=fs.readFileSync(process.env.GALBE_WASM||__dirname+'/../dist/galbe.wasm');
const js=fs.readFileSync(__dirname+'/../portable/moteur.js','utf8').replace('/*WASM*/',wasm.toString('base64'));
const {contactRattle}=vm.runInThisContext('(()=>{'+js+'\nreturn {contactRattle}})()');
const faces=[[0,2,3],[0,3,1],[4,5,7],[4,7,6],[0,1,5],[0,5,4],
  [2,6,7],[2,7,3],[0,4,6],[0,6,2],[1,3,7],[1,7,5]];
function cube(lo,size){
  const pos=Array.from({length:8},(_,i)=>[0,1,2].map(k=>lo[k]+size*((i>>k)&1)));
  return {pos:new Float64Array(pos.flat()),faces:new Uint32Array(faces.flat())};
}
function triangle(pos){return {pos:new Float64Array(pos.flat()),faces:new Uint32Array([0,1,2])};}
function obj(mesh){
  let out='';
  for(let i=0;i<mesh.pos.length;i+=3)out+=`v ${mesh.pos[i]} ${mesh.pos[i+1]} ${mesh.pos[i+2]}\n`;
  for(let i=0;i<mesh.faces.length;i+=3)out+=`f ${mesh.faces[i]+1} ${mesh.faces[i+1]+1} ${mesh.faces[i+2]+1}\n`;
  return out;
}
function comparer(a,b,marge,inclusion){
  const entree=obj(a)+'---\n'+obj(b);
  const cli=JSON.parse(execFileSync(binaire,['stats','contact',String(marge),inclusion?'1':'0'],{input:entree,encoding:'utf8'}));
  const wasm=contactRattle(a,b,marge,inclusion);
  assert.deepEqual(wasm,cli);
  assert(Number.isFinite(wasm.distanceMm));
  assert(wasm.faces[0]>=0&&wasm.faces[0]<a.faces.length/3);
  assert(wasm.faces[1]>=0&&wasm.faces[1]<b.faces.length/3);
  return wasm;
}
const a=cube([0,0,0],2);
assert.equal(comparer(a,cube([2,0,0],2),0,true).etat,'contact');
assert.equal(comparer(a,cube([2.5,0,0],2),.5,true).etat,'contact');
const axial=comparer(a,cube([2.5,0,0],2),0,true);
assert.equal(axial.etat,'separe');assert.equal(axial.distanceMm,0.5);
const oblique=comparer(a,cube([3,3,0],2),0,true);
assert.equal(oblique.etat,'separe');assert(Math.abs(oblique.distanceMm-Math.SQRT2)<1e-12);
assert.equal(comparer(a,cube([1,0,0],2),0,true).etat,'croisement');
assert.equal(comparer(cube([0.25,0.25,0.25],0.5),a,0,true).etat,'inclusion');
const ouvert=triangle([[0,0,0],[4,0,0],[0,4,0]]);
assert.equal(comparer(ouvert,triangle([[1,1,-1],[1,1,1],[3,1,1]]),0,false).etat,'croisement');
assert.throws(()=>contactRattle(a,cube([3,0,0],2),-1,false));
assert.throws(()=>contactRattle(a,cube([3,0,0],2),0,1));
assert.equal(comparer(a,cube([2.5,0,0],2),0,true).etat,'separe');
assert.throws(()=>execFileSync(binaire,['stats','contact','0','2'],{input:obj(a)+'---\n'+obj(a),stdio:'pipe'}));
console.log('Contacts séparés (axial et oblique), croisés, inclus et ouverts : CLI/WASM identiques; refus et appels suivants vérifiés.');
