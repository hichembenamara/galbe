// Le cube conserve deux coins contraints et les huit triangles hors sélection.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {env}=process,engine=process.argv[2]||'chromium';
async function main(){
  const navigateur=await require(env.PLAYWRIGHT||'playwright')[engine].launch({executablePath:env.BROWSER_PATH});
  const p=await navigateur.newPage({viewport:{width:1366,height:840}}),erreurs=[];
  p.on('dialog',d=>d.accept());p.on('pageerror',e=>erreurs.push(e.message));
  p.on('request',r=>{if(/^https?:/.test(r.url()))erreurs.push(r.url())});
  p.setDefaultTimeout(15000);
  const el=id=>p.locator('#'+id),clic=id=>el(id).click(),texte=id=>el(id).textContent();
  const touche=k=>p.keyboard.press(k),pixels=()=>el('carteUV').evaluate(c=>c.toDataURL());
  const fichier=nom=>path.join(env.EXPORT_DIR,engine+'-epingles'+nom);
  const sortie=async(id,nom)=>{
    const [d]=await Promise.all([p.waitForEvent('download'),clic(id)]);
    if(nom&&env.EXPORT_DIR)await d.saveAs(fichier(nom));
    return fs.readFileSync(await d.path());
  };
  const sauver=async nom=>JSON.parse(await sortie('sauverScene',nom));
  const ouvrir=s=>el('fichierScene').setInputFiles({name:'Test.galbescene',buffer:Buffer.from(JSON.stringify(s)),mimeType:'application/json'});
  const capture=async nom=>{if(env.EXPORT_DIR)await p.screenshot({path:fichier(nom+'.png')})};
  try{
    await p.goto(pathToFileURL(env.GALBE_HTML||path.join(__dirname,'../dist/galbe.html')).href);
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.length);
    await clic('scene');await clic('ouvrirDepliage');await touche('Escape');
    const initial=await sauver('-base.galbescene'),base=initial.objets[0].base;
    await clic('localUV');await clic('testerDepliage');
    assert.match(await texte('avertScene'),/face/);
    await el('numeroCoinUV').fill('37');assert(await el('epinglerUV').isDisabled());
    await el('numeroCoinUV').fill('1');await el('epinglerUV').focus();await touche('Enter');
    assert.match(await texte('etatCoinUV'),/fixé · 1 épingle/);
    const w=await el('carteUV').evaluate(c=>c.clientWidth);
    const viser=i=>el('carteUV').click({position:{x:w*(12+496*base.uv[2*i])/520,y:w*(508-496*base.uv[2*i+1])/520}});
    await viser(0);assert.equal(await el('numeroCoinUV').inputValue(),'4');
    await viser(0);assert.equal(await el('numeroCoinUV').inputValue(),'1');
    await viser(1);assert.equal(await el('numeroCoinUV').inputValue(),'2');
    await clic('epinglerUV');await clic('suivanteUV');assert.equal(await el('numeroCoinUV').inputValue(),'1');
    await clic('libererUV');assert.match(await texte('etatCoinUV'),/libre · 1 épingle/);
    await clic('undoScene');assert.match(await texte('etatCoinUV'),/fixé · 2 épingles/);
    const marque=await sauver('-fixes.galbescene');
    assert.equal(marque.galbeScene,3);
    assert.deepEqual(marque.objets[0].base,{...base,epingles:base.faces.map((_,i)=>+(i<2))});
    await clic('facesEpingleesUV');assert.match(await texte('etatUV'),/1 face choisie/);
    await el('carteUV').evaluate(c=>c.scrollIntoView({block:'start'}));await capture('-carte');
    await p.click('[data-opscene=extruder]');assert.match(await texte('avertScene'),/épingles/);
    for(let i=2;i<=4;i++){await el('numeroFace').fill(String(i));await clic('ajouterFace')}
    await clic('supprimerUV');assert.match(await texte('avertScene'),/épingles/);
    assert.deepEqual(await sauver(),marque);
    await clic('testerDepliage');
    const req=JSON.parse(await el('ordreDepliage').inputValue());
    assert.deepEqual(req,{action:'simuler',operation:'deplier',objet:1,mode:'aretes',marge:.01,faces:[0,1,2,3]});
    if(env.EXPORT_DIR)fs.writeFileSync(fichier('.json'),JSON.stringify(req));
    const patron=await pixels();
    await touche('Escape');assert.notEqual(await pixels(),patron);
    assert.deepEqual(await sauver(),marque);
    await el('vueScene').focus();await touche('u');await touche('Enter');
    const scene=await sauver('.galbescene'),r=scene.objets[0].base;
    assert.deepEqual(r.uv.slice(0,4),base.uv.slice(0,4));
    assert.notDeepEqual(r.uv.slice(12,24),base.uv.slice(12,24));
    assert.deepEqual(r.uv.slice(24),base.uv.slice(24));
    assert.deepEqual({...r,uv:base.uv},marque.objets[0].base);
    assert.deepEqual(scene.objets[0].cles,initial.objets[0].cles);
    await clic('undoScene');assert.deepEqual(await sauver(),marque);
    await clic('redoScene');assert.deepEqual(await sauver(),scene);
    await clic('libererToutUV');assert.equal((await sauver()).galbeScene,2);
    await clic('supprScene');await ouvrir(scene);
    await p.waitForFunction(()=>document.querySelector('#clesScene').children.length===2);
    await clic('ouvrirUV');assert.match(await texte('etatCoinUV'),/fixé · 2 épingles/);
    const invalide=structuredClone(scene);invalide.objets[0].base.epingles[1]=256;
    await ouvrir(invalide);await p.waitForFunction(()=>/épingles/i.test(document.querySelector('#avertScene').textContent));
    assert.deepEqual(await sauver(),scene);
    await sortie('glbScene','.glb');await sortie('glbAnime','.anime.glb');
    await clic('aretesScene');await p.click('#modeElements summary');
    await el('ordreElements').fill(JSON.stringify({action:'simuler',operation:'epingler',objet:1,mode:'coins',indices:[0,1],marquer:false}));
    await clic('simulerOrdre');assert.match(await texte('bilanDepliage'),/Épingles 2 → 0/);
    await touche('Enter');assert.equal((await sauver()).galbeScene,2);
    await p.setViewportSize({width:375,height:840});
    assert(await p.evaluate(()=>document.querySelector('#assemblage').scrollWidth<=innerWidth));
    assert.deepEqual(erreurs,[]);console.log(engine,'Épingles UV, sélection locale, V3, commandes, GLB et refus OK');
  }catch(e){
    await capture('-echec');console.error(await texte('avertScene'),await texte('etatCoinUV'),erreurs);throw e;
  }finally{await navigateur.close()}
}
main().catch(e=>{console.error(e.stack.slice(0,1000));process.exitCode=1});
