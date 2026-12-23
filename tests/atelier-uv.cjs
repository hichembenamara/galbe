// Parcours hors ligne dans le fichier HTML assemblé ou extrait d'une archive.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {env}=process,engine=process.argv[2]||'chromium';
async function main(){
  const navigateur=await require(env.PLAYWRIGHT||'playwright')[engine].launch({executablePath:env.BROWSER_PATH});
  try{
    const p=await navigateur.newPage({viewport:{width:1366,height:840}}),erreurs=[];
    p.on('dialog',d=>d.accept());p.on('pageerror',e=>erreurs.push(e.message));
    p.on('request',r=>{if(/^https?:/.test(r.url()))erreurs.push(r.url())});
    p.setDefaultTimeout(20000);
    await p.goto(pathToFileURL(env.GALBE_HTML||path.join(__dirname,'../dist/galbe.html')).href);
    const el=id=>p.locator('#'+id),clic=id=>el(id).click(),texte=id=>el(id).textContent();
    const sortie=async(id,nom)=>{
      const [d]=await Promise.all([p.waitForEvent('download'),clic(id)]);
      if(nom&&env.EXPORT_DIR)await d.saveAs(path.join(env.EXPORT_DIR,engine+'-uv.'+nom));
      return fs.readFileSync(await d.path());
    };
    const sauver=async nom=>JSON.parse(await sortie('sauverScene',nom));
    const ouvrir=s=>el('fichierScene').setInputFiles({name:'Test.galbescene',buffer:Buffer.from(JSON.stringify(s)),mimeType:'application/json'});
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.length);
    await clic('scene');await clic('supprScene');await clic('ajoutScene');
    await clic('ouvrirUV');await el('projeterUV').focus();await p.keyboard.press('Enter');
    assert.match(await texte('etatUV'),/^6 îlot/);
    const damier=()=>el('damierUV').getAttribute('aria-pressed');
    assert.equal(await damier(),'true');
    const pixels=()=>el('vueScene').evaluate(c=>c.toDataURL());
    const avant=await pixels();await clic('damierUV');assert.notEqual(await pixels(),avant);
    await clic('damierUV');assert.equal(await pixels(),avant);
    await clic('toutScene');assert.match(await texte('etatUV'),/12 faces choisies/);
    await clic('inverseScene');assert.match(await texte('etatUV'),/0 face choisie/);
    await el('numeroFace').fill('2');await clic('ajouterFace');
    await el('numeroFace').fill('1');await clic('ajouterFace');
    assert.match(await texte('etatUV'),/2 faces choisies/);
    await clic('choisirFace');await clic('marquerUV');
    assert.match(await texte('etatUV'),/^7 îlot.*3 couture/);
    await clic('effacerUV');await clic('etendreUV');
    assert.match(await texte('etatUV'),/^6 îlot.*0 couture.*2 face/);
    await clic('marquerUV');assert.match(await texte('etatUV'),/4 couture/);
    await el('numeroIlot').fill('2');await clic('choisirIlot');
    assert.match(await texte('compteScene'),/2 faces/);
    await el('projectionUV').selectOption('xy');await clic('projeterUV');
    await el('deltaU').fill('0.25');await el('angleUV').fill('90');await el('tailleUV').fill('0.5');
    await clic('transformerUV');await clic('rangerUV');await clic('aucunUV');
    await el('carteUV').click({position:{x:50,y:220}});
    assert.match(await texte('compteScene'),/2 faces/);
    if(env.EXPORT_DIR)await p.screenshot({path:path.join(env.EXPORT_DIR,engine+'-carte.png')});
    await el('tailleUV').fill('0');await clic('transformerUV');assert.match(await texte('avertScene'),/invalide/);
    await el('tailleUV').fill('1');await p.click('[data-opscene=extruder]');
    assert.match(await texte('compteScene'),/20 triangles/);assert.match(await texte('etatUV'),/^10 îlot/);
    await clic('objetScene');await el('choixPile').selectOption('subdiviser');await clic('ajoutPile');
    await clic('appliquerPile');await el('trp0').fill('2');await clic('figerPose');
    assert.equal(await texte('avertScene'),'');
    assert.equal(+(await el('trp0').inputValue()),0);
    await clic('ajoutCle');await clic('suivanteScene');await el('trr2').fill('45');await clic('precedenteScene');
    const s=await sauver('galbescene'),o=s.objets[0];
    assert.equal(s.galbeScene,2);assert.equal(o.base.uv.length,480);assert.equal(o.base.coutures.length,240);
    assert(o.base.coutures.includes(1));assert(o.damier);assert.equal(o.cles.length,2);
    await clic('ouvrirUV');await clic('supprimerUV');assert.equal((await sauver()).galbeScene,1);
    await clic('undoScene');assert.deepEqual((await sauver()).objets,s.objets);
    await clic('redoScene');await clic('supprScene');await ouvrir(s);
    await p.waitForFunction(()=>document.querySelector('#clesScene').children.length===2);
    await clic('ouvrirUV');assert.equal(await damier(),'true');
    assert.deepEqual(await sauver(),s);
    const mauvaise=JSON.parse(JSON.stringify(s));mauvaise.objets[0].base.uv[0]=null;
    await ouvrir(mauvaise);await p.waitForFunction(()=>document.querySelector('#avertScene').textContent.includes('UV'));
    assert.deepEqual(await sauver(),s);
    for(const [id,nom] of [['glbScene','glb'],['glbAnime','anime.glb']]){
      const b=await sortie(id,nom),g=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
      assert(g.meshes[0].primitives[0].attributes.TEXCOORD_0>=0);
      assert.equal(g.images[0].mimeType,'image/png');
      assert.equal(!!g.animations,id==='glbAnime');
    }
    const png=await sortie('photoScene','png');assert.equal(png.readUInt32BE(16),512);await clic('imageScene');
    await clic('ajoutScene');await clic('joindreScene');
    const joint=(await sauver()).objets[0];assert.equal(joint.base.uv.length,552);
    assert.deepEqual(joint.base.uv.slice(0,480),o.base.uv);assert.equal(joint.damier,false);
    await p.setViewportSize({width:375,height:812});await clic('ouvrirUV');
    assert(await el('carteUV').isVisible());
    assert(await el('outilsUV').evaluate(n=>n.scrollWidth<=n.clientWidth+1));
    assert.deepEqual(erreurs,[]);console.log(engine,'UV OK, carte, clavier, sélection, rendu, fichiers, fusion et vue mobile.');
  }finally{await navigateur.close()}
}
main().catch(e=>{console.error(e.stack.slice(0,1600));process.exitCode=1});
