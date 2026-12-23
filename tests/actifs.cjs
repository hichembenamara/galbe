const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const lire=f=>fs.readFileSync(path.join(__dirname,'..',f));
const modules=['rendu','animation','modificateurs','uv','texture','prevision','graphe','matieres','formes','ossements','mouvement','squelette','scene'];
const calcul=lire('portable/moteur.js').toString().replace('/*WASM*/',lire('dist/galbe.wasm').toString('base64'));
const {objetScene,primitiveScene,projeterUV,appliquerActif,ecrireScene,lireScene}=new Function('require',
  [calcul,...modules.map(m=>lire('studio/'+m+'.js')),lire('studio/actifs.cjs'),
   'return {objetScene,primitiveScene,projeterUV,appliquerActif,ecrireScene,lireScene}'].join('\n'))(require);

const plan=projeterUV(primitiveScene('plan'),'xy'),base=primitiveScene('cube');
plan.pos[2]=-0;
const graphe={action:'graphe',noeuds:[{id:'p',type:'primitive',forme:'cube'},
  {id:'deux',type:'assembler',entrees:['p','p']}],sortie:'deux'};
const enfant={...objetScene(8,'Enfant',base),parent:50,generateur:{ids:[8,12],source:JSON.stringify(graphe)}};
const autre={...objetScene(12,'Autre',base),base:enfant.base};
const racine={...objetScene(50,'Racine',plan),texture:{pixels:Uint8Array.of(101,102,103),hauteur:1,largeur:1},
  formes:[{nom:'Lever',poids:.5,indices:Uint32Array.of(0),delta:Float64Array.of(0,0,1)}],
  squelette:{os:[{nom:'Os',parent:-1,tete:[0,0,0],queue:[0,0,1],rayon:2,cles:[]}],ik:[],
    exposant:2,indices:new Uint8Array(16),poids:Float32Array.from({length:16},(_,i)=>Number(i%4===0))}};
const fichier={galbeScene:10,prochainObjet:60,actif:50,objets:[enfant,racine,autre]};
const source={nom:'module.galbescene',empreinte:'a'.repeat(64),scene:fichier};
const source2={...source,empreinte:'b'.repeat(64),scene:{...fichier,objets:[autre,enfant,{...racine,rough:.8,nom:'Racine neuve'}]}};
const sourceAvant=ecrireScene(fichier);
const vide={galbeScene:8,prochainObjet:61,actif:0,objets:[]};
const inserer=(scene,s=source)=>appliquerActif(scene,{action:'lierActif',source:s.nom,empreinte:s.empreinte},s).scene;
const liste=scene=>appliquerActif(scene,{action:'listerActifs'},null).rapport.actifs;
const varier=(scene,objet,reglages)=>appliquerActif(scene,{action:'varierActif',actif:61,objet,reglages},null).scene;
const maj=(scene,s=source2,precedente=source.empreinte)=>appliquerActif(scene,
  {action:'actualiserActif',actif:61,precedente,empreinte:s.empreinte},s).scene;
const detacher=(scene,actif=61)=>appliquerActif(scene,{action:'detacherActif',actif},null).scene;

const lie=inserer(vide);
assert.equal(lie.galbeScene,13);
assert.equal(lie.prochainObjet,64);
assert.deepEqual(lie.objets.map(o=>[o.id,o.parent]),[[61,62],[62,0],[63,0]]);
assert.deepEqual(lie.objets[0].generateur.ids,[61,63]);
const propre=varier(lie,62,{nom:'Ma racine',p:[1,2,3],rgb:[1,2,3],opacite:.25,visible:false});
const relu=lireScene(ecrireScene(propre));
assert.equal(liste(relu)[0].modifie,false);
assert.equal(liste(lie)[0].liens[1].propres.length,0);
assert.deepEqual(relu.objets[1].squelette,racine.squelette);
assert.deepEqual(relu.objets[1].formes,racine.formes);
assert.deepEqual(relu.objets[1].texture,racine.texture);
const deux=inserer(relu,{...source,scene:lireScene(sourceAvant)});
assert.deepEqual(deux.objets.map(o=>o.id),[61,62,63,64,65,66]);
assert.equal(deux.objets[0].base,deux.objets[2].base);
assert.equal(deux.objets[0].base,deux.objets[3].base);
assert.equal(deux.objets[1].texture,deux.objets[4].texture);
assert.equal(deux.objets[1].base,deux.objets[4].base);
const neuf=maj(deux);
assert.deepEqual(neuf.objets.map(o=>o.id),[61,62,63,64,65,66]);
assert.equal(neuf.objets[1].nom,'Ma racine');assert.equal(neuf.objets[1].rough,.8);
assert.deepEqual(neuf.objets[1].p,[1,2,3]);assert.equal(neuf.objets[4].rough,racine.rough);
assert.deepEqual(liste(lireScene(ecrireScene(neuf))).map(a=>a.modifie),[false,false]);

const retouche={...relu,objets:relu.objets.map(o=>o.id===62?{...o,groupe:'Retouche'}:o)};
assert.equal(liste(retouche)[0].modifie,true);
assert.throws(()=>maj(retouche),/modifié/);
assert.throws(()=>varier(retouche,62,{metal:1}),/modifié/);
const copie=structuredClone(relu);
copie.objets[1].texture.pixels[1]++;
assert.equal(liste(copie)[0].modifie,true);
const ajouteApresRetouche=inserer(copie,{...source,scene:lireScene(sourceAvant)});
assert.equal(ajouteApresRetouche.objets[4].base,copie.objets[1].base);
assert.notEqual(ajouteApresRetouche.objets[4].texture,copie.objets[1].texture);
assert.deepEqual(ajouteApresRetouche.objets[4].texture,racine.texture);
const detache=detacher(retouche);
assert.equal(detache.objets[1].groupe,'Retouche');assert.deepEqual(liste(detache),[]);
assert.equal(detache.prochainObjet,64);assert.equal(detache.galbeScene,12);
assert.throws(()=>inserer(vide,{...source,scene:relu}),/imbriqués/);
assert.throws(()=>maj(propre,source2,'c'.repeat(64)),/précédente/);
assert.throws(()=>maj(propre,{...source2,nom:'autre.galbescene'}),/Source/);
assert.throws(()=>maj(propre,{...source2,scene:{...fichier,objets:[enfant,{...racine,id:51},autre]
  .map(o=>o.parent===50?{...o,parent:51}:o),actif:51}}),/identifiants/);
const anime={...racine,cles:[{t:0,p:racine.p,r:racine.r,s:racine.s}]};
assert.throws(()=>maj(propre,{...source2,scene:{...fichier,objets:[enfant,anime,autre]}}),/racine non animée/);
assert.throws(()=>varier(lie,61,{r:[0,0,10]}),/racine non animée/);
for(const reglages of [{base},null,{},[],{opacite:2},{visible:0},{metal:-1},{rough:0},{p:[0,0]},{nom:''},{rgb:[0,0,256]}])
  assert.throws(()=>varier(lie,62,reglages));
assert.throws(()=>varier(lie,99,{nom:'ailleurs'}),/partie/);
for(const q of [{action:'listerActifs',objet:4},{action:'detacherActif',actif:'61'},
  {action:'actualiserActif',actif:61,precedente:source.empreinte},{action:'lierActif',source:source.nom,empreinte:'x'}])
  assert.throws(()=>appliquerActif(lie,q,source));
const ancien={nom:'plan.galbescene',empreinte:source.empreinte,scene:{galbeScene:1,actif:12,objets:[autre]}};
const glb={...source,nom:'module.glb'};
for(const s of [glb,ancien]){
  const importe=inserer(vide,s);
  assert.equal(importe.actifs[0].version,s===glb?0:1);
  assert.throws(()=>maj(importe,s),/V8/);assert.deepEqual(liste(detacher(importe)),[]);
}
assert.equal(ecrireScene(fichier),sourceAvant);assert.deepEqual(vide.objets,[]);
console.log('Actifs OK — identifiants, bases partagées, variantes, relecture V13, mises à jour et refus sans mutation.');
