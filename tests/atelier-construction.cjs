// Exercice de l’atelier complet hors ligne, même JSON que le moteur d’agent.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {env}=process,engine=process.argv[2]||'chromium';
async function main(){
  const navigateur=await require(env.PLAYWRIGHT||'playwright')[engine].launch({executablePath:env.BROWSER_PATH});
  const p=await navigateur.newPage({viewport:{width:1366,height:840}}),erreurs=[];
  p.on('dialog',d=>d.accept());p.on('pageerror',e=>erreurs.push(e.message));
  p.on('request',r=>{if(/^https?:/.test(r.url()))erreurs.push(r.url())});
  p.setDefaultTimeout(14000);
  const el=id=>p.locator('#'+id),clic=id=>el(id).click(),texte=id=>el(id).textContent();
  const modele=fs.readFileSync(path.resolve(__dirname,'../examples/Turbine.json'),'utf8');
  const sauver=async(id)=>{
    const [d]=await Promise.all([p.waitForEvent('download'),clic(id)]);
    const b=fs.readFileSync(await d.path());
    return id==='sauverScene'?JSON.parse(b):b;
  };
  try{
    await p.goto(pathToFileURL(env.GALBE_HTML||path.resolve(__dirname,'../dist/galbe.html')).href);
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.length);
    await el('examples').selectOption({label:'Vase · révolution'});
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.replace(/\s/g,'').startsWith('1440triangles'));
    assert(await el('detail').isDisabled());assert(await el('move').isDisabled());
    await p.locator('#props input').first().fill('24');
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.startsWith('720 '));
    await el('examples').selectOption({label:'Turbine · réseau radial'});
    await p.locator('#steps button').last().click();
    assert.match(await texte('props'),/Réseau radial/);
    await p.locator('#props input').first().fill('6');
    assert.match(await el('recipe').inputValue(),/! radial 6 30 0/);
    await el('examples').selectOption({label:'Rotule · booléens'});
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.replace(/\s/g,'').startsWith('5696triangles'));
    await p.locator('#props details input').nth(1).fill('45');
    assert.match(await el('recipe').inputValue(),/rot 0 45 0/);
    await p.waitForFunction(()=>!document.querySelector('#project').disabled);
    await clic('scene');const initial=await sauver('sauverScene');
    await p.locator('#guideScene summary').click();
    await el('filtreOutils').fill('biseauter');
    assert.match(await texte('fichesScene'),/B en mode Arêtes/);
    assert.equal(JSON.parse(await p.locator('#fichesScene code').first().textContent()).segments,3);
    await el('filtreOutils').fill('bezier');
    assert.match(await texte('fichesScene'),/@ bezier/);
    await el('filtreOutils').fill('introuvable');
    assert.equal(await texte('fichesScene'),'');
    await p.locator('#guideScene summary').click();
    await p.locator('summary').filter({hasText:'Construction JSON'}).click();
    await el('lotScene').fill(modele);await el('videScene').check();
    await clic('essaiLot');assert.match(await texte('bilanLot'),/Simulation.*3700/);
    assert.deepEqual(await sauver('sauverScene'),initial);
    await clic('validerLot');assert.match(await texte('compteScene'),/^9 visibles/);
    const scene=await sauver('sauverScene');
    assert.equal(scene.objets.length,9);assert.equal(scene.objets[0].cles.at(-1).r[2],360);
    assert.deepEqual(scene.vue,JSON.parse(modele).vue);
    const glb=await sauver('glbAnime');
    if(env.EXPORT_DIR)fs.writeFileSync(path.join(env.EXPORT_DIR,engine+'-turbine.glb'),glb);
    await clic('undoScene');assert.deepEqual((await sauver('sauverScene')).objets,initial.objets);
    await clic('redoScene');assert.deepEqual((await sauver('sauverScene')).objets,scene.objets);
    await el('lotScene').fill('{"action":"construire","etapes":[{"action":"fabriquer","recette":"@ ico 12 3"},{"action":"regler","objet":1,"parent":1}]}');
    await clic('validerLot');assert.match(await texte('avertScene'),/Étape 2/);
    assert.deepEqual((await sauver('sauverScene')).objets,scene.objets);
    await clic('undoScene');
    await el('fichierScene').setInputFiles({name:'Turbine.json',buffer:Buffer.from(modele),mimeType:'application/json'});
    await p.waitForFunction(()=>document.querySelector('#compteScene').textContent.startsWith('9 visibles'));
    assert.deepEqual(await sauver('glbAnime'),glb);
    await clic('ouvrirOrion');
    assert.match(await texte('bilanLot'),/4496 triangles.*121 clés/);
    const orion=await sauver('sauverScene');
    assert.equal(orion.galbeScene,6);assert.equal(orion.objets[1].cles.length,121);
    const robot=await sauver('glbAnime');
    if(env.EXPORT_DIR)fs.writeFileSync(path.join(env.EXPORT_DIR,engine+'-orion.glb'),robot);
    await p.locator('summary').filter({hasText:'Mesures de la scène'}).click();
    await clic('mesurerScene');assert.match(await texte('mesuresScene'),/Orion · épaule.*mm³/);
    await clic('undoScene');assert.deepEqual((await sauver('sauverScene')).objets,scene.objets);
    assert.deepEqual(erreurs,[]);console.log(engine,'Profils, réseau, angles, lot, simulation, import et historique OK');
  }catch(e){console.error(erreurs,await texte('error'),await texte('avertScene'));throw e}
  finally{await navigateur.close()}
}
main().catch(e=>{console.error(e.stack.slice(0,1000));process.exitCode=1});
