const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const racine=__dirname+'/..',ctx={TextDecoder};
for(const f of ['uv','conteneur-glb','geometrie-glb','squelette','formes'])
  vm.runInNewContext(fs.readFileSync(racine+'/studio/'+f+'.js','utf8'),ctx);

// Deux triangles superposés issus de primitives, UV et matières différentes.
function exemple(){
  const tables=[],doc={accessors:[],meshes:[{weights:[.25,1],primitives:[]}],materials:[{},{}]};
  function ajouter(type,componentType,valeurs){
    doc.accessors.push({count:3,type,componentType});
    return tables.push(valeurs)-1;
  }
  for(let i=0;i<2;i++){
    const attributes={POSITION:ajouter('VEC3',5126,Float32Array.of(0,0,i?-0:0,1,0,0,0,1,0)),
      NORMAL:ajouter('VEC3',5126,new Float32Array(9)),TEXCOORD_0:ajouter('VEC2',5126,new Float32Array(6).fill(i)),
      JOINTS_0:ajouter('VEC4',i?5123:5121,new (i?Uint16Array:Uint8Array)([0,1,0,0,0,1,0,0,0,1,0,0])),
      WEIGHTS_0:ajouter('VEC4',5126,Float32Array.of(.25,.75,0,0,.25,.75,0,0,.25,.75,0,0))};
    const targets=[{POSITION:ajouter('VEC3',5126,new Float32Array(9))},
      {POSITION:ajouter('VEC3',5126,Float32Array.of(.25,.5,-1,0,0,0,0,0,0)),NORMAL:attributes.NORMAL}];
    doc.meshes[0].primitives.push({material:i,attributes,targets});
  }
  return {doc,tables,acces:(i,t,formats)=>{
    const a=doc.accessors[i];
    assert.equal(a.type,t,'type incompatible');assert(formats.includes(a.componentType),'format incompatible');
    return tables[i];
  }};
}
function lire(modifier=()=>{},n=3){
  const c=exemple(),m=c.doc.meshes[0];
  modifier(c,m,m.primitives[1]);
  return ctx.lireGeometrieGLB(c,0,n);
}
const g=lire();
assert.deepEqual([...g.base.faces],[0,1,2,0,1,2]);
assert.deepEqual([...g.base.coutures],[1,1,1,1,1,1]);assert.deepEqual([...g.affectation],[0,1]);
assert.equal(g.influences.indices.constructor.name,'Uint8Array');
assert.equal(g.influences.poids.constructor.name,'Float32Array');
assert.deepEqual([...g.influences.indices],[0,1,0,0,0,1,0,0,0,1,0,0]);
assert.deepEqual([...g.influences.poids],[.25,.75,0,0,.25,.75,0,0,.25,.75,0,0]);
assert.deepEqual(Array.from(g.formes,f=>[f.nom,f.poids,...f.indices,...f.delta]),
  [['Forme 1',.25,0,0,0,0],['Forme 2',1,0,250,1000,500]]);
const os=Array.from({length:3},(_,i)=>({nom:'Os '+i,tete:[0,0,i],queue:[0,0,i+1],parent:i-1,rayon:1,cles:[]}));
ctx.verifierSquelette({pile:[],base:g.base,squelette:{os,ik:[],exposant:1,...g.influences}},false,true);
ctx.verifierFormes({pile:[],base:g.base,formes:g.formes},false,true);
for(const modifier of [
  (c,m,p)=>{c.tables[p.attributes.JOINTS_0][1]=2},
  (c,m,p)=>{c.tables[p.attributes.WEIGHTS_0].set([.5,.5])},
  (c,m,p)=>{c.tables[p.targets[0].POSITION][2]=.5},
  (c,m,p)=>{c.tables[p.targets[1].POSITION][2]=.5}
])assert.deepEqual([...lire(modifier).base.faces],[0,1,2,3,1,2]);
const nomme=lire((c,m)=>{m.extras={targetNames:['Vide','Pli']};delete m.weights});
assert.equal(nomme.formes[1].nom,'Pli');assert.equal(nomme.formes[1].poids,0);

for(const [modifier,motif] of [
  [(c,m,p)=>{delete p.attributes.WEIGHTS_0},/skin/],
  [(c,m,p)=>{p.attributes.JOINTS_1=p.attributes.JOINTS_0},/skin/],
  [(c,m,p)=>{c.doc.accessors[p.attributes.JOINTS_0].type='VEC3'},/type/],
  [(c,m,p)=>{c.doc.accessors[p.attributes.JOINTS_0].componentType=5125},/format/],
  [(c,m,p)=>{c.doc.accessors[p.attributes.WEIGHTS_0].componentType=5123},/format/],
  [(c,m,p)=>{c.tables[p.attributes.JOINTS_0][0]=256},/indice/],
  [(c,m,p)=>{c.tables[p.attributes.JOINTS_0][2]=1},/indice/],
  [(c,m,p)=>{c.tables[p.attributes.JOINTS_0][0]=1},/répétée/],
  [(c,m,p)=>{c.tables[p.attributes.WEIGHTS_0][0]=.5},/somme/],
  [(c,m,p)=>{c.tables[p.attributes.WEIGHTS_0][0]=-1},/poids/],
  [(c,m,p)=>{delete p.targets},/nombre de formes/],
  [(c,m,p)=>{delete p.targets[0].POSITION},/cible/],
  [(c,m,p)=>{p.targets[1].TANGENT=p.attributes.NORMAL},/cible/],
  [(c,m,p)=>{c.doc.accessors[p.targets[0].POSITION].count--},/incohérent/],
  [(c,m,p)=>{p.targets[0].NORMAL=p.attributes.WEIGHTS_0},/type/],
  [(c,m,p)=>{c.tables[p.targets[1].NORMAL][0]=Infinity},/non finie/],
  [(c,m,p)=>{c.tables[p.targets[0].POSITION][0]=1001},/décalage/],
  [(c,m)=>{m.primitives[0].targets=Array(9).fill(m.primitives[0].targets[0])},/huit/],
  [(c,m)=>{m.weights=[0]},/poids/],
  [(c,m)=>{m.weights=[0,1.1]},/poids/],
  [(c,m)=>{m.extras={targetNames:['Même','Même']}},/noms/]
])assert.throws(()=>lire(modifier),motif);
for(const n of [0,null,-1,65,1.5])assert.throws(()=>lire(undefined,n),/skin/);

// Vérifier les quatre exports de référence avec le véritable conteneur GLB.
for(const [nom,sommets,triangles,os,formes] of [
  ['Main',14128,28252,true,0],['Geste',14128,28252,true,1],['Voile',1563,3056,false,8],['Bassin',2186,4316,false,8]
]){
  const c=ctx.lireConteneurGLB(fs.readFileSync(racine+'/dist/'+nom+'.glb'));
  let nv=0,nf=0,cibles=0,articule=false;
  for(const n of c.doc.nodes)if(n.mesh!==undefined){
    const g=ctx.lireGeometrieGLB(c,n.mesh,c.doc.skins?.[n.skin]?.joints.length??0);
    nv+=g.base.pos.length/3;nf+=g.base.faces.length/3;cibles+=g.formes?.length??0;
    if(g.formes)ctx.verifierFormes({...g,pile:[]},false,true);
    if(g.influences){assert.equal(g.influences.indices.length,4*g.base.pos.length/3);articule=true}
  }
  assert.deepEqual([nv,nf,articule,cibles],[sommets,triangles,os,formes],nom);
}
console.log('Géométrie articulée GLB : influences, soudure aux coutures, cibles et refus vérifiés sur Main, Geste, Voile et Bassin.');
