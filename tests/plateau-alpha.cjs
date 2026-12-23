const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const modules=['plateau','camera','rendu','animation','uv','texture','modificateurs','scene','elements','attributs',
  'commande','prevision','graphe','construction','squelette'];
const source=modules.map(n=>fs.readFileSync(__dirname+'/../studio/'+n+'.js','utf8')).join('\n');
const {construireScene,ecrireScene,lireScene}=vm.runInThisContext(
  '(()=>{'+source+'\nreturn {construireScene,ecrireScene,lireScene}})()');
const construire=(s,...etapes)=>construireScene(s,{action:'construire',etapes}).scene;
const initial=construire({galbeScene:1,actif:0,objets:[]},{action:'ajouter',forme:'cube'});
const initialJSON=ecrireScene(initial);
const regler=(opacite,objet=1)=>({action:'regler',objet,opacite});
const email={nom:'Émail',rgb:[30,120,165],metal:.1,rough:.4};
const peindre=(opacite,objet=1)=>({action:'matiere',objet,faces:[1,3],matiere:{...email,opacite}});
const lampe={nom:'Clé',position:[10,20,30],rgb:[255,255,255],intensite:1};
const point={...lampe,type:'point'},soleil={...lampe,type:'soleil',cible:[0,0,0]};
const spot={...soleil,type:'spot',interieur:15,exterieur:25};
const eclairer=l=>({action:'plateau',plateau:{lumieres:[l]}});
const cas=[
  {etape:regler,lire:s=>s.objets[0],cle:'opacite',max:1,erreur:/matière/i},
  {etape:peindre,lire:s=>s.objets[0].matieres[0],cle:'opacite',max:1,erreur:/matière/i},
  ...[[soleil,'angle',45],[point,'rayon',1e6],[spot,'rayon',1e6]].map(([l,cle,max])=>({
    etape:v=>eclairer({...l,[cle]:v}),lire:s=>s.plateau.lumieres[0],cle,max,erreur:/Plateau/
  }))
];
for(const {etape,lire,cle,max,erreur} of cas){
  for(const valeur of [0,max/4,max]){
    const scene=construire(initial,etape(valeur)),texte=ecrireScene(scene),relu=lireScene(texte);
    assert.equal(scene.galbeScene,12);
    assert.equal(lire(relu)[cle],valeur);
    assert.equal(ecrireScene(relu),texte);
    const faux=JSON.parse(texte);
    faux.galbeScene=11;
    assert.throws(()=>lireScene(JSON.stringify(faux)),/format/);
    for(const invalide of [null,'0',-1,max+1]){
      const doc=JSON.parse(texte);
      lire(doc)[cle]=invalide;
      assert.throws(()=>lireScene(JSON.stringify(doc)),erreur);
    }
  }
  for(const valeur of [false,null,'0',NaN,Infinity,-1,max+1]){
    assert.throws(()=>construire(initial,{action:'regler',objet:1,nom:'Provisoire'},etape(valeur)),erreur);
    assert.equal(ecrireScene(initial),initialJSON);
  }
}
for(const l of [{...soleil,rayon:0},{...point,angle:0},{...spot,angle:0}]){
  assert.throws(()=>construire(initial,eclairer(l)),/champ inconnu/);
}
for(const l of [soleil,point,spot])assert.equal(construire(initial,eclairer(l)).galbeScene,11);

const graphe={action:'graphe',parametres:{
  alpha:{type:'nombre',min:0,max:1,defaut:.25},n:{type:'entier',min:1,max:4,defaut:3}},
  noeuds:[{id:'piece',type:'primitive',forme:'cube',opacite:'$alpha'},
    {id:'rangee',type:'lineaire',entree:'piece',pas:[45,0,0],nombre:'$n'}],sortie:'rangee'};
const regenerer=valeurs=>({action:'regenerer',objet:1,valeurs});
const relire=s=>lireScene(ecrireScene(s));
const trois=relire(construire({galbeScene:1,actif:0,objets:[]},graphe));
assert.equal(trois.galbeScene,12);
assert.deepEqual(trois.objets.map(o=>o.opacite),[.25,.25,.25]);
assert(trois.objets.every(o=>o.base===trois.objets[0].base));
for(const [objet,edition] of [[2,regler(.5,2)],[3,peindre(.125,3)]]){
  const personnalisee=relire(construire(trois,edition,regenerer({alpha:.5})));
  const suite=relire(construire(personnalisee,regenerer({alpha:.75})));
  assert.deepEqual(suite.objets.map(o=>o.opacite),objet===2?[.75,.5,.75]:[.75,.75,.75]);
  assert(suite.objets.every(o=>o.base===suite.objets[0].base));
  if(objet===3){
    assert.deepEqual(suite.objets[2].matieres,[edition.matiere]);
    assert.deepEqual([...suite.objets[2].affectation],[0,1,0,1,0,0,0,0,0,0,0,0]);
    assert.equal(suite.objets[1].matieres,undefined);
  }
  const avant=ecrireScene(suite);
  assert.throws(()=>construire(suite,regenerer({n:objet-1})),/instance personnalisée/);
  assert.equal(ecrireScene(suite),avant);
}
console.log('Plateau V12 OK : champs isolés, bornes, refus atomiques et régénération des instances.');
