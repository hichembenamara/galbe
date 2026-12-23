const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const modules=['import','trianguler','polygones','normales','camera','calage','cadrage','plateau','panorama','rendu','animation','modificateurs','operations','separation','sculpture','uv','texture','scene','elements','attributs','propagation','attributs-pile','biseau','boucles',
  'glissement','pont','decoupe','perforation','ajustement','insertion','diagonale','bord','depliage','lumiere','visibilite','disparite','contacts','mesure-ancrage','commande','cinematique','dynamique','rigides','tissu','particules','semis','ancrages','toison','garnissage','pinceau','couleurs','pigment','matieres','champs','cartes-uv','fluides','trajectoire','prevision','graphe','catmull','epaisseur','surfaces','transfert-uv','transfert-peau','transfert-couleur','retopologie','ossements','mouvement','pilotes','formes','squelette','pistes-glb','prises','transfert-pose','cuisson','charniere','profil-svg','alignement','cheminement','suivi-face','attaches','construction'];
const lire=nom=>fs.readFileSync(path.join(__dirname,'..',nom));
const moteur=lire('portable/moteur.js').toString().replace('/*WASM*/',lire('dist/galbe.wasm').toString('base64'));
const source=moteur+'\n'+lire('cinema/peau.js')+'\n'+modules.map(m=>lire('studio/'+m+'.js').toString()).join('\n');
const {construireScene,commandeMaillage,ecrireScene,lireScene,evaluerScene,primitiveScene,objetScene,lireOBJ}=vm.runInThisContext('(()=>{'+source+
  '\nreturn {construireScene,commandeMaillage,ecrireScene,lireScene,evaluerScene,primitiveScene,objetScene,lireOBJ}})()');

const vide={galbeScene:1,actif:0,objets:[]},image={largeur:2,hauteur:1,pixels:'/wAAAP8A'};
const cube={action:'ajouter',forme:'cube',nom:'Socle'};
const pose={p:[0,0,20],r:[0,0,0],s:[1,1,1]};
const cles=[{...pose,t:0},{...pose,t:2,r:[0,0,180]}];
const pile=[{type:'reseau',axe:'x',valeur:2,actif:true}];
const extruder={action:'extruder',objet:1,faces:[2,3],distance:4};
const texturer={action:'texturer',objet:1,image};
const modifier={action:'regler',objet:1,rgb:[30,40,50],metal:.3,rough:.4,visible:false,pile};
const etapes=[cube,{action:'ajouter',forme:'cylindre',segments:12,nom:'Bras'},modifier,
  {action:'regler',objet:2,parent:1,cles,s:[1,2,1]},extruder,
  {action:'deplacer',objet:2,mode:'sommets',indices:[0],attendu:1,delta:[0,0,-1]},texturer,
  {action:'texturer',objet:2,source:1},{action:'dupliquer',objet:2,nom:'Bras 2'},
  {action:'supprimer',objet:2},{action:'ajouter',forme:'plan'}];
const construire=(etapes,s=vide)=>construireScene(s,{action:'construire',etapes});
const original=JSON.stringify(etapes);
const fait=construire(etapes),essai=construireScene(vide,{action:'simuler',operation:'construire',etapes});
assert.equal(essai.scene,vide);
assert.deepEqual(essai.apercu,fait.scene);
assert.deepEqual(essai.rapport,{...fait.rapport,action:'simuler',applique:false});
assert.equal(JSON.stringify(etapes),original);
assert.deepEqual(vide,{galbeScene:1,actif:0,objets:[]});
const uv=[cube,{action:'projeterUV',objet:1,mode:'boite'},{action:'transformerUV',objet:1,du:.01,angle:20},
  {action:'rangerUV',objet:1}];
assert(construire(uv).scene.objets[0].base.uv.every(x=>x>=0&&x<=1));
assert.throws(()=>construire([...uv,{action:'transformerUV',objet:1,faces:[12]}]),/indices/);
const lisse=[{action:'ajouter',forme:'sphere',segments:20},{action:'regler',objet:1,
  pile:[{type:'subdiviser',axe:'z',actif:true,valeur:1}]},{action:'appliquerPile',objet:1}];
const avant=construire(lisse).scene;
assert.equal(avant.objets[0].pile.length,0);assert.equal(avant.objets[0].base.faces.length,360*4*3);
const touche={action:'sculpter',objet:1,origine:[0,0,50],direction:[0,0,-1],rayon:9,force:.3,mode:'relief'};
const apres=construire([touche],avant).scene;
assert.notDeepEqual(apres.objets[0].base.pos,avant.objets[0].base.pos);
assert.equal(apres.objets[0].base.faces,avant.objets[0].base.faces);
assert.throws(()=>construire([{...touche,direction:[0,0,1]}],avant),/touche aucune/);
assert.throws(()=>construire([{...touche,force:2}],avant),/pinceau/);
assert.equal(fait.rapport.applique,true);
assert.equal(fait.rapport.actif,4);
assert.deepEqual(fait.rapport.etapes,[1,2,1,2,1,2,1,2,3,2,4].map((objet,i)=>({action:etapes[i].action,objet})));
assert.equal(fait.rapport.sommets,42);
assert.equal(fait.rapport.triangles,70);
const [socle,bras,plan]=fait.scene.objets;
assert.deepEqual(fait.scene.objets.map(o=>o.id),[1,3,4]);
assert.equal(bras.parent,socle.id);
assert.equal(socle.visible,false);
assert.deepEqual(socle.rgb,[30,40,50]);
assert.deepEqual(bras.cles,cles);
assert.equal(bras.base.pos[2],-16);
assert.equal(socle.texture,bras.texture);
assert.equal(plan.base.faces.length/3,2);
assert.deepEqual(evaluerScene(fait.scene,1).map(o=>o.id),[3,4]);
const texte=ecrireScene(fait.scene);
assert.equal(ecrireScene(lireScene(texte)),texte);
assert.deepEqual(construire([{action:'supprimer',objet:1}],fait.scene).scene.objets.map(o=>o.parent),[0,0]);
assert.equal(construire([{action:'dupliquer',objet:1}],fait.scene).scene.objets.at(-1).id,5);
assert.deepEqual(construire([{action:'supprimer',objet:1}],construire([cube]).scene).scene,vide);

const inverse=construire([cube,{action:'inverser',objet:1,faces:[0]}]);
assert.deepEqual([...inverse.scene.objets[0].base.faces.slice(0,3)],[3,1,2]);
assert.equal(construire([cube,{action:'supprimerFaces',objet:1,faces:[0]}]).rapport.triangles,11);
const epingle=construire([cube,texturer,{action:'epingler',objet:1,mode:'coins',indices:[0],marquer:true}]);
assert.throws(()=>construire([extruder],epingle.scene),/perdre les épingles/);
assert.throws(()=>construire([{action:'regler',objet:3,visible:false},{action:'regler',objet:1,parent:3}],fait.scene),/Étape 2 .*cycle/);
assert.equal(ecrireScene(fait.scene),texte);
assert.throws(()=>construire([{action:'texturer',objet:1,source:null},extruder,{action:'ajouter',forme:'inconnue'}],fait.scene),/Étape 3/);
assert.equal(ecrireScene(fait.scene),texte);

for(const etape of [null,{...cube,nom:null},{...cube,segments:6},{...cube,chemin:'/tmp/x'},
  {action:'regler',objet:1,parent:'1'},{action:'regler',objet:1,s:[0,1,1]},
  {action:'regler',objet:1,p:[1e6,0,0]},{action:'regler',objet:1,cles:[cles[1],cles[0]]},
  {action:'regler',objet:1,pile:[{...pile[0],valeur:0,actif:false}]},
  {action:'regler',objet:1,pile:[{...pile[0],url:'https://invalid.invalid/'}]},
  {action:'texturer',objet:1,image:{...image,chemin:'/tmp/x'}},
  {action:'biseauter',objet:1,mode:'aretes',indices:[0,0],largeur:1},
  {action:'inspecter',objet:1},{action:'simuler',operation:'texturer',objet:1,image},
  {...extruder,faces:[2,2]},{...extruder,distance:0},{...extruder,faces:[12]}]){
  assert.throws(()=>construire([cube,etape]),/Étape 2/);
}
assert.throws(()=>construire([]),/au moins une étape/);
assert.throws(()=>construire(Array(65).fill(cube)),/64 entrées/);
assert.throws(()=>construireScene(vide,{action:'simuler',operation:'regler',etapes:[cube]}),/action construire/);
assert.throws(()=>construireScene(vide,{action:'construire',etapes:[cube],sortie:'/tmp/x'}),/champ inconnu/);
const dense={action:'ajouter',forme:'tore',segments:128};
assert.throws(()=>construire(Array(13).fill(dense)),/Étape 13 .*200 000 triangles/);
const o=objetScene(1,'Dense',primitiveScene('tore',128));
const sceneDense={galbeScene:1,actif:1,objets:Array.from({length:6},(_,i)=>({...o,id:i+1}))};
assert.throws(()=>construire(Array(64).fill({action:'regler',objet:1,rough:.4}),sceneDense),/budget de construction/);
assert.throws(()=>construire([{action:'regler',objet:1,pile:[{...pile[0],valeur:8}]}],sceneDense),/Après modificateurs/);
// Les exemples « fabriquer » passent par le WebAssembly dans agent-3d.cjs.
const exemple=nom=>lireScene(fs.readFileSync(path.join(__dirname,'../examples',nom+'.galbescene'),'utf8'));
const support=construire([cube,cube]).scene,petit=construire([cube]).scene;
const repere=construire([{action:'attribuer',objet:1,mode:'sommets',type:'selection',nom:'repere',indices:[0],valeur:true}],support).scene;
const chaine=construire([cube,cube,cube,{action:'regler',objet:2,parent:1,p:[4,0,0]},
  {action:'regler',objet:3,parent:2,p:[3,0,0]}]).scene;
const chute=construire([{action:'ajouter',forme:'sphere'},{action:'regler',objet:1,p:[0,0,100]}]).scene;
const mesure=construire([{action:'regler',objet:2,p:[40,0,0]}],support).scene;
const carte=construire(uv.slice(0,2)).scene,contours=exemple('Topologie'),patron=exemple('Depliage');
const surfaces=construire([{action:'fabriquer',recette:'@ ico 18 4'},{action:'fabriquer',recette:'@ ico 12 3'}]).scene;
const fiches=require('../studio/commandes.json');
const liaison=fiches.find(f=>f.options?.action==='lier').options;
const lie=construire([liaison],support).scene;
const forme=fiches.find(f=>f.options?.action==='forme').options;
const mixage=fiches.find(f=>f.options?.action==='mixer').options;
const anime=construire([forme,mixage],support).scene;
const equerre={galbeScene:7,actif:1,objets:[objetScene(1,'Équerre',lireOBJ(lire('examples/Equerre.obj').toString(),true))]};
const extrusionOBJ={action:'extruderPolygone',objet:1,polygone:2,delta:[0,0,2]};
const intacte=ecrireScene(equerre);
assert.throws(()=>construire([modifier,extrusionOBJ],equerre),/Étape 2 .*pile/);
assert.throws(()=>construire([{action:'matiere',objet:1,faces:[4],
  matiere:{nom:'Bleu',rgb:[7,32,89],rough:.5,metal:0}},extrusionOBJ],equerre),/Étape 2 .*matières/);
assert.throws(()=>construire([{...extrusionOBJ,polygones:[2]}],equerre),/champ inconnu/);
assert.equal(ecrireScene(equerre),intacte);
const positions=petit.objets[0].base.pos;
for(let i=0;i<positions.length;i++)positions[i]*=.0002; // Arête de 0,006 mm pour la soudure à 0,01 mm.
for(const {options:q} of fiches){
  // Les sorties et les actifs liés passent par les sessions de capture.cjs et bibliotheque.cjs.
  if(!q||['fabriquer','rendre','composer','monter','suivreImages','verifierMontage','decrireActif','listerActifs','varierActif','detacherActif'].includes(q.action))continue;
  let scene=support;
  if(['deplacerPolygones','extruderPolygone'].includes(q.action))scene=equerre;
  if(q.critere==='bord'||q.action==='extruderBord')scene=construire([{action:'ajouter',forme:'plan'}]).scene;
  if(q.action==='remplirGrille')scene=construire([cube,{action:'supprimerFaces',objet:1,faces:[2,3]}]).scene;
  if(q.action==='vriller'||q.action==='colorer'&&q.masque==='Creux')scene=construire([fiches.find(f=>f.options?.nom==='Creux'&&f.options?.action==='champ').options],support).scene;
  if(q.action==='projeterUV'&&['sphere','cylindre'].includes(q.mode))scene=construire([{action:'ajouter',forme:q.mode}]).scene;
  if(['booleen','reparer','projeterSurface','remailler','reduire','niveaux','retopologiser'].includes(q.action))scene=surfaces;
  if(q.action==='champ'&&q.source.type==='surface')scene=surfaces;
  if(q.action==='champ'&&q.source.type==='texture')scene=construire([{action:'ajouter',forme:'plan'},{action:'projeterUV',objet:1,mode:'xy'},texturer]).scene;
  if(q.action==='transfererCouleur')scene=construire([{action:'colorer',objet:1,mode:'sommets',nom:'Source',rgb:[71,170,154]}],support).scene;
  if(q.action==='retirerAttribut'||q.selection==='repere')scene=repere;
  if(q.soudure==='distance')scene=petit;
  if(q.action==='sculpter')scene=avant;
  if(q.action==='peindre')scene=q.cible.canal?carte:q.cible.os!==undefined?lie:support;
  if(['memoriserUV','cuireMatiere'].includes(q.action))scene=carte;
  if(['activerUV','retirerUV'].includes(q.action))scene=construire([{action:'memoriserUV',objet:1,nom:q.nom}],carte).scene;
  if(q.action==='relier'||q.type==='bords')scene=contours;
  if(q.action==='deplier')scene=patron;
  if(['epingler','coutures','transformerUV'].includes(q.action)||['epingles','limitesUV'].includes(q.type)||q.damier)scene=carte;
  if(['enveloppes','peser','articuler','cinematiqueOs','delier'].includes(q.action))scene=lie;
  if(q.action==='garnir'&&q.suivi)scene=lie;
  if(q.action==='appliquerPrise')scene=construire([{action:'dupliquer',objet:1}],lie).scene;
  if(['mixer','poidsForme','retirerMouvement'].includes(q.action))scene=anime;
  if(q.action==='retirerForme')scene=construire([forme],support).scene;
  if(q.action==='charniere'&&q.arret)scene=mesure;
  if(q.action==='cuireSurface')scene=construire([{action:'fabriquer',recette:'@ grille 4 4 30 30'},
    {action:'fabriquer',recette:'@ grille 2 2 30 30'},{action:'projeterUV',objet:2,mode:'xy'}]).scene;
  if(q.action==='cinematique')scene=chaine;
  if(q.action==='dynamique'||q.action==='particules'||q.action==='rigides'&&!q.liaisons)scene=chute;
  if(q.action==='rigides'&&q.liaisons)scene=construire([{action:'regler',objet:2,p:[0,0,-18]}],support).scene;
  if(q.action==='tissu'&&q.autoCollision)scene=construire(require('../examples/Pli.json').etapes.slice(0,7)).scene;
  else if(q.action==='tissu')scene=construire([{action:'fabriquer',recette:'@ grille 13 11 96 80'}]).scene;
  if(q.action==='calerCamera'||q.action==='cadrerCamera')scene=construire([fiches.find(f=>f.options?.plateau?.camera).options],support).scene;
  if(q.action==='mesurer'){
    const {distanceMm,objets}=commandeMaillage(mesure,q).rapport;
    assert.equal(distanceMm,40);
    assert.equal(objets[0].volumeSigneMm3,27000);
  }else if(q.action==='ecartSurface')commandeMaillage(surfaces,q);
  else if(q.action==='mesurerContact'){
    const {poses}=commandeMaillage(mesure,q).rapport;
    assert(poses.every(p=>p.etat==='separe'&&p.distanceMm===10));
  }
  else if(q.action==='mesurerVisibilite'){
    const camera=fiches.find(f=>f.options?.plateau?.camera).options;
    const {poses}=commandeMaillage(construire([cube,camera]).scene,q).rapport;
    assert(poses.every(p=>p.visibilite===1&&p.iou>0));
  }
  else if(q.action==='mesurerStereo'){
    const camera=fiches.find(f=>f.options?.plateau?.camera).options;
    const r=commandeMaillage(construire([cube,camera]).scene,q).rapport;
    assert.equal(r.poses.length,2);
    assert(r.verticaleMaxPx<1e-8);
  }
  else if(q.action==='mesurerCadrage'){
    const camera=fiches.find(f=>f.options?.plateau?.camera).options;
    assert.deepEqual(commandeMaillage(construire([camera],support).scene,q).rapport.points[0].ecran,[320,240]);
  }
  else if(q.action==='couperPlan')assert.equal(construire([q],scene).rapport.etapes[0].section.aireMm2,900);
  else if(q.action==='capturerPrise')assert.equal(commandeMaillage(lie,q).rapport.prise.os.length,2);
  else if(q.action==='mesurerAncrage')assert.equal(commandeMaillage(support,q).rapport.controles,61);
  else if(q.action==='mesurerPose')assert.equal(commandeMaillage(lie,q).rapport.os.length,2);
  else if(q.action==='selectionner'&&!q.critere||q.action==='echantillonnerRail')commandeMaillage(scene,q);
  else construire([q],scene);
}
console.log('Construction OK, primitives, poses et clés, maillage et textures, exemples du guide, atomicité et limites.');
