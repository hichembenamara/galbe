// Vérifie l’import des volumes, leur sauvegarde et leurs exports GLB.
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
    const sortie=async(id,nom,extension)=>{
      const [d]=await Promise.all([p.waitForEvent('download'),clic(id)]),b=fs.readFileSync(await d.path());
      assert(d.suggestedFilename().endsWith('.'+extension));
      if(env.EXPORT_DIR)await d.saveAs(path.join(env.EXPORT_DIR,engine+'-'+nom+'.'+extension));
      return b;
    };
    const lireGLB=async(nom,anime)=>{
      const b=await sortie(anime?'glbAnime':'glbScene',nom,'glb');assert.equal(b.toString('ascii',0,4),'glTF');
      return JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
    };
    await p.goto(pathToFileURL(env.GALBE_HTML||path.resolve(__dirname,'../dist/galbe.html')).href);
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.length);
    await clic('scene');
    for(const [nom,objet,anime] of [['Bassin','Liquide',true],['Panache','Fumée',false]]){
      const fichier=path.resolve(__dirname,`../examples/${nom}.json`),modele=JSON.parse(fs.readFileSync(fichier,'utf8'));
      await el('fichierScene').setInputFiles({name:`${nom}.json`,buffer:fs.readFileSync(fichier),mimeType:'application/json'});
      await p.waitForFunction(()=>document.querySelector('#bilanLot').textContent.startsWith('Construction'));
      const scene=JSON.parse(await sortie('sauverScene',nom,'galbescene'));
      assert.equal(scene.galbeScene,11,`${nom}: version de scène`);
      assert(scene.objets.length>1,`${nom}: objets de décor absents`);
      const premier=scene.objets[0];assert.equal(premier.id,1,`${nom}: premier id`);assert.equal(premier.nom,objet);
      if(anime)assert.equal(premier.formes.length,8,'Bassin: les 8 formes animées sont absentes');
      else assert(!premier.mouvement?.actions?.length&&!(premier.cles?.length>1),'Panache: objet non statique');
      assert(modele.etapes.some(e=>e.action===(anime?'liquide':'fumee')&&e.nom===objet),`${nom}: exemple incompatible`);
      const glb=await lireGLB(nom,anime);assert.equal(glb.asset.version,'2.0');
      assert.equal(!!glb.animations,anime,`${nom}: animation GLB inattendue ou absente`);
    }
    assert.deepEqual(erreurs,[]);console.log(engine,'Bassin et Panache: import JSON, scène V11 et exports GLB OK');
  }finally{await navigateur.close()}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1});
