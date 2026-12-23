const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['texture','matieres'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});

const objet={id:1,base:{faces:Uint32Array.of(0,1,2),uv:Float32Array.of(0,0,1,0,0,1)},damier:true};
const constante={id:'uni',type:'constante',valeur:.125};
const noeuds=[
  {id:'mix',type:'melange',a:'produit',b:'uni',facteur:'somme'},
  {id:'produit',type:'produit',a:'rampe',b:'vague'},
  {id:'rampe',type:'rampe',a:'bruit',min:.9,max:.1},
  {id:'vague',type:'onde',cyclesU:-128,cyclesV:128,phase:-.5,modulation:'cellules',force:16},
  constante,{id:'bruit',type:'bruit',frequence:1,graine:4294967295},
  {id:'cellules',type:'voronoi',frequence:128,graine:0},
  {id:'somme',type:'somme',a:'uni',b:'uni'}
];
const sortie={couleur:'mix',rugosite:'uni',relief:'vague',force:2,couleurs:[[1,2,3],[253,254,255]]};
const etape={action:'cuireMatiere',objet:1,largeur:3,hauteur:2,noeuds,sortie};
let programme,sortieMoteur,appels=0;
global.motifsRattle=(w,h,p)=>{
  appels++;programme=p;
  sortieMoteur=Uint8Array.from({length:9*w*h},(_,i)=>i);
  return sortieMoteur;
};
const cuire=(e=etape,o=objet,objets=[o],compter=()=>{})=>cuireMatiere(objets,o,e,compter);
const original=structuredClone(etape);
const fait=cuire(etape,objet,[objet],cout=>{assert.equal(cout,66);assert.equal(appels,0)});
assert.deepEqual(etape,original);
assert.deepEqual(fait.rapport,{largeur:3,hauteur:2,noeuds:8,octets:54});
assert(programme instanceof Float64Array);
assert.deepEqual([...programme],[
  [0,.125],[1,1,4294967295],[6,1,.9,.1],[2,128,0],[3,-128,128,-.5,3,16],
  [5,2,4],[7,0,0],[4,5,0,6],[8,7,0,4,2,1,2,3,253,254,255]
].flatMap(args=>[...args,...Array(12-args.length).fill(0)]));
assert.equal(fait.objet.base,objet.base);assert.equal(objet.damier,true);assert.equal(fait.objet.damier,false);
const canaux=['texture','carteRugosite','carteNormale'];
sortieMoteur.fill(0);
for(const [i,cle] of canaux.entries()){
  assert.equal(objet[cle],undefined);
  assert.deepEqual(fait.objet[cle],{largeur:3,hauteur:2,pixels:Uint8Array.from({length:18},(_,j)=>18*i+j)});
}
assert.deepEqual(cuire(),fait);

const simple={...etape,noeuds:[constante],sortie:{...sortie,couleur:'uni',relief:'uni'}};
const initial=appels;
for(const champs of [
  {objet:'1'},{objet:2},{action:'autre'},{extra:1},{remplacer:0},{largeur:1},{hauteur:1025},{largeur:2.5},
  {noeuds:[]},{noeuds:Array(65).fill(constante)},{noeuds:[constante,constante]},
  {noeuds:[constante,{id:'orphelin',type:'produit',a:'inconnu',b:'uni'}]},
  {noeuds:[constante,{id:'x',type:'produit',a:'y',b:'uni'},{id:'y',type:'somme',a:'x',b:'x'}]},
  ...[null,{id:'uni',type:'constructor'},{...constante,valeur:1.01},{...constante,extra:1},
    {...constante,id:''},{id:'uni',type:'bruit',frequence:1.5,graine:0},
    {id:'uni',type:'voronoi',frequence:8,graine:2**32},
    {id:'uni',type:'onde',cyclesU:0,cyclesV:1,phase:0,force:1},
    {id:'uni',type:'rampe',a:'uni',min:.5,max:.5}].map(n=>({noeuds:[n]})),
  ...[{couleur:'absent'},{rugosite:1},{force:9},{force:undefined},{couleurs:[[1,2,3],[1,2,256]]},
    {couleurs:[[0,0,0],Array(3)]},{couleurs:[]},{extra:1}].map(s=>({sortie:{...simple.sortie,...s}}))
])assert.throws(()=>cuire({...simple,...champs}));
assert.throws(()=>cuire(etape,{...objet,base:{faces:objet.base.faces}}),/UV/);
assert.throws(()=>cuire(etape,{...objet,base:{...objet.base,uv:new Float32Array(2)}}),/UV/);
for(const cle of canaux)assert.throws(()=>cuire({...etape,remplacer:false},{...objet,[cle]:fait.objet[cle]}),/existe/);
assert.throws(()=>cuire({...etape,largeur:1024,hauteur:1024}),/budget/);
assert.throws(()=>cuire(etape,objet,[objet],()=>{throw Error('budget transaction')}),/transaction/);
assert.equal(appels,initial);

// Deux références vers la même grande carte ne consomment qu’une fois son poids.
const grande={largeur:2048,hauteur:2048,pixels:new Uint8Array(2048*2048*3)};
const partagee={...objet,id:2,texture:grande,carteNormale:grande};
const cible={...objet,texture:grande,carteRugosite:{...grande,pixels:grande.pixels.slice()}};
const remplacement={...simple,remplacer:true};
assert.deepEqual(cuire(remplacement,cible,[cible,partagee]).objet.texture,fait.objet.texture);
assert.equal(cible.texture,partagee.texture);assert.equal(partagee.carteNormale,grande);
assert.equal(grande.pixels[1],0);assert.equal(cible.carteRugosite.pixels[1],0);
const avant=appels;
assert.throws(()=>cuire(remplacement,cible,[cible,partagee,{...objet,id:3,texture:cible.carteRugosite}]),/24 Mio/);
assert.equal(appels,avant);
const maximum=Array.from({length:64},(_,i)=>({...constante,id:'n'+i}));
assert.equal(cuire({...simple,noeuds:maximum,sortie:{...sortie,couleur:'n63',rugosite:'n1',relief:'n0'}}).rapport.noeuds,64);
global.motifsRattle=()=>new Uint8Array(2);
assert.throws(()=>cuire(remplacement,cible,[cible,partagee]),/pixels/);
assert.equal(cible.texture,grande);
console.log('Cuisson de matière : programme, dépendances, sorties RVB, budgets et remplacement OK.');
