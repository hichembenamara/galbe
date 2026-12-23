const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['scene','modificateurs','uv','elements','transfert-uv'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});

function versSommets(source,cible){
  const liens=new Float64Array(5*cible.pos.length/3);
  for(let i=0;i<cible.pos.length/3;i++){
    const j=source.faces.indexOf(i);
    assert(j>=0);
    liens[5*i]=j/3|0;liens[5*i+1+j%3]=1;
    liens[5*i+4]=Math.hypot(...[0,1,2].map(k=>source.pos[3*i+k]-cible.pos[3*i+k]));
  }
  return liens;
}

const cube=projeterUV(primitiveScene('cube'),'boite');
const topo=topologieElements(cube),marque=couturesAretesUV(cube,topo,discontinuitesUV(cube,topo),true);
const subdivise=appliquerPile(marque,[{type:'subdiviser',valeur:1,actif:true,axe:'x'}]);
const cible={faces:cube.faces,pos:subdivise.pos.slice(0,cube.pos.length)};
const liens=versSommets(subdivise,cible);
const avant=structuredClone([subdivise,cible,liens]);
const transfert=transfererUV(subdivise,cible,liens);
assert.deepEqual(transfert,{uv:cube.uv,coutures:marque.coutures,ilotsAvant:6,ilotsApres:6});
assert.deepEqual([subdivise,cible,liens],avant);
assert.deepEqual(transfererUV(cube,cube,versSommets(cube,cube)).coutures,marque.coutures);

const plan=projeterUV(primitiveScene('plan'),'xy');
const petits=Uint32Array.of(0,1,2),triangle={pos:Float64Array.of(-15,-15,0,0,-15,0,0,-7.5,0),faces:petits};
const bary=Float64Array.of(0,1,0,0,0, 0,.5,.5,0,0, 0,.5,.25,.25,0);
assert.deepEqual([...transfererUV(plan,triangle,bary).uv],[0,0,.5,0,.5,.25]);

// Un sommet au milieu de l’arête commune choisit le côté opposé à sa face BVH.
const separe=transformerUV(contourUV(plan,[0],true),[1],2,0,0,1);
const decoupe={pos:Float64Array.from([...plan.pos,0,0,0]),faces:Uint32Array.of(0,1,4,1,2,4,0,4,3,4,2,3)};
const surArete=new Float64Array(25);
surArete.set(versSommets(plan,plan));surArete.set([0,.5,0,.5,0],20);
const r=transfererUV(separe,decoupe,surArete);
assert.deepEqual([...r.uv.slice(4,6)],[.5,.5]);
assert.deepEqual([...r.uv.slice(14,16)],[2.5,.5]);
assert.equal(r.ilotsApres,2);
assert.deepEqual([...r.coutures],[1,0,1,1,1,0,1,0,0,1,0,0]);
const partiel={...plan,coutures:Uint8Array.of(1,0,0,0,0,0)};
assert.throws(()=>transfererUV(partiel,triangle,bary),/couture/i);

const eventail=projeterUV({pos:Float64Array.from([...plan.pos,0,0,0]),faces:Uint32Array.of(0,1,4,1,2,4,2,3,4,3,0,4)},'xy');
eventail.coutures[2]=eventail.coutures[10]=1;
assert.equal(ilotsUV(eventail).nombre,1);
assert.throws(()=>transfererUV(eventail,eventail,versSommets(eventail,eventail)),/couture interne/i);

const unSeul={...cube,faces:cube.faces.slice(0,6)};
assert.throws(()=>transfererUV(cube,unSeul,versSommets(cube,cube)),/disparaîtrait/);
const inverse={...plan,faces:Uint32Array.of(0,2,1,0,3,2)};
assert.throws(()=>transfererUV(plan,inverse,versSommets(plan,plan)),/inversé/);
const recouvrement={...plan,uv:Float32Array.from([...plan.uv.slice(0,6),...plan.uv.slice(0,6)])};
assert.throws(()=>transfererUV(recouvrement,plan,versSommets(plan,plan)),/chevauchement/i);
const ambigu={...plan,faces:Uint32Array.of(0,1,2,2,1,0),uv:Float32Array.of(0,0,1,0,1,1, 3,1,3,0,2,0)};
assert.throws(()=>transfererUV(ambigu,{...triangle,pos:plan.pos.slice(0,9)},versSommets(ambigu,{pos:plan.pos.slice(0,9)})),/plusieurs îlots/i);
for(const [i,x] of [[0,.5],[0,-1],[0,2],[1,NaN],[1,-.1],[1,.9],[4,Infinity],[4,-1]]){
  const mauvais=bary.slice();mauvais[i]=x;
  assert.throws(()=>transfererUV(plan,triangle,mauvais),/barycentrique/);
}
const distanceErronee=bary.slice();distanceErronee[4]=1;
assert.throws(()=>transfererUV(plan,triangle,distanceErronee),/distance/i);
assert.throws(()=>transfererUV(plan,triangle,bary.slice(1)),/longueur/i);
assert.throws(()=>transfererUV({...plan,uv:new Float32Array(2)},triangle,bary),/carte/i);
assert.throws(()=>transfererUV({...plan,coutures:Uint8Array.of(0,0,1,0,0,0)},triangle,bary),/incohérente/);
assert.throws(()=>transfererUV(plan,{...triangle,faces:Uint32Array.of(0,1,3)},bary),/invalide/);
console.log('Transfert UV vérifié sur six îlots subdivisés, des arêtes coupées et les refus.');
