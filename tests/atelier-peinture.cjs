// Vérifie les cartes UV nommées, les peintures masquées et leur export texturé.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {env}=process,engine=process.argv[2]||'chromium';

async function main(){
  const fichier=path.resolve(__dirname,'../examples/Embleme.json');
  assert(fs.existsSync(fichier),'Embleme: exemple pas encore disponible');
  const modele=JSON.parse(fs.readFileSync(fichier,'utf8'));
  const etapes=modele.etapes;
  assert(Array.isArray(etapes),'Embleme: étapes de construction absentes');
  assert(etapes.some(e=>e.action==='memoriserUV'&&e.nom==='Face'));
  assert(etapes.some(e=>e.action==='memoriserUV'&&e.nom==='Biais'));
  const peintures=etapes.filter(e=>e.action==='peindre');
  const attributs=peintures.map(e=>e.cible?.attribut).filter(Boolean);
  const canaux=peintures.map(e=>e.cible?.canal).filter(Boolean);
  assert(attributs.length,'Embleme: peinture du masque absente');
  assert(canaux.includes('couleur'),'Embleme: peinture de texture couleur absente');
  const sculpture=etapes.find(e=>e.action==='sculpter');
  assert(sculpture?.masque&&attributs.includes(sculpture.masque),'Embleme: sculpture liée au masque peint absente');

  const navigateur=await require(env.PLAYWRIGHT||'playwright')[engine].launch({executablePath:env.BROWSER_PATH});
  try{
    const p=await navigateur.newPage({viewport:{width:1366,height:840}}),erreurs=[];
    p.on('dialog',d=>d.accept());p.on('pageerror',e=>erreurs.push(e.message));
    p.on('request',r=>{if(/^https?:/.test(r.url()))erreurs.push(r.url())});p.setDefaultTimeout(20000);
    const el=id=>p.locator('#'+id),clic=id=>el(id).click();
    const sortie=async id=>{const [d]=await Promise.all([p.waitForEvent('download'),clic(id)]);return fs.readFileSync(await d.path())};
    const sauver=async()=>JSON.parse(await sortie('sauverScene'));
    await p.goto(pathToFileURL(env.GALBE_HTML||path.resolve(__dirname,'../dist/galbe.html')).href);
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.length);
    await clic('scene');
    await el('fichierScene').setInputFiles({name:'Embleme.json',buffer:fs.readFileSync(fichier),mimeType:'application/json'});
    await p.waitForFunction(()=>document.querySelector('#bilanLot').textContent.startsWith('Construction'));
    const scene=await sauver(),objet=scene.objets.find(o=>o.id===1);
    assert(objet,'Embleme: objet 1 absent');
    const champs=scene.bases[objet.base].attributs.champs;
    for(const nom of ['Face','Biais'])assert(champs.some(c=>c.nom==='UV:'+nom&&c.mode==='coins'&&c.type==='vecteur'),`Carte UV ${nom} absente`);
    const masque=champs.find(c=>c.nom===sculpture.masque&&c.mode==='sommets'&&c.type==='nombre');
    assert(masque,'Attribut de masque numérique absent');
    assert(masque.valeurs.some(v=>v>0)&&masque.valeurs.some(v=>v<1),'Masque peint sans contraste');
    assert(Number.isInteger(objet.texture)&&scene.textures?.[objet.texture],'Texture couleur absente');
    const glb=await sortie('glbScene');assert.equal(glb.toString('ascii',0,4),'glTF');
    const documentGLB=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)));
    assert(documentGLB.images?.length,'GLB sans image');
    assert(documentGLB.images.some(i=>i.mimeType==='image/png'),'Image PNG intégrée au GLB absente');
    assert(documentGLB.meshes.some(m=>m.primitives.some(pr=>pr.attributes.TEXCOORD_0!==undefined)),'Coordonnées UV absentes du GLB');
    await clic('undoScene');
    assert.notDeepEqual((await sauver()).objets,scene.objets,'Annulation sans effet après le lot');
    await clic('redoScene');const retour=await sauver();
    assert.deepEqual(retour.objets,scene.objets);assert.deepEqual(retour.bases,scene.bases);assert.deepEqual(retour.textures,scene.textures);
    assert.deepEqual(erreurs,[]);console.log(engine,'Embleme: import, masque, cartes UV Face/Biais, peinture, sculpture et GLB avec image OK');
  }finally{await navigateur.close()}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1});
