const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const n of ['rendu','animation','modificateurs','uv','scene','glb','particules','construction'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+n+'.js','utf8'),{filename:n+'.js'});

const source={...objetScene(1,'Grain',primitiveScene('cube')),p:[1,2,6],s:[.03,.03,.03]};
const scene={actif:1,galbeScene:1,objets:[source]};
const q={action:'particules',objet:1,nombre:3,graine:19,rayon:1,duree:2,cadence:4,
  vitesse:[3,-1,0],rotation:30,gravite:[2,0,-10],sol:0,rebond:1};
function simuler(options={},s=scene,compter=()=>{}){
  let suivant=Math.max(...s.objets.map(o=>o.id))+1;
  return particulesScene(s,{...q,...options},objets=>{
    assert(objets.length<64&&!objets.some(o=>o.id===suivant));
    return suivant++;
  },compter);
}
const proche=(a,b)=>assert(Math.abs(a-b)<1e-8,JSON.stringify([a,b]));
const avant=structuredClone(source),res=simuler(),cles=res.objets[1].cles;
assert.deepEqual(source,avant);
assert.deepEqual(res.rapport.ids,[2,3,4]);
assert.equal(res.objets[0].visible,false);
assert(res.objets.every(o=>o.base===source.base));
assert(res.objets.slice(1).every(o=>o.visible&&o.cles.length===9));
assert.deepEqual(cles[4].p,[5,1,1]);
assert.deepEqual(cles.at(-1).p,[11,0,6]);
assert.deepEqual(cles[0].s,source.s);
assert.notDeepEqual(cles.at(-1).r,source.r);
assert.equal(res.rapport.impactsSol,3);
proche(res.rapport.energieFinale,res.rapport.energieInitiale);
const partiel=simuler({rebond:.5,duree:1.5});
proche(partiel.objets[1].cles.at(-1).p[2],2.25);
proche(partiel.rapport.energieInitiale-partiel.rapport.energieFinale,3*(100-25)/2);
const nul=simuler({rebond:0});
assert.equal(nul.objets[1].cles.at(-1).p[2],1);
assert.equal(nul.rapport.impactsSol,3);
const repos=simuler({sol:5});
assert.equal(repos.rapport.impactsSol,0);
assert(repos.objets[1].cles.every(c=>c.p[2]===6));
const libre=simuler({sol:null});
assert.equal(libre.rapport.impactsSol,0);
assert.equal(libre.objets[1].cles.at(-1).p[2],-14);
proche(libre.rapport.energieInitiale,libre.rapport.energieFinale);
const ascendant=simuler({sol:5,vitesse:[0,0,-4],gravite:[0,0,2],rebond:0});
assert.equal(ascendant.rapport.impactsSol,3);
assert.equal(ascendant.objets[1].cles.at(-1).p[2],10);
const rapide=simuler({sol:5,vitesse:[0,0,1],cadence:1,duree:1});
assert.equal(rapide.rapport.impactsSol,15);
proche(rapide.objets[1].cles.at(-1).p[2],6);
const amorti=simuler({rebond:.1});
assert(amorti.rapport.impactsSol>3);
assert.equal(amorti.objets[1].cles.at(-1).p[2],1);

const voisin={...source,id:9,nom:'Autre'};
const dispersion={dispersion:6};
const a=simuler(dispersion,{objets:[voisin,source]});
assert.deepEqual(a.objets.slice(2),simuler(dispersion,{objets:[source,voisin]}).objets.slice(2));
assert.deepEqual(a.rapport,simuler(dispersion,{objets:[source,voisin]}).rapport);
assert.deepEqual(simuler(dispersion),simuler(dispersion));
assert.notDeepEqual(simuler(dispersion).objets[1].cles,simuler({...dispersion,graine:20}).objets[1].cles);
assert.notDeepEqual(simuler(dispersion).objets[1].cles,simuler(dispersion).objets[2].cles);
for(const options of [{objet:7},{inconnu:true},{rayon:undefined},{rayon:0},{nombre:0},{nombre:64},{nombre:1.5},
    {graine:-1},{graine:2**32},{graine:1.1},{duree:10,cadence:31},{cadence:61},{sol:false},{sol:6},
    {vitesse:[1,2]},{dispersion:-1},{gravite:[0,,0]},{rotation:Infinity},{rebond:1.1}])
  assert.throws(()=>simuler(options),/Particules/);
assert.equal(simuler({nombre:1,duree:10,cadence:30}).rapport.cles,301);
for(const delta of [{parent:9},{cles:[{}]},{mouvement:{}},{squelette:{}},{formes:[{}]},{pile:[{}]}])
  assert.throws(()=>simuler({},{objets:[{...source,...delta},voisin]}),/Particules/);
assert.throws(()=>simuler({},{objets:[source,{...voisin,generateur:{ids:[9,1]}}]}),/graphe/);
const grand={...source,base:{...source.base,faces:new Uint32Array(51000*3)}};
assert.throws(()=>simuler({},{objets:[grand]}),/triangles/);
assert.throws(()=>simuler({},scene,n=>{assert(n>0);throw Error('budget')}),/budget/);
assert.throws(()=>simuler({sol:null,vitesse:[1e5,0,0],gravite:[1e5,0,0],duree:10}),/pose/);

const req={action:'construire',etapes:[q]};
const s=construireScene(scene,req).scene;
const apercu=construireScene(scene,{...req,action:'simuler',operation:'construire'});
assert.equal(apercu.scene,scene);
assert.deepEqual(apercu.apercu,s);
assert.equal(s.galbeScene,8);
const doc=ecrireScene(s),relue=lireScene(doc);
assert.equal(ecrireScene(relue),doc);
assert.equal(JSON.parse(doc).bases.length,1);
assert(relue.objets.every(o=>o.base===relue.objets[0].base));
const glb=Buffer.from(exporterSceneAnimee(relue));
const gltf=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)));
assert.equal(gltf.meshes.length,1);
assert.deepEqual(gltf.nodes.map(n=>n.mesh),[0,0,0]);
assert.equal(gltf.animations[0].channels.length,6);
assert.deepEqual(source,avant);
console.log('Salve déterministe, énergie, restitution, contacts, budgets, simulation, partage V8 et GLB vérifiés.');
