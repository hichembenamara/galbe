const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const fichier of ['studio/scene','studio/squelette','studio/formes','studio/transfert-peau',
    'studio/uv','studio/elements','studio/attributs','cinema/peau'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../'+fichier+'.js','utf8'),{filename:fichier+'.js'});

const base={pos:Float64Array.of(0,0,0, 3,0,0, 0,6,0),faces:Uint32Array.of(0,1,2)};
const os=Array.from({length:12},(_,i)=>({nom:'Os '+i,tete:[0,i,0],queue:[0,i+1,0],
  rayon:1,parent:i-1,cles:[]}));
const rig={os,ik:[],exposant:6,indices:Uint8Array.from(os.keys()),poids:new Float32Array(12).fill(.25)};
const forme=(nom,indices,delta,poids)=>({nom,indices:Uint32Array.from(indices),delta:Float64Array.from(delta),poids});
const source={base,pile:[],squelette:rig,formes:[
  forme('A',[2,0],[0,9,-3, 3,0,6],.5),forme('B',[1],[3,3,3],0)
]};
const correspondances=Float64Array.of(0,1/3,1/3,1/3,5, 0,1,0,0,0, 0,0,1,0,0);
const initial=structuredClone({source,correspondances});
const transfert=transfererPeau(source,correspondances);
assert(Math.abs(transfert.perteMax-2/3)<1e-14);
assert.deepEqual([...transfert.squelette.indices],[0,1,2,3,0,1,2,3,4,5,6,7]);
assert.deepEqual([...transfert.squelette.poids],Array(12).fill(.25));
assert.deepEqual(transfert.formes,[
  forme('A',[0,1],[1,3,1,3,0,6],.5),forme('B',[0,2],[1,1,1,3,3,3],0)
]);
verifierSquelette({...source,...transfert},false,true);
verifierFormes({...source,...transfert},false,true);
assert.deepEqual({source,correspondances},initial);

// Trois sommets partagent le même os. Les masses se regroupent avant la troncature.
const commun={...rig,indices:Uint8Array.of(0,1,2,3,0,5,6,7,0,9,10,11)};
const partage=transfererPeau({...source,squelette:commun},correspondances);
assert.deepEqual([...partage.squelette.indices.slice(0,4)],[0,1,2,3]);
assert.deepEqual([...partage.squelette.poids.slice(0,4)],[.5,Math.fround(1/6),Math.fround(1/6),Math.fround(1/6)]);
assert(Math.abs(partage.perteMax-.5)<1e-14);
const extreme={...rig,indices:Uint8Array.of(3,0,0,0,5,0,0,0,7,0,0,0),
  poids:Float32Array.of(1,0,0,0,1,0,0,0,1,0,0,0)};
const presqueCoin=transfererPeau({base,pile:[],squelette:extreme},Float64Array.of(0,1,1e-100,0,0));
assert.deepEqual([...presqueCoin.squelette.indices],[3,0,0,0]);
assert.deepEqual([...presqueCoin.squelette.poids],[1,0,0,0]);
verifierSquelette({base:{pos:new Float64Array(3)},pile:[],...presqueCoin},false,true);
const simple=transfererPeau({base,pile:[]},correspondances);
assert.deepEqual(simple,{perteMax:0});

for(const entree of [[],new Float32Array(5),new Float64Array(0),new Float64Array(7),new Float64Array(1500005)])
  assert.throws(()=>transfererPeau(source,entree),/sommet/);
for(const [champs,motif] of [[[1,0,0,1,0],/Face/],[[.5,0,0,1,0],/Face/],[[0,-.1,.1,1,0],/barycentriques/],
  [[0,0,.4,.4,0],/barycentriques/],[[0,NaN,1,0,0],/barycentriques/],[[0,0,0,1,-1],/Distance/],
  [[0,0,0,1,Infinity],/Distance/]])
  assert.throws(()=>transfererPeau(source,Float64Array.from(champs)),motif);
assert.throws(()=>transfererPeau(source,Float64Array.of(0,1,0,0,0)),/B.*disparaît/);
assert.throws(()=>transfererPeau({...source,squelette:{...rig,indices:new Uint8Array(12)}},correspondances),/répétée/);
assert.throws(()=>transfererPeau({...source,base:{...base,faces:Uint32Array.of(0,1,3)}},correspondances),/indice/);
assert.throws(()=>transfererPeau({...source,formes:[forme('A',[3],[0,0,0],.1)]},correspondances),/hors limites/);

// La vraie forme de Geste est nulle sur certains sommets sélectionnés. Transférer chaque
// sommet de la Main à l'identique doit reproduire les déplacements utiles dans son repère au repos.
const main=primitiveScene('main'),geste=require('../examples/Geste.json').etapes.find(e=>e.action==='forme');
const {objet}=construireMouvement({base:main,pile:[]},geste,()=>{},()=>{});
const identite=new Float64Array(5*main.pos.length/3);
main.faces.forEach((s,i)=>{const j=5*s;identite.fill(0,j,j+5);identite[j]=Math.floor(i/3);identite[j+1+i%3]=1});
const [relief]=transfererPeau(objet,identite).formes;
const deplacements=new Float64Array(main.pos.length);
objet.formes[0].indices.forEach((s,i)=>deplacements.set(objet.formes[0].delta.subarray(3*i,3*i+3),3*s));
assert.equal(relief.nom,geste.nom);
assert.equal(relief.poids,geste.poids);
assert(relief.indices.length>0&&relief.indices.length<main.pos.length/3);
const obtenu=new Float64Array(main.pos.length);
relief.indices.forEach((s,i)=>obtenu.set(relief.delta.subarray(3*i,3*i+3),3*s));
assert.deepEqual(obtenu,deplacements);
console.log('Transfert de peau, douze influences, troncature, formes creuses et parité au repos sur Geste vérifiés.');
