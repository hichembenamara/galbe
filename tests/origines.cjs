'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const lire=nom=>fs.readFileSync(__dirname+'/../'+nom,'utf8');
for(const nom of ['rendu','animation','modificateurs','uv','scene','elements','attributs','trianguler','polygones','import','pilotes','formes','construction'])
  vm.runInThisContext(lire('studio/'+nom+'.js'),{filename:nom+'.js'});
const faire=(s,...etapes)=>construireScene(s,{action:'construire',etapes});
const vide={galbeScene:1,actif:0,objets:[]},recette=require('../examples/Portique.json');
const [origine,groupe]=recette.etapes.slice(-2);
const debut=faire(vide,...recette.etapes.slice(0,-2)).scene;
const pivot=faire(debut,origine),fin=faire(pivot.scene,groupe);
assert.deepEqual(fin.scene,construireScene(vide,recette).scene);
assert.deepEqual(pivot.rapport.etapes[0].enfants,[3]);
assert.deepEqual(fin.rapport.etapes[0].racines,[2,4]);
assert.deepEqual(fin.rapport.etapes[0].objets,[2,3,4]);
function comparer(a,b,ids=[],delta=[]){
  const apres=evaluerScene(b);
  for(const [i,o] of evaluerScene(a).entries()){
    const attendu=ids.includes(o.id)?delta:[0,0,0];
    assert.equal(o.id,apres[i].id);assert.deepEqual(o.faces,apres[i].faces);
    assert(o.pos.every((v,k)=>Math.abs(apres[i].pos[k]-v-attendu[k%3])<1e-9),o.nom);
  }
}
comparer(debut,pivot.scene);
comparer(debut,lireScene(ecrireScene(fin.scene)),[2,3,4],groupe.delta);
assert.equal(fin.scene.galbeScene,1);
assert.deepEqual(pivot.scene.objets[1].p,[-4,0,-15]);
assert.deepEqual(pivot.scene.objets[2].p,[0,0,-55]);
assert.deepEqual(fin.scene.objets[2].p,pivot.scene.objets[2].p);

// Une branche étirée et tournée autour de trois axes, une copie partageant la base V8.
const mesh=lireOBJ(lire('examples/Equerre.obj'),true);
const copie={...objetScene(7,'Équerre',mesh),parent:3,r:[17,23,-59],s:[2,.8,1.3]};
const s={...debut,galbeScene:8,prochainObjet:9,objets:[...debut.objets,copie,{...copie,id:8,parent:7,p:[0,0,12]}]};
const original=ecrireScene(s),decaler={...origine,objet:7,delta:[7,-2,4]};
const t=faire(s,decaler).scene;
comparer(s,t);
assert.notEqual(t.objets[6].base,t.objets[7].base);
assert.equal(t.objets[7].base,copie.base);
for(const k of ['attributs','faces','uv','coutures'])assert.equal(t.objets[6].base[k],copie.base[k]);
assert.equal(ecrireScene(lireScene(ecrireScene(t))),ecrireScene(t));
const translation={action:'deplacerGroupe',objets:[8,3],delta:[-3,6,7]};
const r=faire(t,translation);
assert.deepEqual(r.rapport.etapes[0].racines,[3]);
comparer(t,r.scene,[3,7,8],translation.delta);
comparer(t,faire(t,{...translation,objets:[8]}).scene,[8],translation.delta);
const empreinte='0'.repeat(64),actif={id:3,source:'Base.galbescene',version:1,empreinte,etat:empreinte,
  liens:[{objet:3,origine:1,propres:[]}]};
const lie={...s,galbeScene:13,actifs:[actif]};
assert.throws(()=>faire(lie,origine),/détacher/);
assert.throws(()=>faire(lie,translation),/détacher/);
const avecForme={...s,galbeScene:10,objets:s.objets.map(o=>o.id===2?{...o,formes:[
  {nom:'Essai',indices:Uint32Array.of(0),delta:Float64Array.of(0,0,1),poids:1}]}:o)};
assert.throws(()=>faire(avecForme,origine),/base rigide/);
const cle={t:0,p:[0,0,0],s:[1,1,1],r:[0,0,0]};
const regler=(objet,options)=>({action:'regler',objet,...options});
for(const [etapes,motif] of [
  [[{...groupe,objets:[2]}],/collection ou/],[[{...groupe,groupe:'absente'}],/introuvable/],
  ...[[],[7,7],[1,99],[null],['1']].map(objets=>[[{...translation,objets}],/distincts/]),
  ...[[0,0,0],[1,2],[Infinity,0,1],[0,NaN,0],[0,'1',0]].map(delta=>[[{...origine,delta}],/XYZ/]),
  [[{...origine,objet:99}],/introuvable/],[[{...translation,objet:3}],/champ inconnu/],
  [[regler(2,{pile:[{type:'miroir',actif:true,axe:'x',valeur:0}]}),origine],/modificateur actif/],
  [[regler(3,{cles:[cle]}),origine],/clés/],[[regler(1,{cles:[cle]}),groupe],/parents statiques/],
  [[regler(4,{cles:[cle]}),groupe],/clés/],
  [[{action:'asservir',objet:5,pilotes:[{source:2,entree:'p.x',canal:'p.y'}]},origine],/pilotes/],
  [[origine,{...groupe,delta:[0,0,1e6]}],/éloigné|transformation/]
]){
  assert.throws(()=>faire(s,...etapes),motif);
  assert.equal(ecrireScene(s),original);
}
console.log('Portique et Équerre, pivots, descendants, bases V1/V8 et refus atomiques vérifiés.');
