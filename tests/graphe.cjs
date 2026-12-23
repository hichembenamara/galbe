const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const lire=n=>fs.readFileSync(path.join(__dirname,'..',n));
const modules=['rendu','animation','modificateurs','uv','texture','scene','elements','attributs','commande','prevision','graphe','construction'];
const source=lire('portable/moteur.js').toString().replace('/*WASM*/',lire('dist/galbe.wasm').toString('base64'))+
  '\n'+modules.map(m=>lire('studio/'+m+'.js').toString()).join('\n');
const {construireScene,ecrireScene,lireScene,commandeMaillage,evaluerScene}=vm.runInThisContext(
  '(()=>{'+source+'\nreturn {construireScene,ecrireScene,lireScene,commandeMaillage,evaluerScene}})()');
const vide={galbeScene:1,actif:0,objets:[]},creer=(...etapes)=>({action:'construire',etapes});
const construire=(s,...etapes)=>construireScene(s,creer(...etapes)).scene;
const parametres={n:{type:'entier',min:1,max:32,defaut:4},m:{type:'nombre',min:0,max:1,defaut:.1}};
const sourceCube={id:'cube',type:'primitive',forme:'cube',metal:'$m'};
const deplacer={id:'placer',type:'transformer',entree:'cube',delta:[48,0,0],echelle:[.5,.25,1]};
const tourner={id:'roue',type:'radial',entree:'placer',nombre:'$n'};
const g={action:'graphe',parametres,noeuds:[tourner,deplacer,sourceCube],sortie:'roue'};
const renouveler=(valeurs,objet=1)=>({action:'regenerer',objet,valeurs});
const relire=s=>lireScene(ecrireScene(s));
const entree=JSON.stringify(g),sim=construireScene(vide,{...creer(g),action:'simuler',operation:'construire'});
const fait=construireScene(vide,creer(g)),s=fait.scene,r=fait.rapport.etapes[0];
assert.equal(sim.scene,vide);assert.deepEqual(sim.apercu,s);assert.equal(JSON.stringify(g),entree);
assert.deepEqual(sim.rapport.etapes,fait.rapport.etapes);
assert.equal(r.bases,1);assert.equal(r.instances,4);assert.equal(r.octets,336);assert.equal(r.calculs,1);
assert.deepEqual(r.valeurs,{n:4,m:.1});assert.equal(r.transformations,1);
assert.deepEqual(s.objets.map(o=>o.r[2]),[0,90,180,270]);
const positions=evaluerScene(s);
for(const [i,o] of positions.entries()){
  const a=i*Math.PI/2;
  for(const [j,centre] of [48*Math.cos(a),48*Math.sin(a),0].entries()){
    const x=o.pos.filter((_,k)=>k%3===j);
    assert(Math.abs((Math.min(...x)+Math.max(...x))/2-centre)<1e-8);
  }
}
const doc=ecrireScene(s),lu=lireScene(doc);
assert.equal(ecrireScene(lu),doc);assert(lu.objets.every(o=>o.base===lu.objets[0].base));
assert.equal(JSON.parse(doc).bases.length,1);
const ajuster={action:'regler',objet:2,metal:.5};
const a=relire(construire(lu,ajuster,renouveler({m:.5})));
const b=construire(a,renouveler({m:.8}));
assert.deepEqual(b.objets.map(o=>o.metal),[.8,.5,.8,.8]);
assert.throws(()=>construire(b,renouveler({n:1})),/personnalisée/);
const edition=construire(lu,{action:'deplacer',objet:2,mode:'sommets',indices:[0],delta:[1,0,0]});
assert.notEqual(edition.objets[1].base,edition.objets[0].base);
assert.equal(edition.objets[1].base.pos[0],lu.objets[0].base.pos[0]+1);
assert.equal(edition.objets[0].base.pos[0],lu.objets[0].base.pos[0]);
assert.throws(()=>construire(relire(edition),renouveler({n:5})),/modifiée/);
assert.throws(()=>construire(lu,{action:'supprimer',objet:1}),/détacher/);
assert.throws(()=>construire(lu,{action:'supprimer',objet:2}),/détacher/);
const variante={action:'regler',objet:2,nom:'Diode',rgb:[7,42,19],rough:.58,metal:.79,opacite:.91,emission:[1,6,3]};
const eclaire=relire(construire(lu,variante,renouveler({n:5})));
assert.equal(eclaire.galbeScene,17);
assert.equal(eclaire.objets[0].generateur.propres[1].length,6);
assert.deepEqual(relire(construire(eclaire,renouveler({n:6}))).objets[1].emission,variante.emission);
const petit=relire(construire(lu,renouveler({n:2})));
assert.deepEqual(construire(petit,renouveler({n:4})).objets.map(o=>o.id),[1,2,5,6]);
const libre=relire(construire(petit,{action:'detacherGraphe',objet:1}));
assert.equal(libre.objets[0].base,libre.objets[1].base);
assert(!libre.objets[0].generateur);
assert.equal(construire(libre,{action:'ajouter',forme:'cube'}).actif,5);
const derive=relire(construire(lu,{action:'dupliquer',objet:1}));
assert(!derive.objets.at(-1).generateur);
assert.equal(derive.objets.at(-1).base,derive.objets[0].base);
const texture=relire(construire(lu,{action:'projeterUV',objet:2,mode:'boite'},
  {action:'texturer',objet:2,image:{largeur:1,hauteur:1,pixels:'AQID'}},
  {action:'attribuer',objet:2,nom:'dessus',type:'selection',mode:'faces',indices:[2,3],valeur:true}));
assert.deepEqual([...texture.objets[1].texture.pixels],[1,2,3]);
assert(texture.objets[1].base.attributs);assert(!texture.objets[0].base.attributs);
const branche={...g,sortie:'duo',noeuds:[...g.noeuds,{id:'duo',type:'assembler',entrees:['roue','cube']}]};
const double=construireScene(vide,creer(branche,branche));
assert.deepEqual(double.rapport.etapes.map(x=>[x.calculs,x.bases]),[[1,2],[0,2]]);
const regen=construire(relire(double.scene),renouveler({n:6}));
assert.deepEqual(regen.objets.map(o=>o.id),[1,2,3,4,11,12,5,6,7,8,9,10]);
assert.deepEqual(commandeMaillage(regen,{action:'inspecter'}).rapport.objets[0].graphe.valeurs,{n:6});
assert.equal(ecrireScene(lu),doc);
for(const delta of [{sortie:'ailleurs'},{parametres:null},{valeurs:{x:1}},{valeurs:{n:2.5}},{valeurs:{m:NaN}},{valeurs:{m:1.1}},
  {noeuds:[{...tourner,entree:'roue'},deplacer,sourceCube]},{noeuds:[tourner,{...deplacer,inconnu:0},sourceCube]},
  {noeuds:[tourner,{...deplacer,echelle:[-1,1,1]},sourceCube]},{noeuds:[tourner,deplacer,{...sourceCube,metal:'$autre'}]}]){
  assert.throws(()=>construire(lu,{...g,...delta}),/Graphe invalide/);
}
const lourd={action:'graphe',sortie:'r',noeuds:[{id:'p',type:'recette',recette:'@ grille 100 100 10 10'},
  {id:'r',type:'lineaire',entree:'p',pas:[12,0,0],nombre:64}]};
assert.throws(()=>construire(vide,lourd),/trop lourd/);
for(const changer of [d=>d.bases.push(d.bases[0]),d=>d.objets[1].base=1,d=>d.objets[0].generateur.ids[1]=7,
  d=>d.objets[0].generateur.ids[1]=1,d=>d.objets[0].generateur.source='{}',d=>d.objets[0].generateur.propres=[[]],
  d=>d.prochainObjet=2,d=>delete d.prochainObjet,d=>d.galbeScene=7,d=>d.bases[0].faces[0]=100]){
  const d=JSON.parse(doc);changer(d);assert.throws(()=>lireScene(JSON.stringify(d)));
}
assert.equal(ecrireScene(lu),doc);
console.log('Graphe OK, DAG typé, cache, budget, partage V8, éditions, détachement et cycle de régénération.');
