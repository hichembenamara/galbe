// Vérifie la retopologie d’une main liée dans l’atelier Galbe, avec annulation et export.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {env}=process,engine=process.argv[2]||'chromium';

async function main(){
  const navigateur=await require(env.PLAYWRIGHT||'playwright')[engine].launch({executablePath:env.BROWSER_PATH});
  try{
    const p=await navigateur.newPage({viewport:{width:1366,height:840}}),erreurs=[];
    p.on('dialog',d=>d.accept());p.on('pageerror',e=>erreurs.push(e.message));
    p.on('request',r=>{if(/^https?:/.test(r.url()))erreurs.push(r.url())});p.setDefaultTimeout(20000);
    const el=id=>p.locator('#'+id),clic=id=>el(id).click();
    const sortie=async id=>{const [d]=await Promise.all([p.waitForEvent('download'),clic(id)]);return fs.readFileSync(await d.path())};
    const sauver=async()=>JSON.parse((await sortie('sauverScene')).toString());
    const exemple=JSON.parse(fs.readFileSync(path.join(__dirname,'../examples/Main.json'),'utf8'));

    await p.goto(pathToFileURL(env.GALBE_HTML||path.resolve(__dirname,'../dist/galbe.html')).href);
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.length);
    await clic('scene');await clic('supprScene');
    await p.locator('summary').filter({hasText:'Construction JSON'}).click();
    await el('lotScene').fill(JSON.stringify(exemple));await clic('validerLot');
    const initial=await sauver(),source=initial.objets.find(o=>o.id===1);
    assert(source);assert.equal(initial.bases[source.base].faces.length/3,28252);
    assert.equal(source.squelette.os.length,21);
    await el('lotScene').fill(JSON.stringify({action:'construire',etapes:[
      {action:'retopologiser',objet:1,cible:6000,angle:70,ecartMaxMm:0.7}
    ]}));await clic('validerLot');
    const scene=await sauver(),original=scene.objets.find(o=>o.id===1),nouveau=scene.objets.find(o=>o.id!==1);
    assert(original&&nouveau);assert.equal(original.visible,false);assert.equal(nouveau.visible,true);
    assert.equal(scene.actif,nouveau.id);assert.equal(scene.bases[nouveau.base].faces.length/3,6000);
    assert.equal(nouveau.squelette.os.length,source.squelette.os.length);
    const glb=await sortie('glbAnime');assert.equal(glb.toString('ascii',0,4),'glTF');
    await clic('undoScene');assert.deepEqual(await sauver(),initial);
    assert.deepEqual(erreurs,[]);
    console.log(engine,'Retopologie Main : 6000 triangles, original masqué, actif, squelette, undo et GLB animé OK');
  }finally{await navigateur.close()}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1});
