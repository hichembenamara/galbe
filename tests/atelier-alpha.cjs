// Vérifie l’import V12, l’opacité, l’angle du soleil et les exports alpha.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {env}=process,engine=process.argv[2]||'chromium';

async function main(){
  const entete=Buffer.from('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 4 +X 8\n'),pixelsHDR=Buffer.alloc(8*4*4);
  for(let i=0;i<pixelsHDR.length;i+=4)pixelsHDR.set([128,128,128,129],i);
  const hdr=Buffer.concat([entete,pixelsHDR]).toString('base64');
  const navigateur=await require(env.PLAYWRIGHT||'playwright')[engine].launch({executablePath:env.BROWSER_PATH});
  try{
    const p=await navigateur.newPage({viewport:{width:1366,height:840}}),erreurs=[];
    p.on('dialog',d=>d.accept());p.on('pageerror',e=>erreurs.push(e.message));
    p.on('request',r=>{if(/^https?:/.test(r.url()))erreurs.push(r.url())});p.setDefaultTimeout(20000);
    const el=id=>p.locator('#'+id),clic=id=>el(id).click(),texte=id=>el(id).textContent();
    const sortie=async id=>{const [d]=await Promise.all([p.waitForEvent('download'),clic(id)]);return fs.readFileSync(await d.path())};
    const scene={galbeScene:12,actif:1,prochainObjet:2,plateau:{
      camera:{nom:'Caméra alpha',position:[0,-900,650],cible:[0,0,0],focale:50,capteur:36,roulis:0},
      lumieres:[{nom:'Soleil alpha',type:'soleil',position:[-500,-700,900],cible:[0,0,0],
        rgb:[255,244,220],intensite:1000,angle:18}],
      environnement:{rgb:[255,255,255],intensite:.25,sol:true,hdr,rotation:90}},objets:[{
      id:1,nom:'Cube alpha',groupe:'Collection',parent:0,visible:true,p:[0,0,0],r:[0,0,0],s:[1,1,1],
      rgb:[220,180,150],metal:0,rough:.4,opacite:.8,cles:[{t:0,p:[0,0,0],r:[0,0,0],s:[1,1,1]},
        {t:1,p:[0,0,0],r:[0,0,20],s:[1,1,1]}],pile:[],
      base:{pos:[-100,-100,-100,100,-100,-100,100,100,-100,-100,100,-100,-100,-100,100,
        100,-100,100,100,100,100,-100,100,100],faces:[0,2,1,0,3,2,4,5,6,4,6,7,0,1,5,0,5,4,
        1,2,6,1,6,5,2,3,7,2,7,6,3,0,4,3,4,7]},
      matieres:[{nom:'Face translucide',rgb:[240,22,18],metal:0,rough:.35,opacite:.55}],
      affectation:[1,0,0,0,0,0,0,0,0,0,0,0]
    }]};
    scene.bases=[scene.objets[0].base];scene.objets[0].base=0;
    const docGLB=async id=>{const b=await sortie(id);assert.equal(b.toString('ascii',0,4),'glTF');
      return JSON.parse(b.subarray(20,20+b.readUInt32LE(12)))};
    await p.goto(pathToFileURL(env.GALBE_HTML||path.resolve(__dirname,'../dist/galbe.html')).href);
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.length);
    await clic('scene');await el('fichierScene').setInputFiles({name:'Cube-alpha.galbescene',
      buffer:Buffer.from(JSON.stringify(scene)),mimeType:'application/json'});
    await p.waitForFunction(()=>document.querySelector('#nomScene').value==='Cube alpha');
    assert.match(await texte('compteScene'),/^1 visible/);
    const sauv=async()=>JSON.parse(await sortie('sauverScene'));
    const initial=await sauv();assert.equal(initial.galbeScene,12);
    assert.equal(initial.plateau.lumieres[0].angle,18);
    assert.deepEqual(initial.plateau.environnement,{rgb:[255,255,255],intensite:.25,sol:true,hdr,rotation:90});
    assert.equal(initial.objets[0].opacite,.8);
    assert.equal(initial.objets[0].matieres[0].opacite,.55);
    await el('opaciteScene').evaluate(n=>{n.value='.35';n.dispatchEvent(new Event('input',{bubbles:true}));n.dispatchEvent(new Event('change',{bubbles:true}))});
    const modifiee=await sauv();assert.equal(modifiee.objets[0].opacite,.35);
    assert.equal(modifiee.objets[0].matieres[0].opacite,.55);
    await clic('undoScene');assert.equal((await sauv()).objets[0].opacite,.8);
    await clic('redoScene');const retablie=await sauv();assert.equal(retablie.objets[0].opacite,.35);
    assert.equal(retablie.plateau.lumieres[0].angle,18);
    assert.deepEqual(retablie.plateau.environnement,{rgb:[255,255,255],intensite:.25,sol:true,hdr,rotation:90});
    assert.equal(retablie.objets[0].matieres[0].opacite,.55);
    const glb=await docGLB('glbScene');
    assert(glb.materials.some(m=>m.alphaMode==='BLEND'&&m.pbrMetallicRoughness.baseColorFactor[3]===.35));
    assert(glb.materials.some(m=>m.alphaMode==='BLEND'&&m.pbrMetallicRoughness.baseColorFactor[3]===.55));
    const anime=await docGLB('glbAnime');assert(anime.animations?.length);
    assert(anime.materials.some(m=>m.alphaMode==='BLEND'));
    const png=await sortie('photoScene');assert.equal(png.toString('ascii',1,4),'PNG');
    assert.equal(png.readUInt32BE(16),512);assert.equal(png.readUInt32BE(20),384);
    const avantRefus=await sauv(),sceneInvalide=structuredClone(scene);
    sceneInvalide.plateau.environnement.hdr=Buffer.from(hdr,'base64').subarray(0,-1).toString('base64');
    await el('fichierScene').setInputFiles({name:'HDR-tronque.galbescene',
      buffer:Buffer.from(JSON.stringify(sceneInvalide)),mimeType:'application/json'});
    await p.waitForFunction(()=>document.querySelector('#avertScene').textContent.length>0);
    assert.deepEqual(await sauv(),avantRefus,'Le HDR tronqué a remplacé la scène valide.');
    assert.deepEqual(erreurs,[]);console.log(engine,'Alpha V12, angle, undo/redo, GLB BLEND et PNG OK');
  }finally{await navigateur.close()}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1});
