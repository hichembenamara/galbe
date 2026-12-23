'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const lire=nom=>fs.readFileSync(path.resolve(__dirname,'..',nom));
const wasm=lire(process.env.GALBE_WASM||'dist/galbe.wasm');
vm.runInThisContext(lire('portable/moteur.js').toString().replace('/*WASM*/',wasm.toString('base64')));
vm.runInThisContext(lire('cinema/peau.js').toString());
for(const nom of ['rendu','animation','uv','scene','elements','modificateurs','mouvement','formes','ossements','squelette','ancrages','alignement','suivi-face'])
  vm.runInThisContext(lire('studio/'+nom+'.js').toString(),{filename:nom+'.js'});

const piece=(id,forme)=>objetScene(id,forme,primitiveScene(forme));
const source=piece(1,'cube'),parent=piece(3,'cube');
const cible=animerFormes({...piece(2,'plan'),parent:3},[{nom:'Lever',poids:0,indices:Uint32Array.of(2),
  delta:Float64Array.of(0,0,9)}],'Lever',1);
parent.cles=[{p:[0,0,0],r:[0,0,165],s:[1,1,1],t:0},{p:[8,2,9],r:[0,0,195],s:[1,1,1],t:1}];
const scene={galbeScene:10,actif:1,prochainObjet:4,objets:[source,cible,parent]};
const e={cible:2,face:2,faceCible:0,duree:1,poids:[.5,.4,.1],poidsCible:[.2,.3,.5],jeuMm:-2,torsion:17};
const budget=n=>assert(n<=8000000);
const suivre=(options={},s=scene,compter=budget)=>suivreFaceObjet(s,s.objets[0],{...e,...options},compter,new Map());
const avant=structuredClone(scene);
const {objets,rapport}=suivre();
assert.deepEqual(scene,avant);
assert.equal(rapport.controles,61);
assert.equal(rapport.cles,31);
assert.equal(rapport.fps,30);
assert.equal(rapport.toleranceMm,.1);
assert(rapport.deriveMaxMm>0&&rapport.deriveMaxMm<=.1);
assert.equal(objets[1],cible);
const pistes=objets[0].mouvement.actions[0].pistes;
for(const piste of pistes){
  assert.equal(piste.cles.length,31);
  assert(piste.cles.every(c=>c.mode==='lineaire'));
  if(piste.canal.startsWith('r.'))assert(piste.cles.slice(1).every((c,i)=>Math.abs(c.v-piste.cles[i].v)<180));
}
const cuite={...scene,objets};
for(const t of [0,.25,.5,.75,1]){
  const attendu=alignerObjet(scene,source,{...e,temps:t},budget,new Map()).objets;
  const a=evaluerScene({...scene,objets:attendu},t)[0].pos,b=evaluerScene(cuite,t)[0].pos;
  assert(a.every((v,i)=>Math.abs(v-b[i])<=.1));
}
assert.deepEqual(evaluerScene(cuite,2)[0].pos,evaluerScene(cuite,1)[0].pos);
assert.throws(()=>suivre({fps:2,toleranceMm:.001}),/Dérive/);
const mobile=cles=>({...scene,galbeScene:8,objets:[source,{...piece(2,'plan'),parent:3},{...parent,cles}]});
const cle=(t,x,z=0)=>({t,p:[x,0,0],r:[0,0,z],s:[1,1,1]});
const retour=mobile([cle(0,0),cle(.25,100),cle(.5,0),cle(1,0)]);
assert.throws(()=>suivre({fps:1},retour),/Dérive/);
const controle=suivre({fps:1,toleranceMm:101},retour).rapport;
assert(controle.controles>3&&Math.abs(controle.deriveMaxMm-100)<1e-8);
assert.throws(()=>suivre({fps:1},mobile([cle(0,0),cle(1,0,720)])),/Dérive/);
for(const options of [{fps:31},{fps:1.5},{duree:0},{duree:11},{toleranceMm:-1}])assert.throws(()=>suivre(options),/invalide/);
assert.throws(()=>suivre({cible:1}),/distincte/);
assert.throws(()=>suivre({}, {...scene,objets:[{...source,cles:parent.cles},cible,parent]}),/pose de la source/);
assert.throws(()=>suivre({}, {...scene,objets:[{...source,formes:cible.formes},cible,parent]}),/source rigide/);
const parente={...source,parent:3};
assert(suivre({}, {...scene,objets:[parente,cible,parent]}).rapport.deriveMaxMm<=.1);
const etire={...parent,cles:parent.cles.map(c=>({...c,s:[1,2,3]}))};
assert.throws(()=>suivre({}, {...scene,objets:[parente,cible,etire]}),/non rigide/);
const gros=objetScene(4,'Tore',primitiveScene('tore',96));
assert.throws(()=>suivre({duree:10},{...scene,prochainObjet:5,objets:[source,cible,parent,gros]},n=>{
  if(n>8000000)throw Error('budget dépassé');
}),/budget dépassé/);
assert.deepEqual(scene,avant);
console.log('Suivi de face contrôlé sur les sommets, cible déformée sous parent animé, tenue finale et refus vérifiés.');
