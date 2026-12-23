// Même dépliage depuis l’aperçu, le clavier et la commande agent. Aucun accès réseau.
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
  const touche=k=>p.keyboard.press(k),pixels=id=>el(id).evaluate(c=>c.toDataURL());
  const fichier=nom=>path.join(env.EXPORT_DIR,engine+'-depliage'+nom);
  const capture=async nom=>{if(env.EXPORT_DIR)await p.screenshot({path:fichier(nom+'.png')})};
  const sortie=async(id,nom)=>{
    const [d]=await Promise.all([p.waitForEvent('download'),clic(id)]);
    if(nom&&env.EXPORT_DIR)await d.saveAs(fichier(nom));
    return fs.readFileSync(await d.path());
  };
  const sauver=async nom=>JSON.parse(await sortie('sauverScene',nom));
  try{
    const html=env.GALBE_HTML||path.join(__dirname,'../dist/galbe.html');
    const nom='Depliage.galbescene',exemple=path.join(path.dirname(html),'Exemples',nom);
    const original=JSON.parse(fs.readFileSync(fs.existsSync(exemple)?exemple:path.join(__dirname,'../examples',nom)));
    await p.goto(pathToFileURL(html).href);
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.length);
    await clic('scene');await clic('ouvrirDepliage');
    assert.match(await texte('etatUV'),/^1 îlot · 7 coutures/);
    assert.match(await texte('bilanDepliage'),/6 → 1/);
    const carte=await pixels('carteUV'),vue=await pixels('vueScene');
    await capture('-apercu');await touche('Escape');
    assert.match(await texte('etatUV'),/^6 îlots · 7 coutures/);
    assert.notEqual(await pixels('carteUV'),carte);assert.notEqual(await pixels('vueScene'),vue);
    assert.deepEqual(await sauver('-base.galbescene'),original);
    await el('vueScene').focus();await touche('u');
    assert.equal(await pixels('carteUV'),carte);assert.equal(await pixels('vueScene'),vue);
    assert.deepEqual(await sauver(),original);
    await el('margeUV').fill('12');await clic('testerDepliage');
    assert.match(await texte('avertScene'),/marge/i);assert.deepEqual(await sauver(),original);
    await el('margeUV').fill('2.5');await clic('testerDepliage');
    const req=JSON.parse(await el('ordreDepliage').inputValue());
    assert.deepEqual(req,{action:'simuler',operation:'deplier',objet:1,mode:'aretes',marge:.025});
    if(env.EXPORT_DIR)fs.writeFileSync(fichier('.json'),JSON.stringify(req));
    const rendu=await pixels('vueScene'),patron=await pixels('carteUV');
    await touche('Enter');assert.match(await texte('avertScene'),/Carte dépliée/);
    assert.equal(await pixels('vueScene'),rendu);assert.equal(await pixels('carteUV'),patron);
    const scene=await sauver('.galbescene'),o=scene.objets[0];
    assert.deepEqual({...o.base,uv:null},{...original.objets[0].base,uv:null});
    assert.deepEqual(o.cles,original.objets[0].cles);
    assert(o.base.uv.every(x=>x>=.025&&x<=.975));
    for(const [id,ext] of [['glbScene','.glb'],['glbAnime','.anime.glb']]){
      const b=await sortie(id,ext),glb=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
      assert.equal(glb.images[0].mimeType,'image/png');
      assert.equal(glb.accessors[glb.meshes[0].primitives[0].indices].count,36);
      assert.equal(!!glb.animations,id==='glbAnime');
    }
    await clic('undoScene');assert.deepEqual(await sauver(),original);
    assert.match(await texte('etatUV'),/^6 îlots/);
    await clic('redoScene');assert.deepEqual(await sauver(),scene);
    await clic('undoScene');await clic('aretesScene');
    await p.click('#modeElements summary');await el('ordreElements').fill(JSON.stringify(req));await clic('simulerOrdre');
    assert.equal(await pixels('carteUV'),patron);await clic('deplierUV');
    assert.deepEqual(await sauver(),scene);
    await clic('supprScene');await clic('ajoutScene');await clic('ouvrirUV');
    const nu=await sauver();await clic('deplierUV');
    assert.match(await texte('avertScene'),/fermé/);assert.deepEqual(await sauver(),nu);
    await clic('projeterUV');await clic('aretesScene');await clic('vivesScene');
    await el('outilAretes').selectOption('coutures');await clic('validerAretes');
    await touche('u');assert.match(await texte('etatUV'),/^6 îlots · 12 coutures/);
    await clic('finDepliage');await clic('supprScene');
    await el('typeScene').selectOption('plan');await clic('ajoutScene');await clic('ouvrirUV');
    const ancien=await sauver();assert.equal(ancien.galbeScene,1);
    await clic('testerDepliage');await touche('Escape');assert(await el('editionUV').isHidden());
    await clic('deplierUV');assert.equal((await sauver()).galbeScene,2);
    await clic('undoScene');assert.deepEqual(await sauver(),ancien);
    await p.setViewportSize({width:375,height:840});await clic('ouvrirDepliage');
    assert(await p.evaluate(()=>document.querySelector('#assemblage').scrollWidth<=innerWidth));
    assert.deepEqual(erreurs,[]);console.log(engine,'Dépliage UV, aperçu, historique, refus, GLB et JSON OK');
  }catch(e){
    await capture('-echec');console.error(await texte('avertScene'),await texte('etatUV'),erreurs);throw e;
  }finally{await navigateur.close()}
}
main().catch(e=>{console.error(e.stack.slice(0,1000));process.exitCode=1});
