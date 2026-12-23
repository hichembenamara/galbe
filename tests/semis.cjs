const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['rendu','animation','modificateurs','uv','texture','normales','plateau','scene','glb','semis'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});

const modele=objetScene(1,'Prototype',{
  pos:Float64Array.of(0,0,0,1,0,0,0,0,1,0,1,0),
  faces:Uint32Array.of(0,1,2,0,3,1,0,2,3,1,3,2)
});
Object.assign(modele,{p:[-20,14,55],r:[30,-60,90],s:[3,2,4],visible:false,
  matieres:[{nom:'Vert',rgb:[50,140,80],metal:.2,rough:.4}],affectation:Uint8Array.of(0,1,0,1)});
const support={...objetScene(2,'Sol',primitiveScene('plan')),visible:false};
support.cles=[{t:0,p:[0,0,0],r:[0,0,0],s:[1,1,1]},{t:1,p:[12,-5,9],r:[0,0,90],s:[2,3,1]}];
const options={nom:'Brin',echelle:2,variation:.5,rotation:180,decalage:3},h=Math.SQRT1_2;
const cas=[
  {n:[0,0,1],t:[1,0,0],a:.25,b:.5,x:[0,-1,0],taille:2},
  {n:[h,0,h],t:[h,0,-h],a:.75,b:.25,x:[0,1,0],taille:1.5},
  {n:[.6,.8,0],t:[0,0,1],a:.5,b:0,x:[0,0,1],taille:1},
  {n:[.6,.8,0],t:[0,0,-1],a:.5,b:.75,x:[0,0,-1],taille:2.5}
];
const racines=Float64Array.from(cas.flatMap(({n,t,a,b},i)=>[0,.25,.25,.5,i,7,9,...n,...t,1,a,b,i]));
const entrees=[modele,support,racines,options],avant=structuredClone(entrees);
const copies=semerInstances(...entrees);
assert.deepEqual(entrees,avant);
assert.deepEqual(copies,semerInstances(...entrees));
assert.equal(copies.length,cas.length);
for(const [i,o] of copies.entries()){
  assert(!Object.hasOwn(o,'id'));
  assert.equal(o.nom,'Brin '+(i+1));assert.equal(o.parent,2);assert.equal(o.visible,true);
  for(const k of ['base','rgb','matieres','affectation'])assert.equal(o[k],modele[k]);
  assert.deepEqual(o.s,Array(3).fill(cas[i].taille));
}
const objets=[modele,support,...copies.map((o,i)=>({...o,id:i+3}))];
const scene={galbeScene:versionScene(objets,7),prochainObjet:7,actif:2,objets};
function proche(a,b){assert.equal(a.length,b.length);b.forEach((v,j)=>assert(Math.abs(a[j]-v)<1e-10,`${a} ≠ ${b}`))}
for(const t of [0,1]){
  const visibles=evaluerScene(scene,t);
  assert.equal(visibles.length,copies.length);
  for(const [i,{pos}] of visibles.entries()){
    const {n,x,taille}=cas[i],p=[i,7,9].map((v,j)=>v+3*n[j]);
    const monde=([x,y,z])=>t?[12-3*y,-5+2*x,9+z]:[x,y,z];
    proche(pos.subarray(0,3),monde(p));
    proche(pos.subarray(3,6),monde(p.map((v,j)=>v+taille*x[j])));
    proche(pos.subarray(6,9),monde(p.map((v,j)=>v+taille*n[j])));
  }
}
const relue=lireScene(ecrireScene(scene));
assert(relue.objets.slice(2).every(o=>o.base===relue.objets[0].base));
relue.objets[0].visible=true;
const glb=Buffer.from(exporterSceneAnimee(relue)),doc=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)));
assert.equal(doc.meshes.length,1);assert.equal(doc.meshes[0].primitives.length,2);
assert.equal(doc.nodes.length,cas.length+2);
const sol=doc.nodes.findIndex(n=>n.name==='Sol');
assert.deepEqual(doc.nodes[sol].children.map(j=>doc.nodes[j].name),copies.map(o=>o.nom));
assert(doc.nodes.every((n,i)=>i===sol?n.mesh===undefined:n.mesh===0));
assert.deepEqual(doc.animations[0].channels.map(c=>[c.target.node,c.target.path]),
  [[sol,'translation'],[sol,'rotation'],[sol,'scale']]);
for(const ajout of [{pile:[{}]},{cles:[{}]},{generateur:{}},{squelette:{}},{formes:[]},{pilotes:[]},{mouvement:{}}])
  assert.throws(()=>semerInstances({...modele,...ajout},support,racines,options),/modèle/);
assert.throws(()=>semerInstances(modele,support,new Float64Array(16),options),/racines/);
assert.deepEqual(semerInstances(modele,support,new Float64Array(0),options),[]);
console.log('Semis OK — pivots dont deux pôles, échelle, parent animé, relecture et cinq nœuds partageant un mesh GLB.');
