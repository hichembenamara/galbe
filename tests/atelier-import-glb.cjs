// Vérifie l’import GLB binaire dans l’atelier, ses données, son historique et ses exports.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {env}=process,engine=process.argv[2]||'chromium',dist=path.resolve(__dirname,'../dist');

const {traiterOrdre,ecrireScene,exporterSceneAnimee}=require(env.GALBE_AGENT||path.join(dist,'galbe-agent.cjs'));
function exemple(nom){
  const recette=require('../examples/'+nom+'.json');
  return traiterOrdre({galbeScene:1,actif:0,objets:[]},recette).scene;
}

async function main(){
  const navigateur=await require(env.PLAYWRIGHT||'playwright')[engine].launch({executablePath:env.BROWSER_PATH});
  try{
    const p=await navigateur.newPage({viewport:{width:1366,height:840}}),erreurs=[];
    p.on('dialog',d=>d.accept());p.on('pageerror',e=>erreurs.push(e.message));
    p.on('request',r=>{if(/^https?:/.test(r.url()))erreurs.push(r.url())});p.setDefaultTimeout(20000);
    const el=id=>p.locator('#'+id),clic=id=>el(id).click();
    const sortie=async(id,extension,nom,exporter=true)=>{
      const [d]=await Promise.all([p.waitForEvent('download'),clic(id)]);
      assert(d.suggestedFilename().endsWith('.'+extension));
      if(exporter&&env.EXPORT_DIR)await d.saveAs(path.join(env.EXPORT_DIR,engine+nom));
      return fs.readFileSync(await d.path());
    };
    const sauver=async(exporter=false)=>JSON.parse(await sortie('sauverScene','galbescene','-retour.galbescene',exporter));
    const ouvrir=async(nom,buffer,nombre=nom==='Orion.glb'?23:24)=>{
      await el('fichierScene').setInputFiles({name:nom,buffer,mimeType:'model/gltf-binary'});
      if(nom==='tronque.glb')return;
      await p.waitForFunction(n=>document.querySelectorAll('#listeScene [data-objet]').length===n,
        nombre);
    };
    const docGLB=async(nom='-retour.glb')=>{
      const b=await sortie('glbAnime','glb',nom);
      assert.equal(b.toString('ascii',0,4),'glTF');assert.equal(b.readUInt32LE(8),b.length);
      return JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
    };
    await p.goto(pathToFileURL(env.GALBE_HTML||path.join(dist,'galbe.html')).href);
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.length);
    await clic('scene');

    const source=exemple('Orion'),orion=Buffer.from(exporterSceneAnimee(source));
    await ouvrir('Orion.glb',orion);
    const scene=await sauver(true),reference=JSON.parse(ecrireScene(source));
    assert.equal(scene.objets.length,23);
    assert.deepEqual(scene.textures,reference.textures,'Cartes importées différentes');
    const parId=new Map(scene.objets.map(o=>[o.id,o.nom]));
    assert.equal(parId.size,23);
    for(const o of reference.objets){
      const importe=scene.objets.find(x=>x.nom===o.nom);assert(importe,o.nom);
      assert.equal(importe.parent?parId.get(importe.parent):null,
        reference.objets.find(x=>x.id===o.parent)?.nom??null,o.nom+' parent');
      for(const k of ['rgb','metal','rough'])assert.deepEqual(importe[k],o[k],o.nom+' '+k);
      assert.deepEqual(importe.matieres,o.matieres,o.nom+' matières');
      assert.deepEqual(importe.affectation,o.affectation,o.nom+' cartes de matière');
    }
    assert.equal(scene.objets.filter(o=>o.mouvement?.actions.some(a=>a.pistes.some(p=>p.cles.length>1))).length,4);
    const anime=await docGLB();
    assert.equal(anime.nodes.length,23);assert(anime.animations?.some(a=>a.channels.length));

    await el('couleurScene').evaluate(n=>{n.value='#42aabb';n.dispatchEvent(new Event('input',{bubbles:true}));n.dispatchEvent(new Event('change',{bubbles:true}))});
    await clic('undoScene');assert.deepEqual((await sauver()).objets,scene.objets,'undoScene ne restaure pas Orion');
    const tronque=orion.subarray(0,-4);
    await ouvrir('tronque.glb',tronque);
    await p.waitForFunction(()=>document.querySelector('#avertScene').textContent.includes('GLB'));
    assert.deepEqual((await sauver()).objets,scene.objets,'GLB tronqué a muté la scène');

    await ouvrir('Optique.glb',Buffer.from(exporterSceneAnimee(exemple('Optique'))));
    const optique=await sauver();assert.equal(optique.objets.length,24);
    assert(optique.plateau?.camera,'Optique: plateau ou caméra absents');
    assert(optique.plateau.lumieres?.length,'Optique: lumières du plateau absentes');
    await ouvrir('Geste.glb',Buffer.from(exporterSceneAnimee(exemple('Geste'))),1);
    const geste=await sauver(),porteur=geste.objets.find(o=>o.squelette);
    assert(porteur,'Geste: squelette absent');assert.equal(porteur.squelette.os.length,21);
    assert.equal(porteur.formes?.length,1,'Geste: forme absente');
    const pistes=porteur.mouvement?.actions.flatMap(a=>a.pistes)||[];
    assert(pistes.some(x=>x.canal==='forme.0'&&x.cles.length>1),'Geste: piste de forme absente');
    assert(porteur.squelette.os.some(os=>os.cles.length>1),'Geste: pistes de rotation absentes');
    const gesteAnime=await docGLB('-geste-retour.glb');
    assert.equal(gesteAnime.skins?.[0]?.joints.length,21,'GLB Geste: articulations absentes');
    assert(gesteAnime.meshes.some(m=>m.primitives.some(p=>p.targets?.length)),'GLB Geste: targets absentes');
    const canaux=gesteAnime.animations?.flatMap(a=>a.channels)||[];
    assert(canaux.some(c=>c.target.path==='weights'),'GLB Geste: animation de weights absente');
    assert(canaux.some(c=>c.target.path==='rotation'&&gesteAnime.skins[0].joints.includes(c.target.node)),
      'GLB Geste: animation de rotation des articulations absente');
    await clic('undoScene');assert.deepEqual(await sauver(),optique,'undoScene ne restaure pas Optique');
    await clic('redoScene');assert.deepEqual(await sauver(),geste,'redoScene ne restaure pas Geste');
    assert.deepEqual(erreurs,[]);
    console.log(engine,'Import GLB Orion, undo, refus tronqué, Optique et aller-retour Geste (21 os, forme, pistes animées, GLB) OK');
  }finally{await navigateur.close()}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1});
