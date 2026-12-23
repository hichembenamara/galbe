// Vérifie le garnissage par fibres dans l’atelier et sa parité avec l’agent.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process'),{pathToFileURL}=require('node:url');
const {env}=process,engine=process.argv[2]||'chromium';

async function main(){
  const dossier=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-atelier-garnissage-'));
  const agent=path.resolve(env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs'));
  const fichier=path.join(dossier,'Fibres.galbescene');
  const etapes=[
    {action:'fabriquer',recette:'@ ico 15 2',nom:'Support'},
    {action:'champ',objet:1,nom:'Densite',source:{type:'point',centre:[0,0,0]},plage:[0,32]},
    {action:'garnir',type:'fibres',objet:1,nom:'Fibres',nombre:120,graine:2718,axe:[0,0,1],densite:'Densite',longueur:6,rayon:.12,segments:4,cotes:4}
  ];
  const requete={action:'construire',etapes};
  try{
    const navigateur=await require(env.PLAYWRIGHT||'playwright')[engine].launch({executablePath:env.BROWSER_PATH});
    try{
      const p=await navigateur.newPage({viewport:{width:1366,height:840}}),erreurs=[];
      p.on('dialog',d=>d.accept());p.on('pageerror',e=>erreurs.push(e.message));
      p.on('request',r=>{if(/^https?:/.test(r.url()))erreurs.push(r.url())});p.setDefaultTimeout(20000);
      const el=id=>p.locator('#'+id),clic=id=>el(id).click(),texte=id=>el(id).textContent();
      const sortie=async()=>{const [d]=await Promise.all([p.waitForEvent('download'),clic('sauverScene')]);return JSON.parse(fs.readFileSync(await d.path(),'utf8'))};
      await p.goto(pathToFileURL(env.GALBE_HTML||path.resolve(__dirname,'../dist/galbe.html')).href);
      await p.waitForFunction(()=>document.querySelector('#stats').textContent.length);
      await clic('scene');await clic('supprScene');const initial=await sortie();
      await p.locator('summary').filter({hasText:'Construction JSON'}).click();
      await el('lotScene').fill(JSON.stringify(requete));await clic('validerLot');
      const scene=await sortie(),support=scene.objets.find(o=>o.id===1),fibres=scene.objets.find(o=>o.nom==='Fibres');
      assert(support&&fibres);assert.equal(scene.objets.length,2);assert.equal(fibres.parent,1);
      const base=scene.bases[fibres.base];
      assert(base.pos.length>0&&base.faces.length>0);assert.equal(base.pos.length%3,0);assert.equal(base.faces.length%3,0);
      assert.equal(scene.bases[support.base].attributs.champs.find(c=>c.nom==='Densite').valeurs.length,
        scene.bases[support.base].pos.length/3);

      const r=spawnSync(process.execPath,[agent,'--vide','--sortie',fichier],{cwd:dossier,input:JSON.stringify(requete),encoding:'utf8',timeout:60000});
      assert.ifError(r.error);assert.equal(r.status,0,r.stderr||r.stdout);
      const cli=JSON.parse(fs.readFileSync(fichier,'utf8'));
      assert.deepEqual(scene,{...cli,vue:scene.vue},'la scène de l’atelier doit correspondre à la même commande agent');
      assert.equal(scene.objets.find(o=>o.nom==='Fibres').id,cli.objets.find(o=>o.nom==='Fibres').id);
      assert.equal(base.pos.length,cli.bases[fibres.base].pos.length);
      assert.deepEqual(base.pos,cli.bases[fibres.base].pos,'positions des fibres');
      assert.deepEqual(base.faces,cli.bases[fibres.base].faces,'nombre et topologie des fibres');

      const refuse={action:'construire',etapes:[{action:'garnir',type:'fibres',objet:1,nombre:10,graine:4,densite:'absente'}]};
      await el('lotScene').fill(JSON.stringify(refuse));await clic('validerLot');
      assert.match(await texte('avertScene'),/densit|attribut|champ/i);
      assert.deepEqual(await sortie(),scene,'un refus ne doit pas modifier la scène');
      await clic('undoScene');
      const retour=await sortie();
      assert.deepEqual(retour,{...initial,vue:retour.vue}); // L’atelier recadre la caméra hors historique.
      assert.deepEqual(erreurs,[]);
      console.log(engine,'Garnissage fibres : densité, géométrie, parité agent, refus sans mutation et undo OK');
    }finally{await navigateur.close()}
  }finally{fs.rmSync(dossier,{recursive:true,force:true})}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1});
