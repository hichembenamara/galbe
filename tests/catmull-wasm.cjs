const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const binaire=process.argv[2]||__dirname+'/../dist/galbe';
const wasm=fs.readFileSync(process.env.GALBE_WASM||__dirname+'/../dist/galbe.wasm');
const js=fs.readFileSync(__dirname+'/../portable/moteur.js','utf8').replace('/*WASM*/',wasm.toString('base64'));
const {catmullRattle,calculerSurface}=vm.runInThisContext('(()=>{'+js+'\nreturn {catmullRattle,calculerSurface}})()');
const cubeFaces=[[0,2,3],[0,3,1],[4,5,7],[4,7,6],[0,1,5],[0,5,4],
  [2,6,7],[2,7,3],[0,4,6],[0,6,2],[1,3,7],[1,7,5]];
function obj(mesh){
  let out='';
  for(let i=0;i<mesh.pos.length;i+=3)out+=`v ${mesh.pos[i]} ${mesh.pos[i+1]} ${mesh.pos[i+2]}\n`;
  for(let i=0;i<mesh.faces.length;i+=3)out+=`f ${mesh.faces[i]+1} ${mesh.faces[i+1]+1} ${mesh.faces[i+2]+1}\n`;
  return out;
}
function lireObj(texte){
  const pos=[],faces=[];
  for(const line of texte.trimEnd().split('\n')){
    if(line.startsWith('v '))pos.push(...line.slice(2).trim().split(/\s+/).map(Number));
    else if(line.startsWith('f '))faces.push(...line.slice(2).trim().split(/\s+/).map(x=>Number(x.split('/')[0])-1));
  }
  return {pos:Float64Array.from(pos),faces:Uint32Array.from(faces)};
}

const base={pos:Float64Array.from(Array.from({length:8},(_,i)=>[0,1,2].map(k=>2*((i>>k)&1)-1)).flat()),faces:Uint32Array.from(cubeFaces.flat())};
const drapeaux=(pli)=>Uint8Array.from({length:36},(_,i)=>[pli,pli,2,2,pli,pli][i%6]);
function cli(fmt,n,flags,mesh=base,poids,sommets){
  const input=obj(mesh)+(flags?'#cc '+flags.join(' ')+'\n':'')+(poids?'#poidsCC '+poids.join(' ')+'\n':'')+
    (sommets?'#sommetsCC '+sommets.join(' ')+'\n':'');
  return execFileSync(binaire,[fmt,'catmull',String(n)],{input,encoding:'utf8',stdio:'pipe'});
}
function comparer(n,flags,poids,sommets){
  const wasm=catmullRattle(base,flags||new Uint8Array(36),n,poids,sommets);
  const stats=JSON.parse(cli('stats',n,flags,base,poids,sommets)),natif=lireObj(cli('obj',n,flags,base,poids,sommets));
  assert.equal(stats.triangles,(flags?12:18)*4**n);
  assert.deepEqual([stats.sommets,stats.bords,stats.conflits,stats.degeneres,stats.euler],[stats.triangles/2+2,0,0,0,2]);
  assert.deepEqual(wasm.faces,natif.faces);
  assert.equal(wasm.pos.length,natif.pos.length);
  for(let i=0;i<wasm.pos.length;i++)assert(Math.abs(wasm.pos[i]-natif.pos[i])<1e-7);
  return wasm;
}
for(const n of [1,2,3]){
  comparer(n);
  const doux=comparer(n,drapeaux(0)),vif=comparer(n,drapeaux(1));
  for(const w of [0,.25,.4,.5,1]){
    const r=comparer(n,drapeaux(1),Float64Array.from(drapeaux(1),d=>d===1?w:0));
    if(w===0||w===1)assert.deepEqual(r,w?vif:doux);
  }
  assert.deepEqual(vif.pos.slice(0,24),base.pos);
  const sommets=Float64Array.of(1,.15,.25,.5,.75,.9,0,0);
  assert.deepEqual(comparer(n,drapeaux(0),undefined,sommets).pos.slice(0,3),base.pos.slice(0,3));
  comparer(n,drapeaux(1),Float64Array.from(drapeaux(1),d=>d===1?.26:0),sommets);
  assert.deepEqual(comparer(n,drapeaux(0)),doux);
  if(n===1)assert(Math.abs(doux.pos[0]+5/9)<1e-12);
}
const cinq={pos:Float64Array.of(0,0,0,2,0,0,3,2,0,1,3,0,-1,2,0),faces:Uint32Array.of(0,1,2,0,2,3,0,3,4)};
const contour=Uint8Array.of(0,0,3,3,0,3,3,0,0);
for(const n of [1,2,3]){
  const a=catmullRattle(cinq,contour,n),b=lireObj(cli('obj',n,contour,cinq));
  assert.equal(a.faces.length,30*4**(n-1));
  assert.deepEqual(a.faces,b.faces);
  assert.equal(a.pos.length,b.pos.length);
  a.pos.forEach((v,i)=>assert(Math.abs(v-b.pos[i])<1e-7));
}
const plan={...base,pos:base.pos.slice(0,12),faces:base.faces.slice(0,6)};
for(const [mesh,flags,n] of [[cinq,contour.slice().fill(2,2,4),1],[cinq,contour.slice().fill(0,3,4),1],[base,[],1],[base,[...drapeaux(0),0],1],[base,drapeaux(0),0],[base,drapeaux(0),4],
  [base,drapeaux(0).fill(3),1],[base,drapeaux(0).fill(1,0,1),1],[base,drapeaux(0).fill(0,2,3),1],
  [base,drapeaux(0).fill(2,0,2),1],[plan,[2,0,0,0,0,0],1]]){
  assert.throws(()=>catmullRattle(mesh,Uint8Array.from(flags),n));
  assert.throws(()=>cli('stats',n,flags,mesh));
}
const valides=Float64Array.from(drapeaux(1),d=>d===1?.4:0);
for(const p of [valides.slice(1),...[NaN,1.1,-.01,.5].map(x=>valides.slice().fill(x,0,1)),valides.slice().fill(.1,2,3)]){
  assert.throws(()=>catmullRattle(base,drapeaux(1),1,p));
  assert.throws(()=>cli('stats',1,drapeaux(1),base,p));
}
for(const s of [new Float64Array(9),new Float64Array(7),...[1.1,-.01,NaN,Infinity].map(v=>new Float64Array(8).fill(v))]){
  assert.throws(()=>catmullRattle(base,drapeaux(0),1,undefined,s));
  assert.throws(()=>cli('stats',1,drapeaux(0),base,undefined,s));
}
comparer(1,drapeaux(0));
const pli={pos:Float64Array.of(0,0,0,3,0,0,.2,2,1,2.7,-1,3),faces:Uint32Array.of(0,1,2,1,0,3)};
const coque=calculerSurface(pli,null,'solidifier',1,.4,1);
const cible=lireObj(execFileSync(binaire,['obj','solidifier','1','.4','constant'],{input:obj(pli),encoding:'utf8'}));
assert.deepEqual(coque.faces,cible.faces);
assert.equal(coque.pos.length,cible.pos.length);
coque.pos.forEach((v,i)=>assert(Math.abs(v-cible.pos[i])<1e-7));
assert.throws(()=>calculerSurface(pli,null,'solidifier',1,0,2));
console.log('Catmull-Clark natif et Wasm, trois niveaux, plis, triangles, indices et refus OK.');
