'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['rendu','camera','plateau','modificateurs','animation','uv','scene','lumiere','visibilite'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});

const w=64,h=48,cam={nom:'Dessus',position:[0,0,64],cible:[0,0,0],focale:32,capteur:32,roulis:0};
const vue={t:.25,az:0,el:0,zoom:1,mid:[0,0,0],diam:40,pan:[0,0],soleil:0,fond:'studio',largeur:512};
const scene=(...objets)=>({galbeScene:versionScene(objets,101,{camera:cam}),prochainObjet:101,actif:objets[0].id,
  objets,vue,plateau:{camera:cam}});
function plaque(id,x0,x1,y0,y1,z){
  return objetScene(id,'Plaque '+id,{pos:Float64Array.of(x0,y0,z,x1,y0,z,x1,y1,z,x0,y1,z),
    faces:Uint32Array.of(0,1,2,0,2,3)});
}
const piece=plaque(91,-12,12,-8,8,0),cache=plaque(13,-6,0,-4,4,32);
cache.cles=[0,1].map(t=>({t,p:[30*t,0,0],r:[0,0,0],s:[1,1,1]}));
const plateau=scene(piece,cache),original=structuredClone(plateau);
const base={action:'mesurerVisibilite',objet:91,largeur:w,temps:0};
const mesure=(s,req={})=>mesurerVisibilite(s,{...base,...req}).rapport.poses[0];
const rect=(x0,y0,x1,y1)=>[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
const requete={...base,temps:[0,1],cible:rect(20,16,44,32),minVisible:.5,minIoU:.5,minPixels:192};
const {scene:source,rapport}=mesurerVisibilite(plateau,requete);
assert.equal(source,plateau);assert.deepEqual(source,original);
assert.deepEqual(rapport.poses,[
  {temps:0,projetes:384,visibles:192,occultes:192,visibilite:.5,occultants:[{objet:13,pixels:192}],
    bornesPx:{min:[32,16],max:[43,31]},intersection:192,union:384,iou:.5,manquants:192,excedents:0,ecartPx:192,
    bornesEcartPx:{min:[20,16],max:[31,31]}},
  {temps:1,projetes:384,visibles:384,occultes:0,visibilite:1,occultants:[],
    bornesPx:{min:[20,16],max:[43,31]},intersection:384,union:384,iou:1,manquants:0,excedents:0,ecartPx:0,bornesEcartPx:null}
]);
const autre=mesure(plateau,{cible:rect(34,14,46,24)});
assert.deepEqual([autre.intersection,autre.manquants,autre.excedents,autre.union,autre.ecartPx],[80,40,112,232,152]);
assert.deepEqual(autre.bornesEcartPx,{min:[32,14],max:[45,31]});
const cibleL=[[20,16],[44,16],[44,20],[32,20],[32,32],[20,32]];
assert.deepEqual(mesure(plateau,{cible:cibleL}),mesure(plateau,{cible:cibleL.toReversed()}));
assert.equal(mesure(plateau,{cible:cibleL}).intersection,48);
assert.equal(mesure(plateau,{cible:rect(32.5,16.5,44.5,32.5)}).iou,1);
for(const [cle,valeur] of [['minVisible',.51],['minPixels',193],['minIoU',.51]])
  assert.throws(()=>mesure(plateau,{...requete,[cle]:valeur}),new RegExp('91.*0 s.*'+cle));
assert.equal(mesure(plateau,{temps:undefined}).temps,.25);
assert.equal(mesure({...plateau,vue:undefined},{temps:undefined}).temps,0);
const masque=mesure(scene({...piece,visible:false},cache));
assert.equal(masque.visibilite,0);assert.equal(masque.bornesPx,null);
assert.equal(mesure(scene({...piece,p:[0,0,80]})).projetes,0);
assert.throws(()=>mesure(scene({...piece,visible:false}),{cible:rect(0,0,.1,.1)}),/Union vide/);
const face={nom:'Verre',rgb:[196,230,252],metal:0,rough:.4,opacite:0};
const vitre={...cache,opacite:.1,matieres:[face],affectation:Uint8Array.of(0,1)};
const fantome={...plaque(7,-12,12,-8,8,48),opacite:0};
const opaque=plaque(32,0,3,-4,4,32);
const partielle=scene(fantome,vitre,opaque,piece);
const pose=mesure(partielle),cibles=evaluerScene(partielle,0);
const passe={meta:{largeur:w},objet:new Uint32Array(w*h),matiere:new Uint16Array(w*h),profondeur:new Float32Array(w*h),
  couverture:new Float64Array(w*h),...Object.fromEntries(['normale','premier','fond'].map(k=>[k,new Float64Array(3*w*h)]))};
creerRendu(reunirScene(cibles),cameraPerspective(w,h,cam),{passes:passe,x0:0,y0:0,samples:4,background:'transparent'})(0,h);
assert.equal(pose.visibles,passe.objet.filter(id=>id===91).length);
assert.deepEqual(pose.occultants,[13,32].map(id=>({objet:id,pixels:passe.objet.filter(v=>v===id).length}))
  .sort((a,b)=>b.pixels-a.pixels||a.objet-b.objet));
assert.equal(pose.occultants.length,2);
assert.equal(mesure(scene({...piece,opacite:0})).projetes,0);
const trou={...piece,opacite:0,matieres:[{...face,opacite:.01}],affectation:Uint8Array.of(0,1)};
assert(mesure(scene(trou)).projetes>100&&mesure(scene(trou)).projetes<250);
const doublon=scene({...piece,id:99},piece);
assert.equal(mesure(doublon).visibles,0);
assert.equal(mesure(doublon).occultants[0].objet,99);
for(const options of [{extra:0},{action:'autre'},{objet:'91'},{objet:5},{largeur:31},{largeur:1601},{largeur:32.5},
  {temps:[]},{temps:[0,0]},{temps:-.1},{temps:null},{temps:[10,9]},{temps:Array(62).fill(0)},{temps:[NaN]},
  {minPixels:-1},{minPixels:1.5},{minIoU:0},{minVisible:-.1},{minVisible:1.1},{cible:null},{cible:Array(129)},
  {cible:[[0,0],[4,4],[0,4],[4,0]]},{cible:[[0,0],[4,4],[2,2],[4,0]]},{cible:rect(0,-1,2,2)},
  {cible:[[0,0],[4,0],[4,4],[2,0],[0,4]]},{cible:[[0,0],[1,1],[2,2]]},{cible:[[0,0],[1,1],[2,1],[0,0]]}])
  assert.throws(()=>mesure(plateau,options));
assert.throws(()=>mesure({...plateau,plateau:undefined}),/Caméra/);
const instants=Array.from({length:61},(_,i)=>i/6);
assert.throws(()=>mesure(plateau,{largeur:1600,temps:instants}),/Budget/);
const lourde={...piece,base:{pos:{length:300000},faces:{length:300000}}};
assert.throws(()=>mesure(scene(lourde),{temps:instants}),/Budget.*sommets/);
assert.deepEqual(plateau,original);
console.log('Visibilité mesurée sur poses, seuils, silhouettes, occultants, transparences de face et comparaison à la passe objet OK.');
