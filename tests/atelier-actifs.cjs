// Vérifie le manifeste V13 et les choix locaux dans l’atelier.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const {env}=process,engine=process.argv[2]||'chromium';

async function main(){
  const dossier=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-atelier-actifs-'));
  const fichier=n=>path.join(dossier,n),agent=path.resolve(env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs'));
  const session=(lignes,initial)=>{
    const args=[agent,'--session',...(initial?[fichier(initial)]:[]),'--dossier',dossier];
    const input=lignes.map(({requete,revision},id)=>JSON.stringify({id,revision,requete})).join('\n')+'\n';
    const r=require('node:child_process').spawnSync(process.execPath,args,{cwd:dossier,input,encoding:'utf8',timeout:60000});
    assert.ifError(r.error);assert.equal(r.status,0,r.stderr||r.stdout);
    for(const l of r.stdout.trim().split('\n')){const a=JSON.parse(l);assert.equal(a.ok,true,a.erreur)}
  };
  const mutation=(requete,revision)=>({requete,revision}),exporter=(nom,revision)=>({requete:{action:'exporter',nom},revision});
  const construire={action:'construire',etapes:[{action:'ajouter',forme:'cube',nom:'Corps lié'}]};
  try{
    session([mutation(construire,0),exporter('Source.galbescene',1)]);
    const empreinte=createHash('sha256').update(fs.readFileSync(fichier('Source.galbescene'))).digest('hex');
    session([mutation({action:'lierActif',source:'Source.galbescene',empreinte},0),exporter('Lie.galbescene',1)]);
    const lie=JSON.parse(fs.readFileSync(fichier('Lie.galbescene')));
    assert.equal(lie.galbeScene,13);assert.equal(lie.actifs.length,1);
    const manifeste=lie.actifs[0],objet=lie.objets.find(o=>o.id===manifeste.id);
    assert(objet);assert.deepEqual(manifeste.liens[0].propres,[]);
    const navigateur=await require(env.PLAYWRIGHT||'playwright')[engine].launch({executablePath:env.BROWSER_PATH});
    try{
      const p=await navigateur.newPage({viewport:{width:1366,height:840}}),erreurs=[];
      p.on('dialog',d=>d.accept());p.on('pageerror',e=>erreurs.push(e.message));
      p.on('request',r=>{if(/^https?:/.test(r.url()))erreurs.push(r.url())});p.setDefaultTimeout(20000);
      const el=id=>p.locator('#'+id),clic=id=>el(id).click();
      const sortie=async id=>{const [d]=await Promise.all([p.waitForEvent('download'),clic(id)]);return fs.readFileSync(await d.path())};
      await p.goto(pathToFileURL(env.GALBE_HTML||path.resolve(__dirname,'../dist/galbe.html')).href);
      await p.waitForFunction(()=>document.querySelector('#stats').textContent.length);
      await clic('scene');
      await el('fichierScene').setInputFiles({name:'Lie.galbescene',buffer:fs.readFileSync(fichier('Lie.galbescene')),mimeType:'application/json'});
      await p.waitForFunction(()=>document.querySelector('#nomScene').value==='Corps lié');
      const position=el('trp0');await position.fill('37');await position.press('Tab');
      await p.waitForFunction(()=>document.querySelector('#trp0').value==='37');
      const lire=async()=>JSON.parse((await sortie('sauverScene')).toString());
      const modifie=await lire();assert.equal(modifie.galbeScene,13);assert.deepEqual(modifie.actifs,[manifeste]);
      assert.equal(modifie.objets.find(o=>o.id===objet.id).p[0],37);
      await clic('undoScene');assert.equal((await lire()).objets.find(o=>o.id===objet.id).p[0],objet.p[0]);
      await clic('redoScene');const retablie=await lire();
      assert.equal(retablie.galbeScene,13);assert.deepEqual(retablie.actifs,[manifeste]);
      assert.equal(retablie.objets.find(o=>o.id===objet.id).p[0],37);
      await clic('undoScene');assert.equal(Number(await position.inputValue()),objet.p[0]);
      await el('fichierScene').setInputFiles({name:'Reprise.galbescene',buffer:Buffer.from(JSON.stringify(retablie)),mimeType:'application/json'});
      await p.waitForFunction(()=>document.querySelector('#nomScene').value==='Corps lié');
      await p.waitForFunction(()=>document.querySelector('#trp0').value==='37');
      const reprise=await lire();assert.equal(reprise.galbeScene,13);assert.deepEqual(reprise.actifs,[manifeste]);
      assert.equal(reprise.objets.find(o=>o.id===objet.id).p[0],37);
      await clic('supprScene');
      assert.match(await el('avertScene').textContent(),/objet lié/);
      assert.deepEqual(await lire(),reprise,'Le refus de suppression a modifié le projet lié.');
      assert.deepEqual(erreurs,[]);console.log(engine,'Atelier V13 : pose, annuler/rétablir, export/reprise et suppression protégée OK');
    }finally{await navigateur.close()}
  }finally{fs.rmSync(dossier,{recursive:true,force:true})}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1});
