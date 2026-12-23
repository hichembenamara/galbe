const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const charger=(f,nom)=>vm.runInThisContext('(()=>{'+fs.readFileSync(path.join(__dirname,'../studio',f+'.js'),'utf8')+
  '\nreturn '+nom+'})()');
const prevoir=charger('prevision','prevoirGraphe'),primitiveScene=charger('scene','primitiveScene');
const cube={id:'cube',type:'primitive',forme:'cube'},recette={id:'piece',type:'recette',recette:'@ ico 1 1',detail:36};
const assembler=(id,...entrees)=>({id,type:'assembler',entrees});
const transformer=(id,entree)=>({id,type:'transformer',entree});
const repeter=(id,entree,nombre,type='lineaire')=>({id,type,entree,nombre});

// Les deux branches partagent une source et l'assemblage réutilise la même branche.
const lot=assembler('lot','piece','cube'),ligne=repeter('ligne','lot',3);
const disque=repeter('roue','cube',2,'radial'),pose=transformer('pose','roue');
const fin=assembler('fin','pose','ligne','ligne');
const noeuds=[fin,lot,cube,pose,ligne,recette,disque];
for(const n of noeuds){if(n.entrees)Object.freeze(n.entrees);Object.freeze(n)}
const r=prevoir(Object.freeze(noeuds),'fin',14);
assert.deepEqual(r.ordre,[cube,disque,pose,recette,lot,ligne,fin]);
assert.deepEqual(r.multiplicites,new Map([['cube',8],['piece',6]]));
assert.equal(r.instances,14);
assert.throws(()=>prevoir(noeuds,'fin',13),/objets/);
assert.equal(prevoir([recette],'piece',1).instances,1);

const invalide=(noeuds,sortie,re)=>assert.throws(()=>prevoir(noeuds,sortie,64),re);
invalide([cube,cube],'cube',/dupliqué.*cube/);
invalide([cube],'absent',/inconnue.*absent/);
invalide([transformer('seul','absent')],'seul',/inconnue.*absent/);
invalide([cube,recette],'piece',/inutilisé.*cube/);
const cycle=[transformer('alpha','beta'),transformer('beta','alpha')];
invalide(cycle,'alpha',/cycle alpha → beta → alpha/);
invalide([cube,recette,...cycle],'cube',/cycle alpha → beta → alpha/);
invalide([{...cube,entree:'piece'}],'cube',/entrée/);
invalide([transformer('t',null)],'t',/inconnue/);
invalide([cube,{...transformer('t','cube'),entrees:[]}],'t',/entrées/);
invalide([cube,{...assembler('lot','cube'),entree:'cube'}],'lot',/entrées/);
for(const entrees of [[],['cube',null],new Array(65).fill('cube'),new Array(3),'cube'])
  invalide([cube,{type:'assembler',id:'lot',entrees}],'lot',/entrées|inconnue/);
for(const nombre of [0,65,1.5,'1',undefined])
  invalide([cube,repeter('lot','cube',nombre)],'lot',/copies/);
for(const segments of [5,129,12.5,null,'32'])invalide([{...cube,forme:'tore',segments}],'cube',/segments/);
invalide([{...cube,forme:'inconnue'}],'cube',/primitive/);
invalide([{...cube,type:'inconnu'}],'cube',/type/);
invalide([{...cube,id:''}],'',/identifiant/);
for(const places of [-1,0,65,1.5,undefined])assert.throws(()=>prevoir([cube],'cube',places),/places/);
invalide([],null,/nœuds/);
const chaine=[cube];
while(chaine.length<64)chaine.push(transformer(String(chaine.length),chaine.at(-1).id));
assert.equal(prevoir(chaine,'63',1).ordre.length,64);
invalide([...chaine,transformer('64','63')],'64',/64 nœuds/);
assert.equal(prevoir([cube,assembler('fin',...Array(64).fill('cube'))],'fin',64).instances,64);
const exponentiel=[cube];
while(exponentiel.length<64)exponentiel.push(repeter(String(exponentiel.length),exponentiel.at(-1).id,64));
invalide(exponentiel,'63',/objets/);

// Compléter avec des formes de taille connue pour placer chaque primitive exactement au seuil.
function auSeuil(forme,segments,limite){
  const n={id:'test',type:'primitive',forme,segments},noeuds=[n],entrees=[n.id];
  let reste=limite-primitiveScene(forme,segments).faces.length/3;
  for(const [forme,segments,triangles] of [['tore',100,10000],['cylindre',128,512]]){
    const nombre=Math.floor((reste-6)/triangles);
    if(nombre){
      noeuds.push({id:forme,type:'primitive',forme,segments},repeter('lot'+forme,forme,nombre));
      entrees.push('lot'+forme);
      reste-=nombre*triangles;
    }
  }
  while(reste){
    const segments=reste<=128?reste:Math.min(128,reste-6),id='disque'+reste;
    noeuds.push({id,type:'primitive',forme:'disque',segments});
    entrees.push(id);
    reste-=segments;
  }
  return prevoir([...noeuds,assembler('fin',...entrees)],'fin',64);
}
for(const forme of ['cube','plan','sphere','tore','cylindre','cone','disque']){
  for(const segments of [6,undefined,33,128]){
    assert(auSeuil(forme,segments,200000).instances<=64);
    assert.throws(()=>auSeuil(forme,segments,200001),/200 000 triangles/);
  }
}
console.log('Prévision OK, ordre, références, multiplicités, limites et seuils comparés aux sept primitives.');
