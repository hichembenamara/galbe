const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-niveaux-'));
const agent=process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs');
function cli(args,req,ok=true){
  const r=spawnSync(process.execPath,[agent,...args],{cwd:tmp,input:JSON.stringify(req),encoding:'utf8'});
  assert.equal(r.status,ok?0:1,r.stderr||r.stdout);
  const rep=JSON.parse(r.stdout);assert.equal(rep.ok,ok);return rep;
}
const lire=n=>JSON.parse(fs.readFileSync(path.join(tmp,n),'utf8'));
try{
  const source={action:'construire',etapes:[{action:'fabriquer',recette:'@ ico 18 5'}]};
  cli(['--vide','--sortie','source.galbescene'],source);
  const maillage=()=>lire('source.galbescene').objets[0].base;
  assert.equal(maillage().faces.length/3,5120);

  const etapes=cli(['source.galbescene','--sortie','niveaux.galbescene'],{
    action:'construire',etapes:[{action:'niveaux',objet:1,cibles:[1200,500,200],angle:60,ecartMaxMm:100}]
  });
  for(const n of etapes.etapes[0].niveaux){
    assert(n.atteint&&n.triangles===n.cible&&n.ecart.maxMm<1&&n.ecart.rmsMm<=n.ecart.maxMm);
  }
  const scene=lire('niveaux.galbescene');
  assert.deepEqual(scene.objets.map(o=>o.id),[1,2,3,4]);
  assert.equal(scene.objets[0].visible,true);
  for(let i=1;i<4;i++)assert.equal(scene.objets[i].visible,false);
  assert.deepEqual(scene.objets.slice(1).map(o=>o.base.faces.length/3),[1200,500,200]);
  cli(['source.galbescene','--sortie','direct.galbescene'],{
    action:'construire',etapes:[{action:'reduire',objet:1,cible:200,angle:60}]
  });
  const sceneDirecte=lire('direct.galbescene');
  assert.equal(sceneDirecte.objets[0].visible,false);
  assert.equal(sceneDirecte.objets[1].visible,true);
  const dernier=scene.objets[3].base,direct=sceneDirecte.objets[1].base;
  assert.deepEqual(dernier.pos,direct.pos);assert.deepEqual(dernier.faces,direct.faces);
  const volSource=cli(['source.galbescene'],{action:'mesurer',objet:1}).objets[0].volumeSigneMm3;
  for(const o of scene.objets.slice(1)){
    const inspection=structuredClone(scene);
    inspection.objets.forEach(x=>x.visible=x.id===o.id);
    fs.writeFileSync(path.join(tmp,'inspection.galbescene'),JSON.stringify(inspection));
    const volume=cli(['inspection.galbescene'],{action:'mesurer',objet:o.id}).objets[0].volumeSigneMm3;
    assert(Math.abs(volume-volSource)/Math.abs(volSource)<=.04);
  }

  const niveau=req=>cli(['source.galbescene','--sortie','refuse.galbescene'],{
    action:'construire',etapes:[{action:'niveaux',objet:1,angle:60,ecartMaxMm:100,...req}]
  },false);
  assert(niveau({cibles:[1200,500,200],ecartMaxMm:0.000001}).erreur);
  for(const cibles of [[],[1200,1200],[200,500],[5121],[1.5]])assert(niveau({cibles}).erreur);

  cli(['--vide','--sortie','ouvert.galbescene'],{action:'construire',etapes:[{action:'fabriquer',recette:'@ grille 4 4 4 4'}]});
  const r=cli(['ouvert.galbescene','--sortie','refuse.galbescene'],{
    action:'construire',etapes:[{action:'niveaux',objet:1,cibles:[8],angle:60,ecartMaxMm:100}]
  },false);
  assert.match(r.erreur,/fermé/);
  console.log('Niveaux multi-résolution Galbe : cibles, visibilité, égalité directe, volume et rejets OK.');
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
