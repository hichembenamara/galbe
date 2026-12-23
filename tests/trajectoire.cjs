const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
vm.runInThisContext(fs.readFileSync(__dirname+'/../portable/moteur.js','utf8')
  .replace('/*WASM*/',fs.readFileSync(__dirname+'/../dist/galbe.wasm').toString('base64')));
for(const m of ['rendu','animation','glb','modificateurs','uv','scene','trajectoire'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+m+'.js','utf8'),{filename:m+'.js'});

const objets=[1,2].map(id=>objetScene(id,'Objet '+id,primitiveScene('cube')));
objets[0].p=[100,20,30];objets[0].r=[0,0,90];
objets[1].parent=1;objets[1].r=[15,20,25];objets[1].s=[2,3,4];
const scene={galbeScene:1,actif:2,objets},avant=ecrireScene(scene);
const droite={action:'trajectoire',objet:2,points:[[0,0,0],[0,0,0],[0,0,0],[30,40,0]]};
const lancer=mod=>trajectoireScene(scene,{...droite,...mod});
const distance=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
const direction=([,y,z])=>{
  const pitch=y*Math.PI/180,yaw=z*Math.PI/180;
  return [Math.cos(pitch)*Math.cos(yaw),Math.cos(pitch)*Math.sin(yaw),-Math.sin(pitch)];
};

const ligne=lancer(),cles=ligne.objets[1].cles;
assert.equal(ligne.objets[0],objets[0]);
const {longueurMm,...mesure}=ligne.rapport;
assert(Math.abs(longueurMm-50)<1e-10);
assert.deepEqual(mesure,{cles:61,duree:2,orienter:false});
for(const [i,cle] of cles.entries()){
  assert.equal(cle.t,2*(i/60));
  assert(distance(cle.p,[30*i/60,40*i/60,0])<1e-5);
  assert.deepEqual(cle.r,[15,20,25]);
  assert.deepEqual(cle.s,[2,3,4]);
}
const chargee=lireScene(ecrireScene({...scene,objets:ligne.objets}));
assert(distance(bornes(evaluerScene(chargee,2)[1].pos,true).mid,[60,50,30])<1e-10);
const courbe=lancer({points:[[0,0,0],[1,8,2],[4,2,7],[9,0,4]],orienter:true}).objets[1].cles;
const pas=courbe.slice(1).map((k,i)=>distance(k.p,courbe[i].p));
assert(Math.max(...pas)/Math.min(...pas)<1.001);
assert(distance(direction(courbe[0].r),[1,8,2].map(x=>x/Math.hypot(1,8,2)))<1e-10);
assert(distance(direction(courbe.at(-1).r),[5,-2,-3].map(x=>x/Math.hypot(5,2,3)))<1e-10);
for(const points of [[[0,0,0],[-1,0.05,0],[-2,0.05,0],[-3,0,0]],
                    [[0,0,0],[0.05,0,1],[0.05,0,2],[0,0,3]]]){
  const piste=lancer({points,orienter:true}).objets[1].cles;
  for(let i=1;i<piste.length;i++)assert(distance(piste[i-1].r,piste[i].r)<2);
}
assert(distance(direction(lancer({orienter:true}).objets[1].cles[0].r),[.6,.8,0])<1e-10);
assert.equal(lancer({duree:10}).rapport.cles,301);
assert.throws(()=>trajectoireScene({...scene,objets:ligne.objets},droite),/remplacer/);
assert.equal(trajectoireScene({...scene,objets:ligne.objets},{...droite,remplacer:true,duree:1}).rapport.cles,31);
for(const mauvais of [
  {action:'regler'},{objet:'2'},{objet:3},{points:[]},{points:Array(4)},
  {points:[[0,0,0],[0,0,0],[0,0,0],[0,,0]]},
  {points:[[0,0,0],[0,0,0],[0,0,0],[0,0,1e7]]},
  {points:[[1,2,3],[1,2,3],[1,2,3],[1,2,3]]},
  {duree:0},{duree:Infinity},{duree:11},{cadence:2.5},{cadence:0},{cadence:61},
  {duree:10,cadence:60},{orienter:'oui'},{remplacer:1},{inconnu:true},
  {points:[[0,0,0],[2,0,0],[2,0,0],[0,0,0]],orienter:true}
])assert.throws(()=>lancer(mauvais),/Trajectoire/);
assert.equal(ecrireScene(scene),avant);
console.log('Trajectoire Bézier 3D, cadence, orientation, repère parent et rejets OK.');
