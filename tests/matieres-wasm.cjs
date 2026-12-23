// Les mêmes douze paramètres par instruction traversent la CLI et le pont WASM.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const chemin=process.argv[2]||__dirname+'/../dist/galbe';
const wasm=fs.readFileSync(process.env.GALBE_WASM||__dirname+'/../dist/galbe.wasm');
const js=fs.readFileSync(__dirname+'/../portable/moteur.js','utf8').replace('/*WASM*/',wasm.toString('base64'));
const {motifsRattle,moteurGalbe}=vm.runInThisContext('(()=>{'+js+'\nreturn {motifsRattle,moteurGalbe}})()');
const bloc=v=>[...v,...Array(12-v.length).fill(0)],m=moteurGalbe();
function comparer(w,h,programme){
  const lignes=programme.map(bloc);
  const a=motifsRattle(w,h,new Float64Array(lignes.flat()));
  const b=execFileSync(chemin,['matiere',String(w),String(h)],{
    input:lignes.map(v=>v.join(' ')).join('\n'),maxBuffer:12*1024*1024,timeout:60000});
  assert.equal(a.length,9*w*h);
  assert(Buffer.from(a).equals(b),'Divergence entre Rattle et le pont JavaScript');
  assert.equal(m.err_len(),0);
  return a;
}
const sortie=[8,0,0,0,1,0,0,0,255,255,255];
const plat=comparer(6,5,[[0,.5],sortie]);
const p=[[1,4,0xffffffff],[2,11,5],[3,-5,2,.17,0,.8],[5,1,2],[6,0,.8,.2],[4,2,3,4],[7,1,5],
  [8,5,4,6,3,21,52,89,255,252,205]];
comparer(73,121,p);
comparer(512,512,p);
assert.deepEqual([...plat.slice(0,3)],[188,188,188]);
for(const suite of [[[0,NaN],sortie],[[0,1],[5,0,1],sortie],[[2,1,-1],sortie],[[9,1],sortie],[[0,0],[8,1,0,0,0]]]){
  assert.throws(()=>motifsRattle(8,8,new Float64Array(suite.map(bloc).flat())),/invalide/);
  assert(m.err_len()>0);assert.equal(m.pos_len()+m.idx_len(),0);
}
assert.equal(m.motifs_calculer(2,2,10000000),0);
assert.throws(()=>motifsRattle(2**32+6,5,new Float64Array(24)),/invalides/);
assert.deepEqual(comparer(6,5,[[0,.5],sortie]),plat);
const graphe=require('../examples/Mineral.json').etapes.find(e=>e.action==='cuireMatiere');
const objet={id:1,base:{faces:Uint32Array.of(0,1,2),uv:Float32Array.of(0,0,1,0,0,1)}};
const compiler=vm.runInThisContext('((motifsRattle)=>{'+['texture','matieres'].map(n=>
  fs.readFileSync(__dirname+'/../studio/'+n+'.js','utf8')).join('\n')+'\nreturn cuireMatiere})');
const cuire=compiler((w,h,programme)=>comparer(w,h,Array.from({length:programme.length/12},
  (_,i)=>programme.subarray(12*i,12*i+12))));
const mineral=cuire([objet],objet,graphe,()=>{});
assert.equal(mineral.rapport.octets,2359296);
console.log('Trois programmes et le cadran Minéral identiques en natif et WASM, refus et reprise OK.');
