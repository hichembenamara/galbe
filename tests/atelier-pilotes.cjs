// Vérifie dans l’atelier les pilotes d’une scène V14 chargée depuis le bundle.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process'),{pathToFileURL}=require('node:url');
const {env}=process,engine=process.argv[2]||'chromium';

async function main(){
  const dossier=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-atelier-pilotes-'));
  const agent=path.resolve(env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs'));
  const scene=path.join(dossier,'Pilotes.galbescene');
  try{
    const etapes=[
      {action:'ajouter',forme:'cube',nom:'Commande'},
      {action:'ajouter',forme:'cube',nom:'Cible'},
      {action:'mixer',objet:1,actions:[{nom:'Course',duree:2,pistes:[
        {canal:'p.x',cles:[{t:0,v:-2,mode:'lineaire'},{t:2,v:3,mode:'lineaire'}]}
      ]}],bandes:[{action:'Course',debut:0,duree:2}],pilotes:[]},
      {action:'asservir',objet:2,pilotes:[{source:1,entree:'p.x',canal:'p.y',facteur:2,decalage:1}]}
    ];
    const input=JSON.stringify({id:0,revision:0,requete:{action:'construire',etapes}})+'\n'+
      JSON.stringify({id:1,revision:1,requete:{action:'exporter',nom:'Pilotes.galbescene'}})+'\n';
    const r=spawnSync(process.execPath,[agent,'--session','--dossier',dossier],{cwd:dossier,input,encoding:'utf8',timeout:60000});
    assert.ifError(r.error);assert.equal(r.status,0,r.stderr||r.stdout);
    const reponses=r.stdout.trim().split('\n').map(l=>JSON.parse(l));
    assert.equal(reponses.length,2);assert(reponses.every(x=>x.ok),r.stdout);
    const source=JSON.parse(fs.readFileSync(scene));
    assert.equal(source.galbeScene,14);assert.deepEqual(source.objets[1].pilotes,[etapes[3].pilotes[0]]);

    const navigateur=await require(env.PLAYWRIGHT||'playwright')[engine].launch({executablePath:env.BROWSER_PATH});
    try{
      const p=await navigateur.newPage({viewport:{width:1366,height:840}}),erreurs=[];
      p.on('dialog',d=>d.accept());p.on('pageerror',e=>erreurs.push(e.message));
      p.on('request',q=>{if(/^https?:/.test(q.url()))erreurs.push(q.url())});p.setDefaultTimeout(20000);
      const el=id=>p.locator('#'+id),clic=id=>el(id).click();
      const sortie=async id=>{const [d]=await Promise.all([p.waitForEvent('download'),clic(id)]);return fs.readFileSync(await d.path())};
      await p.goto(pathToFileURL(env.GALBE_HTML||path.resolve(__dirname,'../dist/galbe.html')).href);
      await p.waitForFunction(()=>document.querySelector('#stats').textContent.length);
      await clic('scene');
      await el('fichierScene').setInputFiles({name:'Pilotes.galbescene',buffer:fs.readFileSync(scene),mimeType:'application/json'});
      await p.waitForFunction(()=>document.querySelector('#nomScene').value==='Cible');
      const temps=async t=>{await el('axeTemps').evaluate((n,v)=>{n.value=String(v);n.dispatchEvent(new Event('input',{bubbles:true}))},t)};
      await temps(0);assert.equal(Number(await el('trp1').inputValue()),-3);assert.equal(await el('trp1').isDisabled(),true);
      await temps(2);assert.equal(Number(await el('trp1').inputValue()),7);assert.equal(await el('trp1').isDisabled(),true);
      const libre=el('trp0');assert.equal(await libre.isDisabled(),false);await libre.fill('16');await libre.press('Tab');
      await p.waitForFunction(()=>document.querySelector('#trp0').value==='16');
      const modifie=JSON.parse((await sortie('sauverScene')).toString());
      assert.equal(modifie.galbeScene,14);assert.deepEqual(modifie.objets[1].pilotes,[etapes[3].pilotes[0]]);
      assert.equal(modifie.objets[1].p[0],16);
      const glb=await sortie('glbAnime');
      assert.equal(glb.toString('ascii',0,4),'glTF');
      const fin=20+glb.readUInt32LE(12),g=JSON.parse(glb.subarray(20,fin));
      const cible=g.nodes.findIndex(n=>n.name==='Cible');assert(cible>=0);
      const piste=g.animations[0].channels.find(c=>c.target.node===cible&&c.target.path==='translation');assert(piste);
      const sampler=g.animations[0].samplers[piste.sampler],ta=g.accessors[sampler.input],pa=g.accessors[sampler.output];
      const tv=g.bufferViews[ta.bufferView],pv=g.bufferViews[pa.bufferView],base=fin+8;
      const times=Array.from({length:ta.count},(_,i)=>glb.readFloatLE(base+(tv.byteOffset||0)+(ta.byteOffset||0)+4*i));
      const positions=Array.from({length:pa.count},(_,i)=>Array.from({length:3},(_,j)=>glb.readFloatLE(base+(pv.byteOffset||0)+(pa.byteOffset||0)+12*i+4*j)));
      const proche=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,`${a} au lieu de ${b}`);
      for(const [t,y] of [[0,-3],[2,7]]){
        const i=times.findIndex(x=>Math.abs(x-t)<1e-5);assert(i>=0,'temps GLB '+t);
        proche(positions[i][0],.016);proche(positions[i][2],-y/1000);
      }
      assert.deepEqual(erreurs,[]);
      console.log(engine,'Atelier V14 : chargement bundle, pilote à 0/2 s, axe libre, relation enregistrée et GLB animé OK');
    }finally{await navigateur.close()}
  }finally{fs.rmSync(dossier,{recursive:true,force:true})}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1});
