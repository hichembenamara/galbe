// Exerce les attributs nommés via la construction JSON et les fichiers de l’atelier.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {env}=process,engine=process.argv[2]||'chromium';

async function main(){
  const navigateur=await require(env.PLAYWRIGHT||'playwright')[engine].launch({executablePath:env.BROWSER_PATH});
  try{
    const p=await navigateur.newPage({viewport:{width:1366,height:840}}),erreurs=[];
    p.on('dialog',d=>d.accept());
    p.on('pageerror',e=>erreurs.push(e.message));
    p.on('request',r=>{if(/^https?:/.test(r.url()))erreurs.push(r.url())});
    p.setDefaultTimeout(14000);
    const el=id=>p.locator('#'+id),clic=id=>el(id).click(),texte=id=>el(id).textContent();
    const telecharger=async()=>{
      const [f]=await Promise.all([p.waitForEvent('download'),clic('sauverScene')]);
      return fs.readFileSync(await f.path());
    };
    const sauver=async()=>JSON.parse(await telecharger());

    await p.goto(pathToFileURL(env.GALBE_HTML||path.resolve(__dirname,'../dist/galbe.html')).href);
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.length);
    await clic('scene');await clic('supprScene');
    assert.deepEqual((await sauver()).objets,[]);
    const etapes=[
      {action:'ajouter',forme:'cube'},
      {action:'projeterUV',objet:1,mode:'boite'},
      {action:'attribuer',objet:1,mode:'faces',nom:'plateau',type:'selection',indices:[2,3],valeur:true},
      {action:'attribuer',objet:1,mode:'coins',nom:'pression',type:'nombre',indices:[6,7],valeurs:[1.5,2.5]},
      {action:'extruder',objet:1,selection:'plateau',distance:2}
    ];
    await p.locator('summary').filter({hasText:'Construction JSON'}).click();
    await el('lotScene').fill(JSON.stringify({action:'construire',etapes}));
    await el('videScene').check();
    await clic('validerLot');
    assert.match(await texte('bilanLot'),/Construction.*5 étapes.*20 triangles/,await texte('avertScene'));

    const fichier=await telecharger(),scene=JSON.parse(fichier);
    assert.equal(scene.galbeScene,7);assert.equal(scene.objets.length,1);
    const base=scene.objets[0].base,a=base.attributs;
    assert.equal(base.pos.length,36);assert.equal(base.faces.length,60);
    assert.equal(base.uv.length,120);assert.equal(base.coutures.length,60);
    for(const v of base.faces.slice(6,12))assert.equal(base.pos[3*v+2],17);
    assert(Number.isSafeInteger(a.prochain));
    for(const [mode,taille] of Object.entries({sommets:12,aretes:30,faces:20,coins:60})){
      const ids=a[mode];
      assert(Array.isArray(ids),mode);
      assert.equal(ids.length,taille,mode);assert.equal(new Set(ids).size,taille,mode);
      assert(ids.every(id=>Number.isSafeInteger(id)&&id<a.prochain),mode);
    }
    const plateau=Array(20).fill(0),pression=Array(60).fill(0);
    plateau[2]=plateau[3]=1;pression[6]=1.5;pression[7]=2.5;
    assert.equal(a.champs.length,2);
    assert.deepEqual(a.champs.find(c=>c.nom==='plateau'),{nom:'plateau',mode:'faces',type:'selection',valeurs:plateau});
    assert.deepEqual(a.champs.find(c=>c.nom==='pression'),{nom:'pression',mode:'coins',type:'nombre',valeurs:pression});

    await clic('undoScene');assert.deepEqual((await sauver()).objets,[]);
    await clic('redoScene');assert.deepEqual((await sauver()).objets,scene.objets);
    await clic('supprScene');
    await el('fichierScene').setInputFiles({name:'Attributs.galbescene',buffer:fichier,mimeType:'application/json'});
    await p.waitForFunction(()=>document.querySelector('#compteScene').textContent.includes('20 triangles'));
    assert.deepEqual(await sauver(),scene);

    await clic('ouvrirUV');await clic('supprimerUV');
    const sansUV=await sauver(),baseSansUV=sansUV.objets[0].base;
    assert.equal(sansUV.galbeScene,7);
    assert.equal(baseSansUV.uv,undefined);assert.equal(baseSansUV.coutures,undefined);
    assert.deepEqual(baseSansUV.attributs,a);
    await clic('undoScene');assert.deepEqual((await sauver()).objets,scene.objets);

    await clic('objetScene');await clic('ajoutScene');
    const avantJointure=await sauver();assert.equal(avantJointure.objets.length,2);
    await clic('joindreScene');assert.match(await texte('avertScene'),/attribut/i);
    assert.deepEqual(await sauver(),avantJointure);
    await clic('undoScene');assert.deepEqual((await sauver()).objets,scene.objets);
    assert.deepEqual(erreurs,[]);console.log(engine,'Attributs V7, extrusion, fichier, historique, retrait UV et refus de jointure OK');
  }finally{await navigateur.close()}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1});
