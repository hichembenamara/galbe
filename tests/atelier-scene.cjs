// Exercice de l'archive locale, sans serveur.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {env}=process,engine=process.argv[2]||'chromium';

async function main(){
  const navigateur=await require(env.PLAYWRIGHT||'playwright')[engine].launch({executablePath:env.BROWSER_PATH,
    args:engine==='chromium'?['--enable-unsafe-swiftshader','--use-angle=swiftshader']:[]});
  try{
    const p=await navigateur.newPage({viewport:{width:1366,height:840}}),erreurs=[];
    p.on('dialog',d=>d.accept());p.on('pageerror',e=>erreurs.push(e.message.slice(0,200)));
    p.setDefaultTimeout(22000);
    const fichier=env.GALBE_HTML||path.resolve(__dirname,'../dist/galbe.html');
    await p.goto(pathToFileURL(fichier).href);
    const champ=id=>p.locator('#'+id),clic=id=>champ(id).click(),texte=id=>champ(id).textContent();
    const valeur=(id,v)=>champ(id).evaluate((n,v)=>{
      n.value=v;n.dispatchEvent(new Event(n.type==='range'?'input':'change',{bubbles:true}));
    },String(v));
    const sortie=async(id,extension,nom='scene.'+extension)=>{
      const [d]=await Promise.all([p.waitForEvent('download'),clic(id)]);
      assert(d.suggestedFilename().endsWith('.'+extension));
      if(env.EXPORT_DIR)await d.saveAs(path.join(env.EXPORT_DIR,engine+'-'+nom));
      return fs.readFileSync(await d.path());
    };
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.length);
    await clic('scene');assert.match(await texte('compteScene'),/^1 visible/);
    await clic('supprScene');await clic('ajoutScene');await clic('facesScene');
    await clic('vueScene');assert.match(await texte('compteScene'),/1 faces? choisie/);
    await p.click('[data-opscene=coplanaires]');assert.match(await texte('compteScene'),/2 faces/);
    await p.click('[data-opscene=extruder]');assert.match(await texte('compteScene'),/20 triangles/);
    await clic('objetScene');await valeur('nomScene','Socle');await valeur('groupeScene','Robot');
    await valeur('choixPile','subdiviser');await clic('ajoutPile');
    assert.match(await texte('compteScene'),/80 triangles/);
    await valeur('typeScene','tore');await clic('ajoutScene');await valeur('parentScene',1);
    await valeur('couleurScene','#21c2cc');await valeur('metalScene',.6);
    await clic('ajoutCle');await valeur('axeTemps',2);await valeur('trr0',90);
    await valeur('axeTemps',1);assert.equal(await champ('trr0').inputValue(),'45');
    await clic('focusScene');await clic('fitScene');
    await p.keyboard.press('ArrowDown');assert.equal(await champ('axeTemps').inputValue(),'0');
    await p.keyboard.press('ArrowRight');assert.match(await texte('tempsScene'),/· 1 i$/);
    await p.keyboard.press('ArrowUp');assert.equal(await champ('trr0').inputValue(),'90');
    await p.keyboard.press('Shift+ArrowRight');assert.equal(await champ('axeTemps').inputValue(),'10');
    await valeur('axeTemps',1);
    await clic('dupScene');assert.match(await texte('compteScene'),/^3 visibles/);
    await clic('undoScene');assert.match(await texte('compteScene'),/^2 visibles/);
    await clic('redoScene');await clic('undoScene');await clic('fitScene');
    const sauvegarde=await sortie('sauverScene','galbescene'),s=JSON.parse(sauvegarde);
    assert.equal(s.objets.length,2);assert.equal(s.objets[0].base.faces.length,60);
    assert.equal(s.objets[0].pile[0].type,'subdiviser');assert.equal(s.objets[1].parent,1);
    assert.equal(s.objets[1].cles.length,2);assert.equal(s.vue.t,1);
    const ouvrir=(buffer,name='controle.galbescene')=>champ('fichierScene').setInputFiles({name,buffer,mimeType:'application/octet-stream'});
    await clic('joindreScene');assert.match(await texte('compteScene'),/^1 visible/);
    await ouvrir(sauvegarde);
    await p.waitForFunction(()=>document.querySelector('#listeScene').querySelectorAll('[data-objet]').length===2);
    assert.deepEqual(JSON.parse(await sortie('sauverScene','galbescene')),s);
    await ouvrir(Buffer.from('{"galbeScene":4}'));
    await p.waitForFunction(()=>document.querySelector('#avertScene').textContent.includes('invalide'));
    assert.deepEqual(JSON.parse(await sortie('sauverScene','galbescene')),s);
    const glb=await sortie('glbScene','glb');
    assert.equal(glb.readUInt32LE(8),glb.length);
    const doc=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)));
    assert.deepEqual(doc.nodes.map(n=>n.name),['Socle','Tore']);
    assert.equal(doc.materials[1].pbrMetallicRoughness.metallicFactor,.6);
    const anime=await sortie('glbAnime','anime.glb');
    const film=JSON.parse(anime.subarray(20,20+anime.readUInt32LE(12)));
    assert.deepEqual(film.nodes[0].children,[1]);
    assert.equal(film.animations[0].channels[0].target.path,'rotation');
    const png=await sortie('photoScene','png');assert.equal(png.readUInt32BE(16),512);
    assert.equal(png.readUInt32BE(20),384);await clic('imageScene');
    if(engine==='chromium'){
      await clic('filmerScene');
      const film=p.frameLocator('#plateauFilm');
      await film.getByText('Plateau tournant',{exact:true}).first().waitFor();
      await film.locator('#atelier').click();
    }
    await clic('versAtelier');assert(!await champ('assemblage').isVisible());
    assert.equal(await champ('tint').inputValue(),'#21c2cc');
    await clic('scene');await clic('copieAtelier');assert.match(await texte('compteScene'),/^3 visibles/);
    await ouvrir(Buffer.from('v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n'),'Plan.obj');
    await p.waitForFunction(()=>document.querySelector('#nomScene').value==='Plan.obj');
    await ouvrir(Buffer.from('+ sphere 0 0 0 3\n'),'Boule.galbe');
    await p.waitForFunction(()=>document.querySelector('#nomScene').value==='Boule.galbe');
    const projet=await champ('corolle').textContent();
    await ouvrir(Buffer.from(projet),'Corolle.galbe3d');
    await p.waitForFunction(()=>document.querySelectorAll('#listeScene [data-objet]').length===6);
    await clic('ouvrirAster');await clic('undoScene');assert.match(await texte('compteScene'),/^6 visibles/);
    await clic('redoScene');assert.match(await texte('compteScene'),/^53 visibles/);
    await clic('playScene');await p.waitForFunction(()=>+document.querySelector('#axeTemps').value>.05);
    await clic('playScene');await valeur('axeTemps',0);
    await sortie('glbAnime','anime.glb','Aster.glb');
    if(engine==='chromium'&&env.EXPORT_DIR)await sortie('photoScene','png','Aster.png');
    assert.deepEqual(erreurs,[]);console.log(engine,'Scène OK, rendu, GLB et réouverture',glb.length,png.length);
  }finally{await navigateur.close()}
}
main().catch(e=>{console.error(e.stack.slice(0,1100));process.exitCode=1});
