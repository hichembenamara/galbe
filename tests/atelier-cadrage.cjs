// Vérifie le cadrage automatique de Pince.json via la commande assemblée.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {env}=process,engine=process.argv[2]||'chromium';

async function main(){
  const navigateur=await require(env.PLAYWRIGHT||'playwright')[engine].launch({executablePath:env.BROWSER_PATH});
  try{
    const p=await navigateur.newPage({viewport:{width:1366,height:840}}),erreurs=[];
    p.on('dialog',d=>d.accept());p.on('pageerror',e=>erreurs.push(e.message));
    p.on('request',r=>{if(/^https?:/.test(r.url()))erreurs.push(r.url())});p.setDefaultTimeout(20000);
    const el=id=>p.locator('#'+id),clic=id=>el(id).click(),texte=id=>el(id).textContent();
    const sortie=async id=>{const [d]=await Promise.all([p.waitForEvent('download'),clic(id)]);return fs.readFileSync(await d.path())};
    const sauver=async()=>JSON.parse(await sortie('sauverScene'));
    const chemin=path.resolve(__dirname,'../examples/Pince.json');
    const exemple=JSON.parse(fs.readFileSync(fs.existsSync(chemin)?chemin:'/examples/Pince.json','utf8'));
    const cadrage={action:'cadrerCamera',largeur:640,margePx:24,temps:[0,1.5,2.5,4]};
    const etapes=[...exemple.etapes,cadrage];

    await p.goto(pathToFileURL(env.GALBE_HTML||path.resolve(__dirname,'../dist/galbe.html')).href);
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.length);
    await clic('scene');const initial=await sauver();
    await p.locator('summary').filter({hasText:'Construction JSON'}).click();
    await el('lotScene').fill(JSON.stringify({action:'simuler',operation:'construire',etapes}));
    await el('videScene').check();await clic('essaiLot');
    assert.match(await texte('bilanLot'),/^Simulation · /);assert.deepEqual(await sauver(),initial);

    await el('lotScene').fill(JSON.stringify({action:'construire',etapes}));await clic('validerLot');
    assert.match(await texte('bilanLot'),/^Construction · /);
    const appliquee=await sauver(),avant=exemple.etapes.find(e=>e.action==='plateau').plateau.camera;
    const camera=appliquee.plateau.camera;
    assert.equal(appliquee.objets.length,exemple.etapes.filter(e=>e.action==='fabriquer').length);
    for(const k of ['nom','focale','capteur','roulis'])assert.equal(camera[k],avant[k]);
    const translation=camera.position.map((v,i)=>v-avant.position[i]);
    assert(translation.some(v=>Math.abs(v)>1e-8));
    for(let i=0;i<3;i++)assert(Math.abs(camera.cible[i]-avant.cible[i]-translation[i])<1e-8);
    await clic('undoScene');assert.deepEqual(await sauver(),initial);
    assert.deepEqual(erreurs,[]);
    console.log(engine,'Pince.json : cadrage simulé et appliqué, pose caméra et annulation OK');
  }finally{await navigateur.close()}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1});
