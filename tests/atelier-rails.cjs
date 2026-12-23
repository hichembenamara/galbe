// Vérifie l’exemple Faisceau dans l’atelier Galbe, hors ligne.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {execFileSync}=require('node:child_process');
const {env}=process,engine=process.argv[2]||'chromium';

async function main(){
  const fichier=path.resolve(__dirname,'../examples/Faisceau.json');
  assert(fs.existsSync(fichier),'Faisceau: exemple pas encore disponible');
  const modele=JSON.parse(fs.readFileSync(fichier,'utf8')),graphe=modele.etapes?.[0];
  assert.equal(graphe?.action,'graphe','Faisceau: le premier pas doit être un graphe');
  const noeuds=graphe.noeuds||[],gaine=noeuds.find(n=>n.id==='gaine'),colliers=noeuds.find(n=>n.id==='colliers');
  assert.equal(gaine?.type,'balayer','Faisceau: le nœud gaine doit balayer un profil');
  assert.equal(gaine.nom,'Gaine');
  const rayons=gaine.profil.map(([x,y])=>Math.hypot(x,y));
  assert(rayons.length>=3&&Math.max(...rayons)-Math.min(...rayons)>.1,'Gaine: le profil doit être non circulaire');
  assert.equal(colliers?.type,'repartir','Faisceau: les colliers doivent être répartis');
  assert.equal(colliers.nombre,'$colliers');
  assert.deepEqual(graphe.parametres?.colliers,{type:'entier',min:5,max:13,defaut:9});
  assert(noeuds.some(n=>n.nom==='Collier'),'Faisceau: source Collier absente');
  assert(modele.etapes.some(e=>e.action==='trajectoire'),'Faisceau: trajectoire animée absente');

  const navigateur=await require(env.PLAYWRIGHT||'playwright')[engine].launch({executablePath:env.BROWSER_PATH});
  try{
    const p=await navigateur.newPage({viewport:{width:1366,height:840}}),erreurs=[];
    p.on('dialog',d=>d.accept());p.on('pageerror',e=>erreurs.push(e.message));
    p.on('request',r=>{if(/^https?:/.test(r.url()))erreurs.push(r.url())});p.setDefaultTimeout(20000);
    const el=id=>p.locator('#'+id),clic=id=>el(id).click();
    const sortie=async(id,extension)=>{
      const [d]=await Promise.all([p.waitForEvent('download'),clic(id)]),b=fs.readFileSync(await d.path());
      assert(d.suggestedFilename().endsWith('.'+extension));
      if(env.EXPORT_DIR)await d.saveAs(path.join(env.EXPORT_DIR,engine+'-Faisceau.'+extension));
      return b;
    };
    const sauver=async()=>JSON.parse(await sortie('sauverScene','galbescene'));
    const baseDe=(scene,o)=>typeof o.base==='number'?scene.bases[o.base]:o.base;
    const html=env.GALBE_HTML||path.resolve(__dirname,'../dist/galbe.html');
    await p.goto(pathToFileURL(html).href);
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.length);
    await clic('scene');
    await el('fichierScene').setInputFiles({name:'Faisceau.json',buffer:fs.readFileSync(fichier),mimeType:'application/json'});
    await p.waitForFunction(()=>document.querySelector('#bilanLot').textContent.startsWith('Construction'));
    const scene=await sauver(),gaineObjet=scene.objets.find(o=>o.nom==='Gaine');
    assert(gaineObjet,'Faisceau: objet Gaine absent');
    const baseGaine=baseDe(scene,gaineObjet);
    assert(baseGaine?.uv?.length,'Gaine: coordonnées UV absentes');
    assert.equal(baseGaine.uv.length,baseGaine.faces.length*2,'Gaine: UV par coin de triangle');
    assert.equal(baseGaine.coutures?.length,baseGaine.faces.length,'Gaine: couture par arête de triangle');
    assert(baseGaine.coutures.includes(1),'Gaine: aucune couture marquée');
    const collier=scene.objets.find(o=>o.nom==='Collier');
    assert(collier,'Faisceau: objet Collier absent');
    const baseCollier=baseDe(scene,collier),instances=scene.objets.filter(o=>baseDe(scene,o)===baseCollier);
    assert.equal(instances.length,9,'Collier: les neuf objets doivent partager la même base');

    const anime=await sortie('glbAnime','glb');
    assert.equal(anime.toString('ascii',0,4),'glTF');
    const glb=JSON.parse(anime.subarray(20,20+anime.readUInt32LE(12)));
    assert(glb.animations?.length,'Faisceau: animation absente du GLB');
    await clic('undoScene');assert.notDeepEqual((await sauver()).objets,scene.objets,'Annulation sans effet après ouverture');
    await clic('redoScene');assert.deepEqual(await sauver(),scene,'Rétablissement différent de la scène ouverte');
    // Des écarts d’arrondi de atan2 entre moteurs ne doivent pas passer pour une retouche.
    const dossier=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'reprise-rails-'));
    try{
      fs.writeFileSync(path.join(dossier,'atelier.galbescene'),JSON.stringify(scene));
      const livre=path.join(path.dirname(html),'Outils','galbe-agent.cjs');
      const agent=fs.existsSync(livre)?livre:path.resolve(__dirname,'../dist/galbe-agent.cjs');
      const input=JSON.stringify({action:'simuler',operation:'construire',
        etapes:[{action:'regenerer',objet:gaineObjet.id,valeurs:{colliers:13}}]});
      const rep=JSON.parse(execFileSync(process.execPath,[agent,'atelier.galbescene'],{cwd:dossier,input,timeout:30000}));
      assert.equal(rep.applique,false);
      assert.equal(rep.etapes[0].rails.find(r=>r.id==='colliers').nombre,13);
    }finally{fs.rmSync(dossier,{recursive:true,force:true})}
    assert.deepEqual(erreurs,[]);console.log(engine,'Faisceau: JSON, UV/coutures, instances, GLB animé, undo/redo et hors ligne OK');
  }finally{await navigateur.close()}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1});
