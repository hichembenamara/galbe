// Vérifie le chargement autonome d'une scène V11, ses matières et ses exports.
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
    const scene={galbeScene:11,actif:1,prochainObjet:2,plateau:{
      camera:{nom:'Caméra plateau',position:[0,-900,650],cible:[0,0,0],focale:50,capteur:36,roulis:0},
      lumieres:[{nom:'Soleil plateau',type:'soleil',position:[-500,-700,900],cible:[0,0,0],rgb:[255,244,220],intensite:1000}],
      environnement:{rgb:[48,56,72],intensite:.25,sol:true}},objets:[{
      id:1,nom:'Cube rouge',groupe:'Collection',parent:0,visible:true,p:[0,0,0],r:[0,0,0],s:[1,1,1],
      rgb:[220,180,150],metal:0,rough:.4,cles:[{t:0,p:[0,0,0],r:[0,0,0],s:[1,1,1]},
        {t:1,p:[0,0,0],r:[0,0,45],s:[1,1,1]}],pile:[],
      base:{pos:[-100,-100,-100,100,-100,-100,100,100,-100,-100,100,-100,-100,-100,100,
        100,-100,100,100,100,100,-100,100,100],faces:[0,2,1,0,3,2,4,5,6,4,6,7,0,1,5,0,5,4,
        1,2,6,1,6,5,2,3,7,2,7,6,3,0,4,3,4,7]},
      matieres:[{nom:'Rouge vif',rgb:[240,22,18],metal:0,rough:.35}],
      affectation:[1,1,0,0,0,0,0,0,0,0,0,0]
    }]};
    scene.bases=[scene.objets[0].base];scene.objets[0].base=0;
    const docGLB=async id=>{const b=await sortie(id);assert.equal(b.toString('ascii',0,4),'glTF');
      return JSON.parse(b.subarray(20,20+b.readUInt32LE(12)))};
    await p.goto(pathToFileURL(env.GALBE_HTML||path.resolve(__dirname,'../dist/galbe.html')).href);
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.length);
    await clic('scene');await el('fichierScene').setInputFiles({name:'Cube-plateau.galbescene',
      buffer:Buffer.from(JSON.stringify(scene)),mimeType:'application/json'});
    await p.waitForFunction(()=>document.querySelector('#nomScene').value==='Cube rouge');
    assert.match(await texte('compteScene'),/^1 visible/);
    const sauv=async()=>JSON.parse(await sortie('sauverScene'));
    const initial=await sauv();assert.equal(initial.galbeScene,11);assert.deepEqual(initial.plateau,scene.plateau);
    assert.deepEqual(initial.objets[0].matieres,scene.objets[0].matieres);
    assert.deepEqual(initial.objets[0].affectation,scene.objets[0].affectation);
    await el('couleurScene').evaluate(n=>{n.value='#42aabb';n.dispatchEvent(new Event('input',{bubbles:true}));n.dispatchEvent(new Event('change',{bubbles:true}))});
    const modifiee=await sauv();assert.deepEqual(modifiee.plateau,scene.plateau);
    assert.deepEqual(modifiee.objets[0].rgb,[66,170,187]);
    await clic('undoScene');
    const annulee=await sauv();assert.deepEqual(annulee.plateau,scene.plateau);
    assert.deepEqual(annulee.objets[0].rgb,initial.objets[0].rgb);
    assert.deepEqual(annulee.objets[0].matieres,scene.objets[0].matieres);
    assert.deepEqual(annulee.objets[0].affectation,scene.objets[0].affectation);
    const anime=await docGLB('glbAnime');
    assert.equal(anime.cameras[0].name,'Caméra plateau');
    assert(anime.extensionsUsed.includes('KHR_lights_punctual'));
    assert(anime.extensions.KHR_lights_punctual.lights.some(l=>l.name==='Soleil plateau'));
    assert(anime.animations?.some(a=>a.channels.some(c=>c.target.path==='rotation')));
    assert(anime.materials.some(m=>m.name==='Rouge vif'));
    const png=await sortie('photoScene');assert.equal(png.toString('ascii',1,4),'PNG');
    assert.equal(png.readUInt32BE(16),512);assert.equal(png.readUInt32BE(20),384);
    const travelling=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../examples/Travelling.json')));
    await p.locator('summary').filter({hasText:'Construction JSON'}).click();
    await el('videScene').check();
    await el('lotScene').fill(JSON.stringify(travelling));
    await clic('validerLot');
    const lu=await sauv();
    assert.equal(lu.galbeScene,16);
    assert.deepEqual(lu.plateau.camera,travelling.etapes.at(-1).plateau.camera);
    const film=await docGLB('glbAnime'),camera=film.nodes.findIndex(n=>n.camera===0);
    assert(camera>=0&&!film.nodes[camera].matrix);
    assert.deepEqual(film.animations[0].channels.filter(c=>c.target.node===camera).map(c=>c.target.path).sort(),['rotation','translation']);
    assert.deepEqual(erreurs,[]);console.log(engine,'Travelling V16, plateau V11, annulation, matières, GLB animé et PNG OK');
  }finally{await navigateur.close()}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1});
