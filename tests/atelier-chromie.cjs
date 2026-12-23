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
    await el('lotScene').fill(exemple('Chromie').toString());
    await clic('essaiLot');assert.match(await el('bilanLot').textContent(),/^Simulation/);
    assert.equal((await sauver()).objets[0].couleurActive,undefined);
    await clic('validerLot');assert.match(await el('bilanLot').textContent(),/^Construction/);
    const s=await sauver();
    assert.equal(s.galbeScene,15);assert.equal(s.objets[0].couleurActive,'Contacts');
    const champ=s.bases[0].attributs.champs.find(c=>c.nom==='Contacts');
    assert.equal(champ.valeurs.length,3*14128);
    await p.waitForFunction(()=>{
      const c=document.querySelector('#vueScene'),rgba=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      let turquoise=0,ambre=0;
      for(let i=0;i<rgba.length;i+=4){
        if(rgba[i+1]>rgba[i]+65&&rgba[i+2]>rgba[i]+45)turquoise++;
        if(rgba[i]>rgba[i+2]+80&&rgba[i+1]>rgba[i+2]+35)ambre++;
      }
      return turquoise>1000&&ambre>100;
    });
    const glb=await sortie('glbAnime'),g=JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12)));
    assert.equal(g.skins[0].joints.length,21);assert.ok(g.animations.length);
    assert.ok(Number.isInteger(g.meshes[0].primitives[0].attributes.COLOR_0));
    await clic('undoScene');assert.equal((await sauver()).objets[0].couleurActive,undefined);
    await el('fichierScene').setInputFiles({name:'Chromie.glb',buffer:glb,mimeType:'model/gltf-binary'});
    await p.waitForFunction(()=>document.querySelector('#nomScene').value.startsWith('Chromie'));
    const relu=await sauver();
    assert.equal(relu.objets[0].couleurActive,'COLOR_0');
    const couleurs=relu.bases[0].attributs.champs.find(c=>c.nom==='COLOR_0').valeurs;
    s.bases[0].faces.forEach((v,i)=>{
      for(let k=0;k<3;k++)assert.equal(couleurs[3*i+k],Math.fround(champ.valeurs[3*v+k]));
    });
    const ply=await sortie('plyScene');
    assert.match(ply.toString('ascii',0,42),/^ply\r?\nformat binary_little_endian 1\.0/);
    await el('fichierScene').setInputFiles({name:'Pose.ply',buffer:ply,mimeType:'application/octet-stream'});
    await p.waitForFunction(()=>document.querySelector('#nomScene').value==='Pose.ply');
    const pose=await sauver(),o=pose.objets.at(-1),b=pose.bases[o.base];
    assert.equal(o.couleurActive,'COLOR_0');assert.deepEqual(o.rgb,[255,255,255]);
    assert.equal(b.faces.length,84756);
    const c=b.attributs.champs.find(c=>c.nom==='COLOR_0');
    assert.equal(c.mode,'sommets');assert.equal(c.valeurs.length,b.pos.length);
    for(let i=0;i<b.faces.length;i++)for(let k=0;k<3;k++)
      assert(Math.abs(c.valeurs[3*b.faces[i]+k]-couleurs[3*i+k])<.005);
    await clic('undoScene');assert.equal((await sauver()).objets.length,relu.objets.length);
    assert.deepEqual(erreurs,[]);
    console.log(engine,'Chromie V15, simulation, aperçu, annulation et couleurs GLB et PLY sur 84 756 coins réimportés OK');
  }finally{await navigateur.close()}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1});
