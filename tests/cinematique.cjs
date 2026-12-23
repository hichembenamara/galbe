const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const m of ['rendu','animation','glb','modificateurs','uv','scene','cinematique','construction'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+m+'.js','utf8'),{filename:m+'.js'});
const bras={action:'cinematique',objet:1,coude:2,bout:3,cibles:[{t:0,p:[4,3,0]},{t:1,p:[3,4,0]}]};
const tester=(scene,...etapes)=>construireScene(scene,{action:'construire',etapes});
const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const pose=(scene,t)=>evaluerScene(scene,t).map(m=>bornes(m.pos,true).mid);
function chaine(u=0){
  const objets=[1,2,3,4].map(id=>objetScene(id,'Joint '+id,primitiveScene('cube')));
  objets[1].parent=1;objets[1].p[u]=4;
  objets[2].parent=2;objets[2].p[u]=3;
  return {galbeScene:1,actif:1,objets};
}
for(const [plan,u,v] of [['xy',0,1],['xz',0,2],['yz',1,2]])for(const sens of [1,-1]){
  const initial=chaine(u),avant=ecrireScene(initial);
  const cibles=bras.cibles.map(({t,p})=>{const q=[0,0,0];q[u]=p[0];q[v]=p[1];return {t,p:q}});
  const etape={...bras,plan,sens,cibles},res=tester(initial,etape);
  const essai=construireScene(initial,{action:'simuler',operation:'construire',etapes:[etape]});
  assert.equal(essai.scene,initial);assert.deepEqual(essai.apercu,res.scene);
  assert.equal(ecrireScene(initial),avant);
  const etat=lireScene(ecrireScene(res.scene)),bilan=res.rapport.etapes[0];
  assert.equal(bilan.cles,31);assert(bilan.erreurAuxClesMm<1e-12);
  for(let i=0;i<=30;i++){
    const [a,b,c]=pose(etat,i/30);
    assert(Math.abs(distance(a,b)-4)<1e-10&&Math.abs(distance(b,c)-3)<1e-10);
    assert(Math.abs(c[u]-(4-i/30))<1e-10&&Math.abs(c[v]-(3+i/30))<1e-10);
    assert((b[u]*c[v]-b[v]*c[u])*sens>0);
  }
  const glb=Buffer.from(exporterSceneAnimee(etat)),doc=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)));
  assert.equal(doc.animations[0].channels.filter(c=>c.target.path==='rotation').length,2);
}
const scene=chaine(),avant=ecrireScene(scene);
const hierarchie=tester(scene,{action:'regler',objet:1,parent:4},
  {action:'regler',objet:4,p:[3,5,8],r:[0,0,90],s:[2,1,1]},bras).scene;
assert(distance(pose(hierarchie,1)[2],[-1,11,8])<1e-9);
const tour=tester(scene,{...bras,cibles:[{t:0,p:[-5,.1,0]},{t:1,p:[-5,-.1,0]}]}).scene.objets[0];
assert(Math.abs(tour.cles[0].r[2]-tour.cles.at(-1).r[2])<4);
const copie=tester(scene,bras,{action:'contraindre',objet:4,source:2,canal:'r',axes:'z',facteur:-.5,decalage:5}).scene;
assert.equal(copie.objets[3].cles.length,31);
for(const t of [0,.5,.75,1])assert(Math.abs(poseScene(copie.objets[3],t).r[2]+.5*poseScene(copie.objets[1],t).r[2]-5)<1e-9);
assert.equal(tester(scene,{action:'contraindre',objet:2,canal:'p',axes:'x',min:10}).scene.objets[1].p[0],10);
assert.throws(()=>tester(copie,bras),/remplacer/);
tester(copie,{...bras,remplacer:true});
for(const mod of [{plan:'xyz'},{sens:0},{cadence:0},{bout:4},{limites:[[10,0],[1,2]]},{limites:[[0,180],[0,10]]},
  {cibles:[]},{cibles:[{t:0,p:[10,0,0]}]},{cibles:[{t:0,p:[3,2,1]}]},
  {cibles:[{t:0,p:[4,0,0]},{t:1,p:[-4,0,0]}],cadence:1},{cibles:[{t:0,p:[1,2,0]},{t:10,p:[2,1,0]}],cadence:60},
  {cibles:[{t:0,p:[1,2,0],x:1}]},{inconnu:true}])assert.throws(()=>tester(scene,{...bras,...mod}),/Étape 1/);
for(const q of [{source:1},{source:7},{axes:'xx'},{min:4,max:1},{influence:1.5},{canal:'q'},{min:null},{}])
  assert.throws(()=>tester(scene,{action:'contraindre',objet:1,canal:'p',...q}),/Étape 1/);
assert.equal(ecrireScene(scene),avant);
console.log('Cinématique, 3 plans, 2 sens, butées, copie, parents, trajectoire et GLB OK.');
