'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const lire=nom=>fs.readFileSync(path.resolve(__dirname,'..',nom));
const wasm=lire(process.env.GALBE_WASM||'dist/galbe.wasm');
vm.runInThisContext(lire('portable/moteur.js').toString().replace('/*WASM*/',wasm.toString('base64')));
vm.runInThisContext(lire('cinema/peau.js').toString());
for(const nom of ['rendu','animation','uv','scene','elements','modificateurs','mouvement','formes','ossements',
  'squelette','pilotes','ancrages','attaches','suivi-face','construction'])
  vm.runInThisContext(lire('studio/'+nom+'.js').toString(),{filename:nom+'.js'});

const piece=(id,forme)=>objetScene(id,forme,primitiveScene(forme));
const parent=piece(3,'cube');
parent.cles=[{t:0,p:[-8,0,1],r:[1,3,7],s:[1,1,1]},{t:1,p:[13,4,0],r:[10,4,59],s:[1,1,1]}];
const fixe={...piece(4,'cube'),p:[2,4,7],r:[9,17,5],s:[1,2,1.3]};
const support=animerFormes({...piece(2,'plan'),parent:3,
  pilotes:[{source:3,entree:'r.z',canal:'r.y',facteur:.25}]},
  [{nom:'Lever',poids:0,indices:Uint32Array.of(2),delta:Float64Array.of(0,0,5)}],'Lever',1);
// Ces quatre sommets donnent un contrôle direct de l’origine et des axes de repereElements.
const axes={pos:Float64Array.of(0,0,0,1,0,0,0,1,0,0,0,1),faces:Uint32Array.of(0,2,1,0,1,3,0,3,2,1,2,3)};
const source={...objetScene(1,'Accessoire',axes),s:[1.5,2,.75]};
const e={cible:2,face:2,faceCible:0,jeuMm:.5,torsion:17,duree:1};
source.attache=creerAttache(source,support,e);
const enfant={...objetScene(5,'Enfant',axes),parent:1,p:[2,3,5],r:[1,7,9]};
const scene={galbeScene:18,actif:1,prochainObjet:6,objets:[enfant,source,support,fixe,parent]};
const remplacer=(s,o)=>({...s,objets:s.objets.map(x=>x.id===o.id?o:x)});
const changeParent=remplacer(scene,{...support,parent:4});
const pos=support.base.pos.slice();
pos[0]+=5;
const changeBase=remplacer(scene,{...support,base:{...support.base,pos}});
const parId=(elements,id)=>elements.find(m=>m.id===id).pos;
const image=(s,t,cache)=>new Map(evaluerScene(s,t,0,cache).map(m=>[m.id,m.pos.slice()]));
const temps=[0,.17,.5,.75,1];
const changeAncetre=remplacer(scene,{...parent,parent:4});
const scenes=[scene,changeParent,changeBase,changeAncetre];
const references=scenes.map(s=>temps.map(t=>image(s,t,new Map())));
assert.notDeepEqual(references[0][0].get(1),references[0][4].get(1));
for(const [i,t] of temps.entries()){
  for(const autre of references.slice(1))assert.notDeepEqual(references[0][i].get(1),autre[i].get(1));
  for(const id of [1,5])assert.deepEqual(repereElements({...scene,actif:id},t),references[0][i].get(id));
}
const cache=new Map();
const statique=parId(evaluerScene(scene,0,0,cache),4);
assert.notEqual(statique,fixe.base.pos);
assert.notDeepEqual(statique,fixe.base.pos);
for(const i of [0,1,2,3,4,3,0,4,1,2]){
  for(const j of [0,1,0,2,0,3,0]){
    const elements=evaluerScene(scenes[j],temps[i],0,cache);
    assert.equal(parId(elements,4),statique);
    for(const m of elements)assert.deepEqual(m.pos,references[j][i].get(m.id));
  }
}
const inverse={...scene,objets:scene.objets.slice().reverse()};
for(const [i,t] of temps.entries())assert.deepEqual(image(inverse,t,cache),references[0][i]);

const cuire=s=>construireScene(s,{action:'construire',etapes:[{action:'cuireAttache',objet:1}]});
const resultat=cuire(scene),rapport=resultat.rapport.etapes[0],cuite=resultat.scene.objets.find(o=>o.id===1);
assert(!cuite.attache&&cuite.mouvement&&source.attache);
assert.equal(rapport.duree,1);
assert.equal(rapport.cles,31);
assert(rapport.deriveMaxMm>0&&rapport.deriveMaxMm<=.1);
for(const [i,t] of temps.entries()){
  const attendu=references[0][i].get(1),obtenu=parId(evaluerScene(resultat.scene,t),1);
  for(let k=0;k<attendu.length;k+=3)
    assert(Math.hypot(...obtenu.slice(k,k+3).map((v,d)=>v-attendu[k+d]))<=.1);
}
assert.throws(()=>cuire(remplacer(scene,{...source,attache:{...source.attache,fps:1,toleranceMm:.00001}})),/Dérive/);
assert.throws(()=>cuire(remplacer(scene,{...source,attache:{...source.attache,duree:.5}})),/durée de cuisson/);
console.log('Cache monde, parent, pilote, forme, ordre des images, repères et cuisson explicite contrôlés.');
