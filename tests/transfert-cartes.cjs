const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['scene','elements','uv','attributs','cartes-uv','modificateurs','attributs-pile','operations','propagation','pont'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});

function cartes(base){
  const topo=topologieElements(base),projection=projeterUV(base,'xy');
  const patron=couturesAretesUV(projection,topo,[topo.coins[2]],true);
  patron.uv=patron.uv.map((x,i)=>x+Math.sin(i+1));
  const {objet}=gererCarteUV(objetScene(1,'Test',patron),{action:'memoriserUV',objet:1,nom:'patron'},()=>{});
  const active=couturesAretesUV(projection,topo,[topo.coins[0]],true);
  return {patron,base:{...active,attributs:objet.base.attributs}};
}
function verifier(avecCarte,attendu){
  const {objet}=gererCarteUV(objetScene(1,'Test',avecCarte),{action:'activerUV',objet:1,nom:'patron'},()=>{});
  assert.deepEqual(objet.base.uv,attendu.uv);
  assert.deepEqual(objet.base.coutures,attendu.coutures);
  assert.notDeepEqual(avecCarte.uv,attendu.uv);
}
const plan=cartes(primitiveScene('plan')),initial=structuredClone(plan);
const mod=(type,valeur)=>({type,valeur,actif:true,axe:'x'});
for(const pile of [[mod('subdiviser',1)],[mod('miroir',0)],[mod('reseau',3)],[mod('miroir',0),mod('subdiviser',2)]]){
  verifier(realiserBaseScene({...objetScene(1,'Test',plan.base),pile}),appliquerPile(plan.patron,pile));
}
for(const operation of ['inverser','extruder','supprimer']){
  const r=editerFaces(plan.base,[0],operation,3);
  verifier(conserverEpinglesUV(plan.base,baseScene(r),r.correspondance),editerFaces(plan.patron,[0],operation,3));
}
const cube=primitiveScene('cube'),bouchons=cartes({...cube,faces:cube.faces.slice(0,12)});
const {coins}=topologieElements(bouchons.base),bords=[coins[0],coins[6]];
const pont=relierBoucles(bouchons.base,bords,2).base;
const garder=(n,total)=>Int32Array.from({length:total},(_,i)=>i<n?i:-1);
const correspondance={sommets:garder(8,pont.pos.length/3),coins:garder(12,pont.faces.length)};
verifier(conserverEpinglesUV(bouchons.base,pont,correspondance),relierBoucles(bouchons.patron,bords,2).base);

const sansUV={...plan.base,uv:undefined,coutures:undefined},r=editerFaces(sansUV,[0],'extruder',2);
assert.throws(()=>conserverEpinglesUV(sansUV,baseScene(r),r.correspondance),/transfert UV fiable/);
assert.deepEqual(plan,initial);
console.log('Transfert des cartes UV vérifié sur subdivision, miroir, réseau, inversion, extrusion, suppression et pont.');
