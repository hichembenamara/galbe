'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const racine=path.join(__dirname,'..');
const {lireScene,ecrireScene,evaluerScene,traiterOrdre,contratAgent,exporterSceneAnimee}=
  require(process.env.GALBE_AGENT||path.join(racine,'dist/galbe-agent.cjs'));
const vide={galbeScene:1,actif:0,objets:[]};
for(const nom of ['Capteur','CoquePile']){
  const recette=JSON.parse(fs.readFileSync(path.join(racine,'examples',nom+'.json')));
  const simulation=traiterOrdre(vide,{...recette,action:'simuler',operation:'construire'});
  assert.equal(simulation.scene,vide);assert.deepEqual(vide.objets,[]);
  const {scene}=traiterOrdre(vide,recette),texte=ecrireScene(scene);
  assert.equal(texte,ecrireScene(simulation.apercu));
  assert.equal(scene.galbeScene,18);
  const copie=lireScene(texte);
  assert.equal(ecrireScene(copie),texte);
  const cache=new Map();
  for(const t of [1,.5,2,0])assert.deepEqual(evaluerScene(copie,t,0,cache),evaluerScene(scene,t));
  const glb=exporterSceneAnimee(copie);
  assert.deepEqual(glb,exporterSceneAnimee(scene));
  assert.equal(ecrireScene(copie),texte);
  const modifie=JSON.parse(texte);
  assert.throws(()=>lireScene(JSON.stringify({...modifie,galbeScene:17})),/format/);
  const inspection=traiterOrdre(copie,{action:'inspecter'}).rapport.objets;
  if(nom==='Capteur'){
    assert.equal(inspection[1].attache.cible,1);
    const {action,...parametres}=recette.etapes.find(e=>e.action==='attacherFace');
    const mesure=traiterOrdre(copie,{...parametres,action:'mesurerAncrage',toleranceMm:1e-8}).rapport;
    assert.equal(mesure.controles,121);
    for(const o of modifie.objets)if(o.attache)o.attache.triangleCible[1]++;
    assert.throws(()=>lireScene(JSON.stringify(modifie)),/topologie/);
    const pose=traiterOrdre(copie,{action:'mesurerMouvement',objet:2,temps:.5}).rapport;
    evaluerScene(copie,.5,0,cache);
    assert.deepEqual(pose.canaux.p,cache.get(2).pose.p);
  }else{
    assert.equal(inspection[0].pile[0].attendu,32);
    modifie.objets[0].pile[0].decalage=1;
    assert.throws(()=>lireScene(JSON.stringify(modifie)),/champ/i);
    const appliquee=traiterOrdre(scene,{action:'construire',etapes:[{action:'appliquerPile',objet:1}]}).scene;
    const mesure={action:'mesurerPose',temps:.6,objet:1,sommets:[0,23,1000,1121]};
    assert.deepEqual(traiterOrdre(copie,mesure).rapport,traiterOrdre(appliquee,mesure).rapport);
    assert.deepEqual(glb,exporterSceneAnimee(appliquee));
  }

}
assert(contratAgent('regler').schema.properties.pile.items.oneOf.length>=3);
console.log('API locale, simulation, contrôle des attaches et des poids vérifiés.');
