// Vérifie les lots de tissu, particules et corps rigides via l’import JSON et leurs exports.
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
    const lireAnime=async()=>{
      const b=await sortie('glbAnime');assert.equal(b.toString('ascii',0,4),'glTF');
      return JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
    };
    await p.goto(pathToFileURL(env.GALBE_HTML||path.resolve(__dirname,'../dist/galbe.html')).href);
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.length);
    await clic('scene');
    for(const nom of ['Voile','Etincelles','Balancier']){
      const fichier=path.resolve(__dirname,`../examples/${nom}.json`),modele=JSON.parse(fs.readFileSync(fichier,'utf8'));
      await el('fichierScene').setInputFiles({name:`${nom}.json`,buffer:fs.readFileSync(fichier),mimeType:'application/json'});
      await p.waitForFunction(()=>document.querySelector('#bilanLot').textContent.startsWith('Construction'));
      const bilan=await texte('bilanLot');assert.match(bilan,/\d+ étapes/);
      const scene=await sauver();assert(scene.objets.length>0,`${nom}: scène vide`);
      const noms=scene.objets.map(o=>o.nom);
      for(const etape of modele.etapes.filter(e=>e.action==='fabriquer'))assert(noms.includes(etape.nom),`${nom}: objet ${etape.nom} absent`);
      if(nom==='Voile')assert(scene.objets.some(o=>o.formes?.length&&o.mouvement?.actions.length),'Voile: animation de tissu absente');
      if(nom==='Etincelles'){
        const source=modele.etapes.find(e=>e.action==='particules'),granules=scene.objets.filter(o=>o.nom.startsWith('Granule d’ambre · '));
        assert.equal(granules.length,source.nombre);assert(granules.every(o=>o.cles.length>1),'Etincelles: trajectoires absentes');
      }
      if(nom==='Balancier')assert(scene.objets.some(o=>o.cles.length>1),'Balancier: pas de clés rigides');
      const anime=await lireAnime();assert.equal(anime.asset.version,'2.0');
      assert(anime.animations?.some(a=>a.channels.length>0),`${nom}: GLB sans animation`);
    }
    assert.deepEqual(erreurs,[]);console.log(engine,'Voile, Etincelles et Balancier: chargement JSON, données physiques et GLB animé OK');
  }finally{await navigateur.close()}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1});
