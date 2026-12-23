// Même fichier local et mêmes commandes que dans les deux archives.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {env}=process,engine=process.argv[2]||'chromium';
async function main(){
  const navigateur=await require(env.PLAYWRIGHT||'playwright')[engine].launch({executablePath:env.BROWSER_PATH});
  try{
    const p=await navigateur.newPage({viewport:{width:1366,height:840}}),erreurs=[];
    p.on('dialog',d=>d.accept());p.on('pageerror',e=>erreurs.push(e.message));
    p.on('request',r=>{if(/^https?:/.test(r.url()))erreurs.push(r.url())});
    p.setDefaultTimeout(15000);
    const el=id=>p.locator('#'+id),clic=id=>el(id).click(),texte=id=>el(id).textContent();
    const sortie=async(id,nom)=>{
      const [d]=await Promise.all([p.waitForEvent('download'),clic(id)]);
      if(nom&&env.EXPORT_DIR)await d.saveAs(path.join(env.EXPORT_DIR,engine+'-soudure.'+nom));
      return fs.readFileSync(await d.path());
    };
    const sauver=async nom=>JSON.parse(await sortie('sauverScene',nom));
    const ouvrir=s=>el('fichierScene').setInputFiles({name:'Test.galbescene',buffer:Buffer.from(JSON.stringify(s)),mimeType:'application/json'});
    await p.goto(pathToFileURL(env.GALBE_HTML||path.join(__dirname,'../dist/galbe.html')).href);
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.length);
    await clic('scene');await clic('supprScene');await clic('ajoutScene');
    await clic('ouvrirUV');await clic('projeterUV');await clic('choisirFace');await clic('marquerUV');
    await clic('objetScene');await clic('ajoutCle');await clic('suivanteScene');
    await el('trr2').fill('45');await clic('precedenteScene');
    const avant=await sauver('base.galbescene');
    assert.equal(avant.objets[0].cles.length,2);
    await clic('sommetsScene');await clic('choisirElement');assert(await el('souderScene').isDisabled());
    await el('numeroElement').fill('1');await clic('ajouterElement');
    await el('seuilSoudure').fill('-1');await clic('souderScene');
    assert.match(await texte('avertScene'),/seuil/);assert.deepEqual(await sauver(),avant);
    await el('typeSoudure').selectOption('centre');assert(await el('seuilSoudure').isDisabled());
    await clic('toutScene');await clic('souderScene');
    assert.match(await texte('avertScene'),/vide/);assert.match(await texte('etatElements'),/8 sommets/);
    assert.deepEqual(await sauver(),avant);
    await el('numeroElement').fill('0');await clic('choisirElement');
    await el('numeroElement').fill('1');await clic('ajouterElement');
    await clic('testerSoudure');assert.match(await texte('avertScene'),/Simulation.*1 sommet et 2 triangles/);
    const req=JSON.parse(await el('ordreElements').inputValue());
    assert.deepEqual(req,{action:'simuler',objet:1,mode:'sommets',indices:[0,1],attendu:2,soudure:'centre'});
    assert.deepEqual(await sauver(),avant);
    await el('souderScene').focus();await p.keyboard.press('Enter');
    assert.match(await texte('compteScene'),/10 triangles.*0 sommet.*7/);
    assert.equal(await el('numeroElement').getAttribute('max'),'6');
    assert.equal(await el('ordreElements').inputValue(),'');
    const apres=await sauver('galbescene'),o=apres.objets[0];
    assert.deepEqual({...o,base:null},{...avant.objets[0],base:null});
    assert.deepEqual(o.base.pos.slice(0,3),[0,-15,-15]);
    assert.equal(o.base.uv.length,60);assert.equal(o.base.coutures.length,30);assert(o.base.coutures.includes(1));
    await clic('undoScene');assert.deepEqual((await sauver()).objets,avant.objets);
    await clic('redoScene');assert.deepEqual((await sauver()).objets,apres.objets);
    await clic('supprScene');await ouvrir(apres);
    await p.waitForFunction(()=>document.querySelector('#clesScene').children.length===2);
    assert.deepEqual(await sauver(),apres);
    for(const [id,nom] of [['glbScene','glb'],['glbAnime','anime.glb']]){
      const b=await sortie(id,nom),g=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
      const {attributes,indices}=g.meshes[0].primitives[0];
      assert.equal(g.accessors[indices].count,30);
      assert.equal(g.accessors[attributes.TEXCOORD_0].count,g.accessors[attributes.POSITION].count);
      assert.equal(!!g.animations,id==='glbAnime');
    }
    // Deux triangles ont la même diagonale géométrique, mais six indices distincts.
    const pos=[0,0,0,10,0,0,10,10,0,0,0,0,10,10,0,0,10,0],faces=[0,1,2,3,4,5];
    const ouvert={...avant,galbeScene:1,objets:[{...o,nom:'Plan fendu',cles:[],damier:undefined,base:{pos,faces}}]};
    await ouvrir(ouvert);await p.waitForFunction(()=>document.querySelector('#nomScene').value==='Plan fendu');
    await el('choixPile').selectOption('subdiviser');await clic('ajoutPile');
    await clic('aretesScene');await p.click('#modeElements summary');
    const joint={action:'souder',objet:1,mode:'aretes',indices:[2,3],attendu:2,soudure:'distance',distance:0};
    await el('ordreElements').fill(JSON.stringify(joint));await clic('simulerOrdre');
    assert.match(await texte('avertScene'),/Simulation.*2 sommets et 0 triangle/);
    assert.equal(await el('typeSoudure').inputValue(),'distance');assert.equal(await el('seuilSoudure').inputValue(),'0');
    assert.deepEqual((await sauver()).objets[0].base,{pos,faces});
    await clic('souderScene');assert.match(await texte('etatElements'),/0 arête.*5/);
    const mod=engine==='webkit'?'Meta':'Control';
    await p.keyboard.press(mod+'+z');assert.deepEqual((await sauver()).objets[0].base,{pos,faces});
    await p.keyboard.press(mod+'+Shift+z');
    const plan=await sauver();
    assert.equal(plan.galbeScene,1);assert.deepEqual(plan.objets[0].base.faces,[0,1,2,0,2,3]);
    assert.equal(plan.objets[0].pile.length,1);await clic('objetScene');
    assert.match(await texte('compteScene'),/8 triangles/);
    await p.setViewportSize({width:375,height:840});await clic('sommetsScene');await clic('toutScene');
    assert(await p.evaluate(()=>document.querySelector('#assemblage').scrollWidth<=innerWidth));
    assert.deepEqual(erreurs,[]);console.log(engine,'Soudure OK, clavier, refus, historique, scène, UV, GLB et JSON.');
  }finally{await navigateur.close()}
}
main().catch(e=>{console.error(e.stack.slice(0,1400));process.exitCode=1});
