const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-serie-test-'));
const rendu=path.resolve(__dirname,'../dist/galbe-rendu.cjs');
const sceneSource=path.resolve(__dirname,'../examples/Depliage.galbescene');

async function tester(){
  fs.copyFileSync(rendu,path.join(tmp,'galbe-rendu.cjs'));
  const moduleSerie=path.resolve(__dirname,'../dist/galbe-serie.cjs');
  assert.deepEqual(fs.readFileSync(moduleSerie),fs.readFileSync(path.resolve(__dirname,'../studio/serie.cjs')));
  fs.copyFileSync(moduleSerie,path.join(tmp,'galbe-serie.cjs'));
  const serie=require(path.join(tmp,'galbe-serie.cjs')),direct=require(rendu);
  const scene=JSON.parse(fs.readFileSync(sceneSource));
  const b=scene.objets[0].base;
  b.pos=new Float64Array(b.pos);b.faces=new Uint32Array(b.faces);
  b.uv=new Float32Array(b.uv);b.coutures=new Uint8Array(b.coutures);
  const options={action:'serie',nom:'Plan',debut:0,images:3,fps:4,largeur:64,echantillons:1,vue:'iso'};
  const lancer=(modifs={},s=scene)=>serie(s,{...options,...modifs},tmp);
  const sortie=(...p)=>path.join(tmp,...p);
  const rapport=(terminees,nouvelles)=>({action:'serie',nom:'Plan',images:3,terminees,nouvelles,complet:terminees===3});
  const avant=fs.readdirSync(tmp);
  for(const erreur of [{nom:'../x'},{nom:'/x'},{nom:'NUL'},{nom:'Plan\n'},{sortie:'/x'},
    {debut:NaN},{debut:10},{fps:31},{fps:0},{fps:2.4},{images:0},{images:302},{limite:-1},{limite:1.5},
    {dureeMaxMs:-1},{dureeMaxMs:86400001},{dureeMaxMs:null},{dureeMaxMs:1.1},
    {largeur:31},{echantillons:2},{vue:'camera'},{vue:'inconnue'},{largeur:1600,echantillons:96},
    {images:301,fps:30,largeur:800,limite:0}])await assert.rejects(lancer(erreur));
  const transparent=structuredClone(scene);
  transparent.objets[0].opacite=.5;
  await assert.rejects(lancer({images:301,fps:30,largeur:400},transparent),/Budget/);
  assert.deepEqual(fs.readdirSync(tmp),avant);
  assert.equal((await lancer({nom:'Long',images:301,fps:30,limite:0})).images,301);
  assert.deepEqual(await lancer({dureeMaxMs:0}),rapport(0,0));
  assert.deepEqual(await lancer({limite:1,dureeMaxMs:86400000}),rapport(1,1));
  assert.deepEqual(await lancer({limite:0}),rapport(1,0));
  const premier=sortie('Plan','image-0001.png'),info=fs.statSync(premier);
  const manuel=sortie('direct.png');
  await direct([sceneSource,'--sortie',manuel,'--temps','0','--largeur','64','--echantillons','1','--vue','iso']);
  assert.deepEqual(fs.readFileSync(premier),fs.readFileSync(manuel));
  assert.deepEqual(await lancer({limite:1}),rapport(2,1));
  assert.deepEqual(await lancer(),rapport(3,1));
  assert.deepEqual(await lancer(),rapport(3,0));
  assert.equal(fs.statSync(premier).ino,info.ino);
  assert.equal(fs.statSync(premier).mtimeMs,info.mtimeMs);
  fs.unlinkSync(manuel);
  await direct([sceneSource,'--sortie',manuel,'--temps','0.5','--largeur','64','--echantillons','1','--vue','iso']);
  assert.deepEqual(fs.readFileSync(sortie('Plan','image-0003.png')),fs.readFileSync(manuel));
  assert.notDeepEqual(fs.readFileSync(premier),fs.readFileSync(manuel));
  await assert.rejects(lancer({fps:5}),/manifeste/);
  const autre=structuredClone(scene);
  autre.objets[0].base.pos[0]+=.001;
  await assert.rejects(lancer({},autre),/manifeste/);
  fs.appendFileSync(premier,'x');
  await assert.rejects(lancer(),/altérée/);
  fs.unlinkSync(premier);
  await assert.rejects(lancer(),/absente/);
  fs.mkdirSync(sortie('Etranger'));
  await assert.rejects(lancer({nom:'Etranger'}),/étranger/);
  assert.deepEqual(fs.readdirSync(sortie('Etranger')),[]);
  await lancer({nom:'Collision',limite:0});
  const cible=sortie('Collision','image-0003.png');
  fs.writeFileSync(cible,'tiers');
  await assert.rejects(lancer({nom:'Collision'}),/étrangère/);
  assert.equal(fs.readFileSync(cible,'utf8'),'tiers');
  assert(!fs.existsSync(sortie('Collision','image-0001.png')));
  fs.unlinkSync(cible);
  fs.writeFileSync(sortie('Collision','tiers.txt'),'autre fichier');
  await assert.rejects(lancer({nom:'Collision'}),/étranger/);
  if(process.platform!=='win32'){
    fs.symlinkSync(sortie('Etranger'),sortie('Lien'),'dir');
    await assert.rejects(lancer({nom:'Lien'}),/étranger/);
    await lancer({nom:'LienImage',limite:0});
    fs.symlinkSync(manuel,sortie('LienImage','image-0001.png'));
    await assert.rejects(lancer({nom:'LienImage'}));
    const m=sortie('LienImage','manifeste.json');
    fs.unlinkSync(m);fs.symlinkSync(manuel,m);
    await assert.rejects(lancer({nom:'LienImage'}));
  }
  // Interrompre entre le reçu provisoire, la publication du PNG et le reçu définitif.
  for(const [nom,fin,nouvelles] of [['AvantPNG','image-0001.png',1],['ApresPNG','.0001.sha256',0]]){
    const lier=fs.linkSync;
    try{
      fs.linkSync=(a,b)=>{if(b===sortie(nom,fin))throw Error('Interruption du test');return lier(a,b)};
      await assert.rejects(lancer({nom,images:1}),/Interruption/);
    }finally{fs.linkSync=lier}
    const resultat=await lancer({nom,images:1});
    assert(resultat.complet);assert.equal(resultat.nouvelles,nouvelles);
    assert.deepEqual(fs.readdirSync(sortie(nom)).sort(),['.0001.sha256','image-0001.png','manifeste.json']);
  }
  const simultanes=await Promise.allSettled([lancer({nom:'Concurrent'}),lancer({nom:'Concurrent'})]);
  assert(simultanes.some(r=>r.status==='fulfilled'&&r.value.complet));
  assert((await lancer({nom:'Concurrent',limite:0})).complet);
  fs.appendFileSync(path.join(tmp,'galbe-rendu.cjs'),'\n// moteur de test différent\n');
  delete require.cache[require.resolve(path.join(tmp,'galbe-serie.cjs'))];
  await assert.rejects(require(path.join(tmp,'galbe-serie.cjs'))(scene,{...options,nom:'Concurrent'},tmp),/manifeste/);
}
tester().then(()=>console.log('Série PNG Galbe : reprise, intégrité, collisions et rendu direct vérifiés.'))
  .catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(tmp,{recursive:true,force:true}));
