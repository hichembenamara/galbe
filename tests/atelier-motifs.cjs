// Vérifie la cuisson des trois cartes de matière dans l’atelier et leur export GLB.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {env}=process,engine=process.argv[2]||'chromium';

async function main(){
  const fichier=path.resolve(__dirname,'../examples/Mineral.json');
  assert(fs.existsSync(fichier),'Mineral: exemple pas encore disponible');
  const modele=JSON.parse(fs.readFileSync(fichier,'utf8'));
  const cuissons=modele.etapes?.filter(e=>e.action==='cuireMatiere'&&e.objet===1)||[];
  assert.equal(cuissons.length,1,'Mineral: cuisson de l’objet 1 absente ou répétée');
  const {largeur,hauteur}=cuissons[0];
  assert(Number.isInteger(largeur)&&Number.isInteger(hauteur),'Mineral: dimensions de cuisson absentes');

  const navigateur=await require(env.PLAYWRIGHT||'playwright')[engine].launch({executablePath:env.BROWSER_PATH});
  try{
    const p=await navigateur.newPage({viewport:{width:1366,height:840}}),erreurs=[];
    p.on('dialog',d=>d.accept());p.on('pageerror',e=>erreurs.push(e.message));
    p.on('request',r=>{if(/^https?:/.test(r.url()))erreurs.push(r.url())});p.setDefaultTimeout(20000);
    const el=id=>p.locator('#'+id),clic=id=>el(id).click();
    const sortie=async(id,nom,extension)=>{
      const [d]=await Promise.all([p.waitForEvent('download'),clic(id)]),b=fs.readFileSync(await d.path());
      assert(d.suggestedFilename().endsWith('.'+extension));
      if(env.EXPORT_DIR)await d.saveAs(path.join(env.EXPORT_DIR,engine+'-'+nom+'.'+extension));
      return b;
    };
    const sauver=async()=>JSON.parse(await sortie('sauverScene','Mineral','galbescene'));
    await p.goto(pathToFileURL(env.GALBE_HTML||path.resolve(__dirname,'../dist/galbe.html')).href);
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.length);
    await clic('scene');
    await el('fichierScene').setInputFiles({name:'Mineral.json',buffer:fs.readFileSync(fichier),mimeType:'application/json'});
    await p.waitForFunction(()=>document.querySelector('#bilanLot').textContent.startsWith('Construction'));
    const scene=await sauver(),objet=scene.objets.find(o=>o.id===1);
    assert(objet,'Mineral: objet 1 absent');
    for(const canal of ['texture','carteRugosite','carteNormale']){
      const carte=scene.textures?.[objet[canal]];
      assert(carte,`Carte ${canal} absente après cuisson`);
      assert.deepEqual([carte.largeur,carte.hauteur],[largeur,hauteur],`Dimensions de ${canal}`);
    }
    const glb=await sortie('glbScene','Mineral','glb');
    assert.equal(glb.toString('ascii',0,4),'glTF');
    const documentGLB=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)));
    assert.equal(documentGLB.images?.length,3,'Le GLB doit contenir les trois cartes');
    assert(documentGLB.meshes.some(m=>m.primitives.some(pr=>pr.attributes.TANGENT!==undefined)),'Tangentes GLB absentes');
    const anime=await sortie('glbAnime','Mineral-anime','glb');
    const a=JSON.parse(anime.subarray(20,20+anime.readUInt32LE(12)));
    assert(a.animations?.[0].channels.some(c=>a.nodes[c.target.node].name==='Trotteuse'&&c.target.path==='rotation'));
    function images(doc,b){
      const debut=28+b.readUInt32LE(12);
      return doc.images.map(i=>{
        const v=doc.bufferViews[i.bufferView],offset=debut+(v.byteOffset??0);
        return b.subarray(offset,offset+v.byteLength);
      });
    }
    assert.deepEqual(images(documentGLB,glb),images(a,anime));
    await clic('undoScene');assert.notDeepEqual((await sauver()).objets,scene.objets,'Annulation sans effet après le lot');
    await clic('redoScene');const retour=await sauver();
    assert.deepEqual(retour.objets,scene.objets);assert.deepEqual(retour.textures,scene.textures);
    assert.deepEqual(erreurs,[]);console.log(engine,'Mineral: trois cartes cuites, dimensions, GLB images/tangentes, undo/redo OK');
  }finally{await navigateur.close()}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1});
