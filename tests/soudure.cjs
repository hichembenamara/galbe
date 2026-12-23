const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['rendu','animation','modificateurs','operations','uv','scene','elements'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});

const base=(pos,faces)=>({pos:new Float64Array(pos),faces:new Uint32Array(faces)});
const cube=primitiveScene('cube'),ferme=souderElements(cube,[1,0,1],'centre');
assert.equal(ferme.pos.length,21);assert.equal(ferme.faces.length,30);
assert.deepEqual([...ferme.pos.slice(0,3)],[0,1,2].map(k=>(cube.pos[k]+cube.pos[k+3])/2));
const arcs=new Set();
for(let i=0;i<ferme.faces.length;i++){
  const a=ferme.faces[i],b=ferme.faces[suivantUV(i)];
  assert(!arcs.has(a+','+b));arcs.add(a+','+b);
}
for(const arc of arcs)assert(arcs.has(arc.split(',').reverse().join(',')));
assert.equal(ferme.pos.length/3-arcs.size/2+ferme.faces.length/3,2);
assert.deepEqual(Object.keys(ferme),['pos','faces']);

const plan=primitiveScene('plan'),ouvert=souderElements(plan,[0,1],'centre');
assert.equal(ouvert.faces.length,3);assert.equal(ouvert.pos.length,9);
assert.deepEqual([...ouvert.faces],[0,1,2]);assert.equal(topologieElements(ouvert).aretes.length,6);

// Surface fendue, avec une couture portée uniquement par la face qui disparaît.
const fendu={...base([0,0,0,0,.125,0,1,0,0,1,1,0,0,1,0,9,9,9],[0,2,3,4,1,3,0,1,2]),
  uv:Float32Array.from({length:18},(_,i)=>i/32),coutures:new Uint8Array([0,0,0,0,1,0,0,1,0])};
// Une deuxième couture sur la face survivante permet de vérifier ses deux orientations après soudure.
const avant=structuredClone(fendu),joint=souderElements(fendu,[1,0],'distance',.125);
assert.deepEqual(fendu,avant);
assert.deepEqual(joint.faces,new Uint32Array([0,1,2,3,0,2]));
assert.deepEqual(joint.pos,new Float64Array([0,0,0,1,0,0,1,1,0,0,1,0,9,9,9]));
assert.deepEqual(joint.uv,fendu.uv.slice(0,12));
assert.deepEqual(joint.coutures,new Uint8Array([1,0,1,0,1,0]));
const objets=[objetScene(1,'Soudé',joint)],scene={galbeScene:versionScene(objets),actif:1,objets};
assert.deepEqual(lireScene(ecrireScene(scene)).objets[0].base,joint);
assert.throws(()=>souderElements(fendu,[1,0],'distance',.124),/Aucun sommet/);
assert.throws(()=>souderElements(fendu,[1,0],'distance',0),/Aucun sommet/);

// Les sommets isolés rendent visibles le choix du représentant et l'absence de chaînage.
const isoles=base([0,10,0,2,10,0,1,10,0,1,10,0,2,10,0,...plan.pos],[...plan.faces].map(i=>i+5));
const chaine=souderElements(isoles,[2,1,0],'distance',1);
assert.deepEqual([...chaine.pos.slice(0,12)],[0,10,0,2,10,0,1,10,0,2,10,0]);
const egal=souderElements(isoles,[3,2],'distance',0);
assert.deepEqual([...egal.pos.slice(0,12)],[0,10,0,2,10,0,1,10,0,2,10,0]);
assert.deepEqual(souderElements(isoles,[3,2],'distance',Number.MIN_VALUE),egal);
const priorite=souderElements(isoles,[2,1,0,4],'distance',1);
assert.deepEqual([...priorite.pos.slice(0,9)],[0,10,0,2,10,0,1,10,0]);
// Le sommet 2 est plus proche du représentant 1. Le représentant 0 a la priorité.
const prioritaire=base([0,10,0,1.5,10,0,1,10,0,0,11,0,0,10,1,1.5,11,0,1,11,1],[0,3,4,2,5,6]);
assert.deepEqual(souderElements(prioritaire,[2,1,0],'distance',1).faces,new Uint32Array([0,2,3,0,4,5]));

// Comparer la grille à une recherche exhaustive, y compris à travers les frontières de cases.
const points=Float64Array.from({length:300},(_,i)=>(i*i%37-18)/4);
const ids=Array.from({length:100},(_,i)=>i);
for(const seuil of [0,.5,1,2.25,10]){
  const indices=Uint32Array.from(ids),gardes=[];
  representantsSoudure(points,ids,seuil,indices);
  for(const i of ids){
    const j=gardes.find(j=>Math.hypot(...[0,1,2].map(k=>points[3*i+k]-points[3*j+k]))<=seuil);
    assert.equal(indices[i],j??i);
    if(j===undefined)gardes.push(i);
  }
}

for(const [ids,mode,d] of [[[0],'centre'],[[0,0],'centre'],[[0,-1],'centre'],[[0,8],'centre'],
  [[0,.5],'centre'],[[0,,1],'centre'],['01','centre'],[[0,1],'autre'],[[0,1],'centre',0],[[0,1],'distance'],
  ...[-1,NaN,Infinity,'1',null,1000001].map(d=>[[0,1],'distance',d])])
  assert.throws(()=>souderElements(cube,ids,mode,d));
assert.throws(()=>souderElements(cube,[0,1,2,3,4,5,6,7],'centre'),/viderait/);
const aplati=base([0,1,0,0,-1,0,-1,0,0,1,0,0],[0,2,3]);
assert.throws(()=>souderElements(aplati,[0,1],'centre'),/aplati/);
const bord=base([0,0,0,0,0,0,1,0,0,0,1,0,0,0,1,0,-1,0],[0,2,3,2,1,4,1,2,5]);
for(const [faces,motif] of [[[0,2,3,1,3,2],/en double/],[[0,2,3,1,2,4],/mal orientée/],[[...bord.faces],/non-manifold/]])
  assert.throws(()=>souderElements({...bord,faces:new Uint32Array(faces)},[0,1],'distance',0),motif);
console.log('soudure : ok');
