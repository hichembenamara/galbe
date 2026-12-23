// Exerce les recettes, les pixels de la vue et le GLB animé dans la page autonome.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {env}=process,engine=process.argv[2]||'chromium';

async function main(){
  const navigateur=await require(env.PLAYWRIGHT||'playwright')[engine].launch({executablePath:env.BROWSER_PATH});
  try{
    const p=await navigateur.newPage({viewport:{width:1366,height:840}}),erreurs=[];
    p.on('dialog',d=>d.accept());p.on('pageerror',e=>erreurs.push(e.message));
    p.on('request',r=>{if(/^https?:/.test(r.url()))erreurs.push(r.url())});p.setDefaultTimeout(30000);
    const el=id=>p.locator('#'+id),clic=id=>el(id).click();
    const sortie=async id=>{const [d]=await Promise.all([p.waitForEvent('download'),clic(id)]);return fs.readFileSync(await d.path())};
    const sauver=async()=>JSON.parse(await sortie('sauverScene'));
    const exemple=nom=>fs.readFileSync(path.resolve(__dirname,'../examples/'+nom+'.json'));
    await p.goto(pathToFileURL(env.GALBE_HTML||path.resolve(__dirname,'../dist/galbe.html')).href);
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.length);
    await clic('scene');
    await el('fichierScene').setInputFiles({name:'Geste.json',buffer:exemple('Geste'),mimeType:'application/json'});
    await p.waitForFunction(()=>document.querySelector('#bilanLot').textContent.startsWith('Construction'));
    await el('videScene').uncheck();
    await el('lotScene').fill(exemple('Capteurs').toString());
    await clic('essaiLot');assert.match(await el('bilanLot').textContent(),/^Simulation/);
    assert.equal((await sauver()).objets.length,1);
    await clic('validerLot');assert.match(await el('bilanLot').textContent(),/^Construction/);
    const s=await sauver(),capsules=s.objets.slice(2);
    assert.equal(capsules.length,29);
    assert(capsules.every(o=>o.parent===1&&o.base===capsules[0].base&&o.mouvement));
    const glb=await sortie('glbAnime'),g=JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12)));
    assert.equal(g.skins[0].joints.length,21);
    assert.equal(g.meshes.length,2);
    assert.equal(g.nodes.filter(n=>n.mesh===1).length,29);
    await clic('undoScene');assert.equal((await sauver()).objets.length,1);
    await el('fichierScene').setInputFiles({name:'Capteurs.glb',buffer:glb,mimeType:'model/gltf-binary'});
    await p.waitForFunction(()=>document.querySelectorAll('#listeScene [data-objet]').length===30);
    const relu=await sauver();
    assert.equal(relu.objets.length,30);
    assert(relu.objets.filter(o=>o.mouvement).length>=20);
    assert.equal(relu.objets.filter(o=>o.nom.startsWith('Capteur ')).length,29);
    assert.deepEqual(erreurs,[]);
    console.log(engine,'Capteurs, simulation, 29 instances animées, annulation et réimport OK');
  }finally{await navigateur.close()}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1});
