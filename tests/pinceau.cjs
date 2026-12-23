'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const lire=f=>fs.readFileSync(__dirname+'/../'+f,'utf8');
const code=['uv','elements','attributs','squelette','pinceau'].map(m=>lire('studio/'+m+'.js')).join('\n');
const {peindreSommets,modifierAttribut,verifierSquelette}=vm.runInThisContext(
  '(()=>{'+code+'\nreturn {peindreSommets,modifierAttribut,verifierSquelette}})()');
const base={pos:Float64Array.of(0,0,0, 1,0,0, 0,2,0, 0,0,-1),faces:Uint32Array.of(0,1,2, 0,3,1)};
const o={id:1,base,pile:[],prochainElement:41};
const cible={attribut:'masque'},t={centre:[0,0,0],rayon:2,force:1};
const commande={action:'peindre',objet:1,cible,touches:[t]};
const peindre=(objet,options={},compter=()=>{})=>peindreSommets(objet,{...commande,...options},compter);
const valeurs=o=>Array.from(o.base.attributs.champs.find(c=>c.nom==='masque').valeurs);
const copie=structuredClone(o);
const premier=peindre(o,{attendu:4});
assert.deepEqual(premier.rapport,{touches:1,sommets:4,modifies:3,min:0,max:1});
assert.deepEqual(valeurs(premier.objet),[1,.5,0,.5]);
assert.equal(premier.objet.base.attributs.sommets[0],41);
assert(!Object.hasOwn(premier.objet,'prochainElement'));
assert.deepEqual(o,copie);
const autre=peindre(premier.objet,{cible:{attribut:'Dessous'},touches:[{...t,force:.5}]}).objet;
assert.deepEqual(autre.base.attributs.champs.map(c=>c.nom),['masque','Dessous']);
assert.deepEqual(Array.from(autre.base.attributs.champs[1].valeurs),[.5,.25,0,.25]);
assert.deepEqual(valeurs(autre),valeurs(premier.objet));
assert.equal(premier.objet.base.attributs.champs.length,1);
const dur={...t,force:.75,durete:1};
const plateau=peindre(premier.objet,{touches:[dur,dur],attendu:4});
assert.deepEqual(plateau.rapport,{touches:2,sommets:4,modifies:4,min:.75,max:.75});
const ajout=peindre(plateau.objet,{touches:[{...t,force:.5,durete:.5}],melange:'ajouter'});
assert.deepEqual(valeurs(ajout.objet),[1,1,.75,1]);
assert.deepEqual(valeurs(peindre(ajout.objet,{touches:[{...t,force:1,durete:.5}],melange:'soustraire'}).objet),[0,0,.75,0]);
assert.deepEqual(valeurs(premier.objet),[1,.5,0,.5]);
assert.deepEqual(peindre(o,{attendu:0,touches:[{...t,centre:[99,0,0]}]}).rapport,
  {touches:1,sommets:0,modifies:0,min:null,max:null});
const nommee={...premier.objet,base:modifierAttribut(premier.objet.base,{action:'attribuer',nom:'bord',
  mode:'sommets',type:'selection',indices:[0,1],valeur:true})};
const lisse=peindre(nommee,{melange:'lisser',selection:'bord',touches:[{...dur,force:1}],attendu:2});
assert.deepEqual(valeurs(lisse.objet),[1/3,.5,0,.5]);
assert.deepEqual(valeurs(nommee),[1,.5,0,.5]);

const os=JSON.parse(lire('examples/Main.json')).etapes.find(e=>e.action==='lier').os.slice(0,5);
const rig={os,ik:[],exposant:6,indices:new Uint8Array(16),poids:new Float32Array(16)};
for(let i=0;i<4;i++){rig.indices.set([0,1,0,0],4*i);rig.poids.set([.75,.25,0,0],4*i)}
const lie={...o,squelette:rig},origine=structuredClone(lie);
const point={...t,rayon:.1,force:.5},surOs=(objet,os,force,options={})=>peindre(objet,{
  cible:{os},touches:[{...point,force}],...options});
const troisieme=surOs(lie,2,.5);
assert.deepEqual(troisieme.rapport,{touches:1,sommets:1,modifies:1,min:.5,max:.5});
function poids(objet,i){
  const poids=Array(objet.squelette.os.length).fill(0);
  for(let k=4*i;k<4*i+4;k++)poids[objet.squelette.indices[k]]+=objet.squelette.poids[k];
  return poids;
}
assert.deepEqual(poids(troisieme.objet,0),[.375,.125,.5,0,0]);
assert.deepEqual(poids(troisieme.objet,1),[.75,.25,0,0,0]);
const quatre=surOs(troisieme.objet,3,.5).objet;
verifierSquelette(quatre,false,true);
for(const force of [.5,1])assert.throws(()=>surOs(quatre,4,force),/Cinquième/);
assert.deepEqual(poids(quatre,0),[.1875,.0625,.25,.5,0]);
const retire=surOs(troisieme.objet,2,1,{melange:'soustraire'}).objet;
assert.deepEqual(poids(retire,0),[.75,.25,0,0,0]);
verifierSquelette(retire,false,true);
const unique=surOs(quatre,3,1).objet;
assert.deepEqual(poids(unique,0),[0,0,0,1,0]);
assert.throws(()=>surOs(unique,3,.5),/autre os/);
const osLisse=surOs(troisieme.objet,2,1,{melange:'lisser'}).objet;
assert.deepEqual(poids(osLisse,0),[.75,.25,0,0,0]);
assert.deepEqual(lie,origine);
assert.throws(()=>peindre(o,{attendu:3}),/inattendu/);
assert.throws(()=>peindre(premier.objet,{selection:'masque'}),/Sélection/);
for(const options of [{objet:2},{autre:true},{cible:{}},{cible:{attribut:' '}},{cible:{attribut:'UV:1'}},{cible:{...cible,os:0}},
  {cible:{os:0}},{selection:'inconnue'},{melange:'peindre'},{attendu:-1},{touches:[]},{touches:Array(257).fill(t)},
  ...[{inconnu:1},{force:1.1},{durete:-.1},{centre:[0,0,Infinity]},{rayon:0}].map(s=>({touches:[{...t,...s}]}))])
  assert.throws(()=>peindre(o,options));
let cout=0;
assert.throws(()=>peindre(o,{melange:'lisser'},n=>{cout=n;throw Error('budget')}),/budget/);
assert(cout>=base.faces.length+base.pos.length/3);
assert.deepEqual(o,copie);
const exemple=JSON.parse(lire('examples/Topologie.galbescene')).objets[0];
exemple.base={...exemple.base,pos:Float64Array.from(exemple.base.pos),faces:Uint32Array.from(exemple.base.faces)};
const local=peindre(exemple,{touches:[{...point,centre:[15,0,-15]}],attendu:1});
assert.equal(valeurs(local.objet)[0],.5);
console.log('Pinceau OK (masque local, sélection, lissage, poids normalisés et identifiants persistants).');
