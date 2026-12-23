// Exerce les primitives partagées et leur régénération dans l’atelier Galbe.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {env}=process,engine=process.argv[2]||'chromium';

async function main(){
  const navigateur=await require(env.PLAYWRIGHT||'playwright')[engine].launch({executablePath:env.BROWSER_PATH});
  try{
    const p=await navigateur.newPage({viewport:{width:1366,height:840}}),erreurs=[];
    p.on('dialog',d=>d.accept());p.on('pageerror',e=>erreurs.push(e.message));
    p.on('request',r=>{if(/^https?:/.test(r.url()))erreurs.push(r.url())});
    p.setDefaultTimeout(14000);
    const el=id=>p.locator('#'+id),clic=id=>el(id).click(),texte=id=>el(id).textContent();
    const sortie=async id=>{
      const [d]=await Promise.all([p.waitForEvent('download'),clic(id)]);
      return fs.readFileSync(await d.path());
    };
    const sauver=async()=>JSON.parse(await sortie('sauverScene'));
    const documentGLB=async()=>{
      const b=await sortie('glbAnime');
      return JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
    };
    await p.goto(pathToFileURL(env.GALBE_HTML||path.resolve(__dirname,'../dist/galbe.html')).href);
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.length);
    await clic('scene');await clic('supprScene');
    const vide=await sauver();assert.deepEqual(vide.objets,[]);
    await p.locator('summary').filter({hasText:'Construction JSON'}).click();
    const graphe={action:'construire',etapes:[{action:'graphe',parametres:{n:{type:'entier',min:2,max:6,defaut:3}},
      noeuds:[{id:'p',type:'primitive',forme:'cube'},{id:'r',type:'lineaire',entree:'p',nombre:'$n',pas:[36,0,0]}],sortie:'r'}]};
    await el('lotScene').fill(JSON.stringify(graphe));await el('videScene').check();
    await clic('essaiLot');assert.deepEqual((await sauver()).objets,[]);
    assert.match(await texte('bilanLot'),/^Simulation/);
    await clic('validerLot');
    const initiale=await sauver();
    assert.equal(initiale.galbeScene,8);assert.equal(initiale.objets.length,3);
    assert.equal(initiale.actif,1);assert.equal(initiale.bases.length,1);
    assert.deepEqual(initiale.objets.map(o=>o.base),[0,0,0]);
    assert(initiale.objets.slice(1).every(o=>o.generateur===undefined));
    assert.deepEqual(initiale.objets.map(o=>o.p),[[0,0,0],[36,0,0],[72,0,0]]);
    assert.equal(initiale.objets[0].generateur.ids.length,3);
    assert.deepEqual(initiale.objets[0].generateur.ids,initiale.objets.map(o=>o.id));
    const glb3=await documentGLB();
    assert.equal(glb3.nodes.length,3);assert.equal(glb3.meshes.length,1);
    assert.deepEqual(glb3.nodes.map(o=>o.mesh),[0,0,0]);

    await el('videScene').uncheck();
    await el('lotScene').fill(JSON.stringify({action:'construire',etapes:[{action:'regenerer',objet:1,valeurs:{n:5}}]}));
    await clic('validerLot');
    const regeneree=await sauver();
    assert.equal(regeneree.galbeScene,8);assert.equal(regeneree.actif,1);
    assert.equal(regeneree.bases.length,1);assert.equal(regeneree.objets.length,5);
    assert.deepEqual(regeneree.objets.map(o=>o.base),[0,0,0,0,0]);
    assert.deepEqual(regeneree.objets.map(o=>o.p),[[0,0,0],[36,0,0],[72,0,0],[108,0,0],[144,0,0]]);
    assert.deepEqual(regeneree.objets[0].generateur.ids,regeneree.objets.map(o=>o.id));
    assert.equal(JSON.parse(regeneree.objets[0].generateur.source).valeurs.n,5);
    const glb5=await documentGLB();
    assert.equal(glb5.nodes.length,5);assert.equal(glb5.meshes.length,1);
    assert(glb5.nodes.every(o=>o.mesh===0));

    await el('fichierScene').setInputFiles({name:'Graphe.galbescene',buffer:Buffer.from(JSON.stringify(regeneree)),mimeType:'application/json'});
    await p.waitForFunction(()=>document.querySelector('#compteScene').textContent.includes('60 triangles'));
    assert.deepEqual(await sauver(),regeneree);
    assert.deepEqual(erreurs,[]);console.log(engine,'Graphe, primitives partagées, simulation, régénération, relecture et GLB OK');
  }finally{await navigateur.close()}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1});
