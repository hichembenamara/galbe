// Le même cube avec UV et deux clés sert aux contrôles de l'interface, de la commande et du GLB.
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
  const champ=(id,v)=>el(id).fill(String(v)),touche=k=>p.keyboard.press(k);
  const capture=async nom=>{if(env.EXPORT_DIR)await p.screenshot({path:path.join(env.EXPORT_DIR,engine+'-'+nom+'.png')})};
  const sortie=async(id,nom)=>{
    const [d]=await Promise.all([p.waitForEvent('download'),clic(id)]);
    if(nom&&env.EXPORT_DIR)await d.saveAs(path.join(env.EXPORT_DIR,engine+'-'+nom));
    const b=fs.readFileSync(await d.path());
    return id==='sauverScene'?JSON.parse(b):JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
  };
  const sauver=nom=>sortie('sauverScene',nom&&nom+'.galbescene');
  const choisir=async i=>{await champ('numeroElement',i);await clic('choisirElement')};
  const verifier=async(nom,triangles)=>{
    const s=await sauver(nom),o=s.objets[0];
    assert.equal(o.base.faces.length,triangles*3);assert.equal(o.base.uv.length,triangles*6);
    assert(o.base.coutures.includes(1));assert.equal(o.cles.length,2);
    for(const [id,ext] of [['glbScene','.glb'],['glbAnime','.anime.glb']]){
      const g=await sortie(id,nom+ext),m=g.meshes[0].primitives[0];
      assert.equal(g.accessors[m.indices].count,triangles*3);
      assert(Number.isInteger(m.attributes.TEXCOORD_0));assert.equal(!!g.animations,id==='glbAnime');
    }
    return s;
  };
  try{
    const html=env.GALBE_HTML||path.join(__dirname,'../dist/galbe.html');
    await p.goto(pathToFileURL(html).href);
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.length);
    await clic('scene');await clic('supprScene');await clic('ajoutScene');
    await clic('ouvrirUV');await clic('projeterUV');await champ('numeroFace',3);await clic('choisirFace');
    await champ('numeroFace',4);await clic('ajouterFace');await clic('marquerUV');
    await clic('objetScene');await clic('ajoutCle');await clic('suivanteScene');
    await champ('trr2',45);await clic('precedenteScene');
    await clic('aretesScene');await clic('fitScene');
    const original=await sauver('aretes-base');
    await clic('vivesScene');assert.match(await texte('etatElements'),/12 arêtes/);
    await clic('testerAretes');assert.match(await texte('compteScene'),/Aperçu · 156 triangles/);
    await capture('biseau-apercu');
    await touche('Escape');assert(await el('assemblage').isVisible());assert.deepEqual(await sauver(),original);
    await choisir(7);await clic('validerAretes');assert.match(await texte('avertScene'),/diagonale/);
    assert.deepEqual(await sauver(),original);
    await choisir(5);await touche('b');
    assert.match(await texte('compteScene'),/Aperçu · 24 triangles/);
    const req=JSON.parse(await el('ordreElements').inputValue());
    assert.deepEqual(req,{action:'simuler',operation:'biseauter',objet:1,mode:'aretes',indices:[5],attendu:1,largeur:2,segments:3});
    assert.deepEqual(await sauver(),original);
    await p.click('#modeElements summary');
    await champ('ordreElements',JSON.stringify({...req,action:'biseauter',operation:undefined}));
    await clic('simulerOrdre');assert.match(await texte('avertScene'),/Simulation.*6 sommets/);
    await clic('validerAretes');assert.match(await texte('etatElements'),/4 arêtes/);
    const biseau=await verifier('biseau',24);
    await clic('undoScene');assert.deepEqual((await sauver()).objets,original.objets);
    await clic('redoScene');assert.deepEqual((await sauver()).objets,biseau.objets);
    await clic('undoScene');await clic('aretesScene');await clic('fitScene');
    await choisir(10);await clic('anneauScene');assert.match(await texte('etatElements'),/4 arêtes/);
    await touche('r');assert.match(await texte('compteScene'),/Aperçu · 20 triangles/);
    await champ('nombreCoupes',2);assert(await el('positionCoupe').isDisabled());
    await clic('testerAretes');assert.match(await texte('compteScene'),/Aperçu · 28 triangles/);
    await clic('finApercu');assert.match(await texte('compteScene'),/12 triangles/);
    await champ('nombreCoupes',1);await champ('positionCoupe',25);
    await clic('testerAretes');await capture('coupe-apercu');await clic('validerAretes');
    assert.match(await texte('etatElements'),/4 arêtes/);
    const coupe=await verifier('coupe',20);
    const points=coupe.objets[0].base.pos.slice(24);
    for(let i=2;i<points.length;i+=3)assert.equal(points[i],-7.5);
    await choisir(12);await clic('boucleScene');assert.match(await texte('etatElements'),/4 arêtes/);
    await champ('deltaZ',1);await clic('validerDelta');
    const suite=await sauver('boucle');
    for(let i=2;i<points.length;i+=3)assert.equal(suite.objets[0].base.pos[i+24],-6.5);
    await clic('undoScene');assert.deepEqual((await sauver()).objets,coupe.objets);
    const nom='Biseau-boucles.galbescene',exemple=path.join(path.dirname(html),'Exemples',nom);
    const buffer=fs.readFileSync(fs.existsSync(exemple)?exemple:path.join(__dirname,'../examples',nom));
    await el('fichierScene').setInputFiles({name:nom,buffer,mimeType:'application/json'});
    await p.waitForFunction(()=>document.querySelectorAll('#listeScene [data-objet]').length===3);
    await clic('filScene');await capture('trois-etapes');
    await clic('aretesScene');await choisir(13);await clic('boucleScene');
    assert.match(await texte('etatElements'),/Objet 3 · 16 arêtes/);
    await p.click('#listeScene [data-objet="1"]');await clic('aretesScene');await clic('vivesScene');
    await el('outilAretes').selectOption('biseauter');await champ('largeurBiseau',5);await clic('validerAretes');
    const etapes=JSON.parse(buffer).objets;
    assert.deepEqual((await sauver()).objets[0].base,etapes[1].base);
    await choisir(12);await el('outilAretes').selectOption('couper');await champ('nombreCoupes',2);
    await clic('testerAretes');await clic('validerAretes');
    assert.deepEqual((await sauver()).objets[0].base,etapes[2].base);
    assert.match(await texte('etatElements'),/32 arêtes/);
    await p.setViewportSize({width:375,height:840});await clic('aretesScene');
    assert(await p.evaluate(()=>document.querySelector('#assemblage').scrollWidth<=innerWidth));
    assert.deepEqual(erreurs,[]);console.log(engine,'Biseau, boucles, aperçu, JSON, historique, export UV animé OK');
  }catch(e){
    await capture('echec-aretes');console.error(await texte('avertScene'),await texte('compteScene'),erreurs);throw e;
  }finally{await navigateur.close()}
}
main().catch(e=>{console.error(e.stack.slice(0,1000));process.exitCode=1});
