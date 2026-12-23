// Exerce le squelette de Main.json dans l’atelier Galbe et ses deux exports GLB.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {env}=process,engine=process.argv[2]||'chromium';

async function main(){
  const navigateur=await require(env.PLAYWRIGHT||'playwright')[engine].launch({executablePath:env.BROWSER_PATH});
  try{
    const p=await navigateur.newPage({viewport:{width:1366,height:840}}),erreurs=[];
    p.on('dialog',d=>d.accept());p.on('pageerror',e=>erreurs.push(e.message));
    p.on('request',r=>{if(/^https?:/.test(r.url()))erreurs.push(r.url())});
    p.setDefaultTimeout(14000);
    const el=id=>p.locator('#'+id),clic=id=>el(id).click(),texte=id=>el(id).textContent();
    const sortie=async id=>{
      const [d]=await Promise.all([p.waitForEvent('download'),clic(id)]);
      return fs.readFileSync(await d.path());
    };
    const sauver=async()=>JSON.parse(await sortie('sauverScene'));
    const lireGLB=async id=>{
      const b=await sortie(id);
      assert.equal(b.toString('ascii',0,4),'glTF');
      return JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
    };
    const exemple=JSON.parse(fs.readFileSync(path.join(__dirname,'../examples/Main.json'),'utf8'));

    await p.goto(pathToFileURL(env.GALBE_HTML||path.resolve(__dirname,'../dist/galbe.html')).href);
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.length);
    await clic('scene');await clic('supprScene');
    const vide=await sauver();assert.deepEqual(vide.objets,[]);
    await p.locator('summary').filter({hasText:'Construction JSON'}).click();
    await el('lotScene').fill(JSON.stringify({action:'simuler',operation:'construire',etapes:exemple.etapes}));
    await el('videScene').check();await clic('essaiLot');
    assert.match(await texte('bilanLot'),/^Simulation/);assert.deepEqual(await sauver(),vide);

    await el('lotScene').fill(JSON.stringify(exemple));await clic('validerLot');
    const scene=await sauver(),objet=scene.objets[0];
    assert.equal(scene.galbeScene,9);assert.equal(scene.objets.length,1);
    assert.equal(objet.squelette.os.length,21);
    assert.equal(objet.squelette.indices.length,4*scene.bases[objet.base].pos.length/3);
    assert.equal(objet.squelette.poids.length,objet.squelette.indices.length);
    for(let i=0;i<objet.squelette.poids.length;i+=4){
      const poids=objet.squelette.poids.slice(i,i+4);
      assert(Math.abs(poids.reduce((a,b)=>a+b,0)-1)<1e-6);
      assert(objet.squelette.indices.slice(i,i+4).every(n=>n<21));
    }
    await el('axeTemps').evaluate(n=>{n.value='1';n.dispatchEvent(new Event('input',{bubbles:true}))});
    assert.equal(+await el('axeTemps').inputValue(),1);
    const statique=await lireGLB('glbScene'),anime=await lireGLB('glbAnime');
    assert.equal(statique.asset.version,'2.0');assert.equal(statique.skins,undefined);
    assert.equal(statique.animations,undefined);
    assert.equal(anime.asset.version,'2.0');assert.equal(anime.skins.length,1);
    assert.equal(anime.skins[0].joints.length,21);
    const attributs=anime.meshes[0].primitives[0].attributes;
    assert.notEqual(attributs.JOINTS_0,undefined);assert.notEqual(attributs.WEIGHTS_0,undefined);

    const avantRefus=await sauver();
    await el('lotScene').fill(JSON.stringify({action:'construire',etapes:[
      {action:'regler',objet:1,pile:[{type:'subdiviser',valeur:1}]}
    ]}));await clic('validerLot');
    assert.match(await texte('avertScene'),/Étape 1/);
    assert.deepEqual(await sauver(),avantRefus);
    assert.deepEqual(erreurs,[]);console.log(engine,'Squelette Main.json, pose, GLB statique/animé et refus atomique OK');
  }finally{await navigateur.close()}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1});
