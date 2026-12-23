// Les mêmes entrées V11 traversent le lecteur, l'historique, les contrôles d'agent et le rendu.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process'),vm=require('node:vm');
const agent=process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'plateau-'));
const {construireScene,ecrireScene,lireScene,reunirScene,evaluerScene}=vm.runInThisContext('(()=>{'+
  ['plateau','camera','rendu','animation','uv','texture','modificateurs','scene','elements','attributs','commande','construction','squelette']
  .map(n=>fs.readFileSync(path.join(__dirname,'../studio',n+'.js'),'utf8')).join('\n')+
  '\nreturn {construireScene,ecrireScene,lireScene,reunirScene,evaluerScene}})()');
const camera={nom:'Produit',position:[50,-100,50],cible:[0,0,0],capteur:36,focale:45,roulis:3};
const spot={nom:'Clé',type:'spot',position:[-20,-60,190],cible:[0,0,0],interieur:15,exterieur:25,rgb:[255,205,170],intensite:50};
const plateau={camera,lumieres:[spot],environnement:{rgb:[172,200,255],intensite:.3,sol:false}};
const poser=plateau=>({action:'plateau',plateau}),cube={action:'ajouter',forme:'cube'};
const peindre=(matiere,faces)=>({action:'matiere',objet:1,faces,matiere});
const m={nom:'Émail',rgb:[219,50,21],metal:.45,rough:.25};
const lot=(...etapes)=>({action:'construire',etapes});
const vide={galbeScene:1,actif:0,objets:[]},partir=(s,...etapes)=>construireScene(s,lot(...etapes)).scene;
const liste=[poser(plateau),cube,{action:'projeterUV',objet:1,mode:'boite'},
  {action:'attribuer',objet:1,mode:'faces',nom:'haut',type:'selection',indices:[2,3],valeur:true},
  {action:'matiere',objet:1,matiere:m,selection:'haut',attendu:2},peindre('Émail',[4])];
const scene=partir(vide,...liste),texte=ecrireScene(scene);
assert.equal(scene.galbeScene,11);
assert.equal(ecrireScene(lireScene(texte)),texte);
assert.deepEqual([...scene.objets[0].affectation],[0,0,1,1,1,0,0,0,0,0,0,0]);
const simulation=construireScene(vide,{action:'simuler',operation:'construire',etapes:liste});
assert.equal(simulation.scene,vide);assert.equal(ecrireScene(simulation.apercu),texte);
for(const p of [{},false,{camera:{...camera,focale:0}},{camera:{...camera,roulis:Infinity}},
  {camera:{...camera,position:camera.cible}},{camera:{...camera,capteur:'36'}},{camera,chemin:'externe'},
  {lumieres:[spot,spot]},{lumieres:[{...spot,interieur:26}]},{lumieres:[{...spot,type:'point'}]},
  {lumieres:[{...spot,intensite:-1}]},{lumieres:Array(9).fill(spot)},{environnement:{...plateau.environnement,sol:1}}])
  assert.throws(()=>partir(scene,poser(p)),/Plateau/);
for(const e of [peindre('Bois',[3]),peindre(m,[0]),peindre(null,[4,4]),peindre(null,[-1]),peindre(null,[12]),
  {action:'inverser',objet:1,faces:[2]},{action:'regler',objet:1,pile:[{type:'subdiviser',axe:'z',actif:true,valeur:1}]}])
  assert.throws(()=>partir(scene,e));
for(const f of [s=>s.objets[0].affectation[0]=256,s=>s.objets[0].affectation.pop(),s=>s.objets[0].matieres[0].rough=0,
  s=>s.objets[0].matieres[0].url='a',s=>s.plateau.lumieres[0].rgb[1]=.5,s=>s.galbeScene=10]){
  const s=JSON.parse(texte);f(s);assert.throws(()=>lireScene(JSON.stringify(s)));
}
const nu=partir(scene,peindre(null),poser(null));
assert.equal(nu.galbeScene,8);assert(!nu.objets[0].matieres&&!nu.plateau);
assert.equal(ecrireScene(scene),texte);
const colorer=Array.from({length:12},(_,i)=>peindre({...m,nom:'Teinte '+i},[i]));
const groupe=partir(vide,cube,...colorer,...Array(31).fill({action:'dupliquer',objet:1}));
const mesh=reunirScene(evaluerScene(groupe));
assert.equal(mesh.palette.length,32);assert.equal(mesh.indices.at(-1),31);
assert.equal(mesh.indicesMatieres.at(-1),415);assert.equal(mesh.matieres.length,416);
const fichier=nom=>path.join(dir,nom);
const mesure={action:'mesurerCadrage',points:[[0,0,0]],margePx:5};
const demandes=[
  [0,lot(...liste),[{...mesure,margePx:400}]], [0,lot(...liste),[mesure]],
  [1,{action:'inspecter',objet:1,mode:'faces'}],[1,{action:'exporter',nom:'v11.galbescene'}],
  [1,lot(peindre(null),poser(null))],[2,{action:'annuler'}],[3,{action:'inspecter'}],
  [3,{action:'exporter',nom:'retour.galbescene'}],[3,{action:'rendre',nom:'petit.png',largeur:96}],
  [3,{action:'rendre',nom:'iso.png',largeur:96,vue:'iso'}],
  [3,{action:'rendre',nom:'film.apng',largeur:96,debut:0,fin:1,fps:3,echantillons:1}]];
try{
  const input=demandes.map(([revision,requete,controles],id)=>JSON.stringify({id,revision,requete,controles})).join('\n');
  const r=spawnSync(process.execPath,[agent,'--session','--dossier',dir],{input,encoding:'utf8',timeout:30000});
  assert.equal(r.status,0,r.stderr);
  const a=r.stdout.trim().split('\n').map(l=>JSON.parse(l));
  assert.equal(a.length,demandes.length);assert.equal(a[0].revision,0);assert.match(a[0].erreur,/marge/);
  for(const x of a.slice(1))assert(x.ok,x.erreur);
  assert.deepEqual(a[1].rapport.controles[0].points[0].ecran,[320,240]);
  assert.equal(a[2].rapport.elements[2].matiere,1);assert.deepEqual(a[6].rapport.plateau,plateau);
  for(const n of ['v11','retour'])assert.equal(fs.readFileSync(fichier(n+'.galbescene'),'utf8'),texte);
  assert.equal(a[8].rapport.vue,'camera');assert.equal(a[9].rapport.vue,'iso');
  assert.equal(a[10].rapport.images,3);
  assert.notDeepEqual(fs.readFileSync(fichier('petit.png')),fs.readFileSync(fichier('iso.png')));
}finally{fs.rmSync(dir,{recursive:true,force:true})}
console.log('Plateau V11, 416 emplacements, simulations, historique, validation du cadre, PNG et APNG OK.');
