'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['rendu','camera','plateau','modificateurs','animation','uv','scene','visibilite','disparite'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});

const camera={nom:'Dessus',position:[0,0,64],cible:[0,0,0],focale:32,capteur:32,roulis:0};
const piece=objetScene(1,'Triangle',{pos:Float64Array.of(-2,0,0,2,0,0,0,4,0),faces:Uint32Array.of(0,1,2)});
piece.cles=[0,32,-64].map((z,t)=>({t,p:[0,0,z],r:[0,0,0],s:[1,1,1]}));
const scene={galbeScene:11,prochainObjet:3,actif:1,objets:[piece,{...piece,id:2,cles:[],p:[0,0,64]}],plateau:{camera}};
const source=structuredClone(scene);
const req={action:'mesurerStereo',largeur:64,entraxe:8,convergence:64};
const mesure=(r={},s=scene)=>mesurerStereo(s,{...req,...r}).rapport;
const resultat=mesurerStereo(scene,{...req,temps:[0,1,2]});
assert.equal(resultat.scene,scene);
const r=resultat.rapport;
assert.deepEqual([r.largeur,r.hauteur,r.sommets,r.derriere,r.horsCadre,r.minPx,r.maxPx,r.maxAbsoluPx,r.verticaleMaxPx],
  [64,48,18,9,0,-8,4,8,0]);
assert(Number.isFinite(r.decalagePx));
assert.deepEqual(r.poses.map(p=>[p.temps,p.minPx,p.maxPx,p.derriere]),[[0,0,0,3],[1,-8,-8,3],[2,4,4,3]]);
const cible=mesure({objet:1,temps:[0,1,2],maxDisparitePx:8,margePx:8});
assert.equal(cible.derriere,0);assert.equal(cible.sommets,9);
assert.throws(()=>mesure({objet:1,temps:[0,1,2],maxDisparitePx:7}),/maxDisparitePx.*1 s/);
for(const seuil of [{margePx:0},{maxDisparitePx:8}])assert.throws(()=>mesure(seuil),/derrière/);
const masquee={...scene,objets:scene.objets.map(o=>({...o,visible:o.id!==1}))};
assert.throws(()=>mesure({objet:1,maxDisparitePx:0},masquee),/Aucun sommet visible/);
const aucun=mesure({objet:2});
assert.deepEqual([aucun.minPx,aucun.maxPx,aucun.maxAbsoluPx,aucun.verticaleMaxPx,aucun.derriere,aucun.horsCadre],
  [null,null,null,null,3,0]);
const bord={...scene,objets:[{...piece,cles:[],p:[14,0,32]}]};
assert.equal(mesure({},bord).horsCadre,1);
assert.throws(()=>mesure({margePx:0},bord),/margePx/);
assert.equal(mesure({entraxe:0,objet:1,temps:1,maxDisparitePx:0}).maxAbsoluPx,0);
assert.equal(mesure({largeur:undefined}).largeur,640);
assert.equal(mesure().poses[0].temps,0);
for(const options of [{extra:0},{action:'autre'},{largeur:31},{largeur:1601},{largeur:'32'},
  {entraxe:undefined},{entraxe:-1},{entraxe:1e6+1},{convergence:undefined},{convergence:0},{convergence:1e7+1},
  {objet:0},{objet:'1'},{objet:15},{temps:[]},{temps:[1,1]},{temps:-1},{temps:Array(62).fill(0)},
  {maxDisparitePx:-1},{maxDisparitePx:null},{margePx:Infinity},{margePx:25}])assert.throws(()=>mesure(options));
assert.throws(()=>mesure({},{...scene,plateau:{}}),/Caméra/);
const gros={...piece,base:{pos:{length:300000},faces:{length:300000}}};
assert.throws(()=>mesure({temps:Array.from({length:61},(_,i)=>i/6)},{...scene,objets:[gros]}),/Budget/);
assert.deepEqual(scene,source);
console.log('Disparité animée, plan de convergence, hors-cadre par œil, seuils et budgets stéréo OK.');
