const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['rendu','animation','modificateurs','operations','uv','scene','elements','boucles','catmull'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});
const wasm=fs.readFileSync(process.env.GALBE_WASM||__dirname+'/../dist/galbe.wasm');
vm.runInThisContext(fs.readFileSync(__dirname+'/../portable/moteur.js','utf8').replace('/*WASM*/',wasm.toString('base64')));

const plan=projeterUV(primitiveScene('plan'),'xy'),diag=topologieElements(plan).coins[2];
plan.coutures[2]=plan.coutures[3]=1;
for(let i=6;i<12;i+=2)plan.uv[i]+=2;
const cc={type:'catmullClark',valeur:1,actif:true,axe:'z',plis:[diag],attendu:0};
const coque={type:'solidifier',valeur:2,actif:true,axe:'z',decalage:-.5};
const original=structuredClone(plan);
for(const valeur of [1,2,3]){
  const ref=subdiviserCatmull(plan,valeur,[diag],0).base;
  const r=appliquerPile(plan,[{...cc,valeur}]);
  assert.deepEqual(r,ref);assert.equal(ilotsUV(r).nombre,2);
}
const r=appliquerPile(plan,[coque]),ref=calculerSurface(plan,null,'solidifier',2,-.5);
assert.deepEqual(r.faces,ref.faces);assert.deepEqual(r.pos,ref.pos);
assert.equal(r.faces.length/3,12);assert.equal(r.pos.length/3,8);
for(let i=2;i<r.pos.length;i+=3)assert.equal(r.pos[i],i<plan.pos.length ? .5 : -1.5);
verifierCoutures(r);
const ilots=ilotsUV(r);
assert.equal(ilots.aplatis,0);assert.equal(ilots.nombre,8);
for(let t=0;t<2;t++)for(let k=0;k<6;k++){
  const c=6*t+k,source=3*t+[0,1,2,0,2,1][k];
  assert.deepEqual(r.uv.slice(2*c,2*c+2),plan.uv.slice(2*source,2*source+2));
  assert.equal(r.coutures[c],1);
}
for(let c=12;c<r.faces.length;c+=6){
  assert.deepEqual([...r.coutures.slice(c,c+6)],[1,1,0,0,1,1]);
  assert.equal(ilots.ids[c/3],ilots.ids[c/3+1]);
}
const lisse={type:'lisser',valeur:1,actif:true,axe:'z'};
const defaut={type:'catmullClark',valeur:1,actif:true,axe:'z'};
const sansCarte=primitiveScene('plan');
assert.deepEqual(appliquerPile(sansCarte,[defaut]),subdiviserCatmull(sansCarte,1,[]).base);
assert.deepEqual(appliquerPile(plan,[cc,coque,lisse]),appliquerPile(appliquerPile(plan,[cc]),[coque,lisse]));
assert.deepEqual(appliquerPile(plan,[coque,defaut]),subdiviserCatmull(r,1,[]).base);
const centree=appliquerPile(sansCarte,[{...coque,decalage:undefined}]);
assert.deepEqual(Object.keys(centree),['pos','faces']);
assert.deepEqual(centree.pos,calculerSurface(sansCarte,null,'solidifier',2,0).pos);
const cube=projeterUV(primitiveScene('cube'),'boite');
const ferme=appliquerPile(cube,[coque]);verifierCoutures(ferme);
assert.equal(ilotsUV(ferme).nombre,2*ilotsUV(cube).nombre);

for(const modif of [{...cc,valeur:1.5},{...cc,valeur:4},{...cc,axe:'x'},{...cc,plis:[2,2]},
  {...cc,plis:[-1]},{...cc,plis:[2.5]},{...cc,plis:null},{...cc,attendu:-1},{...cc,attendu:null},
  {...coque,axe:'y'},{...coque,valeur:0},{...coque,valeur:Infinity},{...coque,valeur:'2'},
  {...coque,decalage:1.1},{...coque,decalage:null},{...coque,decalage:'0'}])
  for(const actif of [false,true])assert.throws(()=>appliquerPile(plan,[{...modif,actif}]),/Modificateur 1/);
assert.throws(()=>appliquerPile(plan,[{...cc,attendu:1}]),/attendus/);
assert.throws(()=>appliquerPile(plan,[{...cc,plis:[5]}]),/pli/);
assert.throws(()=>appliquerPile(plan,[coque,...Array(4).fill({type:'reseau',actif:true,axe:'x',valeur:12})]),/Modificateur 5.*limite/);
assert.deepEqual(appliquerPile(plan,[{...coque,actif:false},{...cc,actif:false}]),original);
assert.deepEqual(plan,original);
console.log('Pile Catmull-Clark et Solidifier : géométrie Rattle, ordre, îlots UV, coutures et refus OK.');
