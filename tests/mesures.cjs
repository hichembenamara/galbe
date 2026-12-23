const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-mesures-'));
const agent=process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs');
function cli(args,req,ok=true){
  const r=spawnSync(process.execPath,[agent,...args],{cwd:tmp,input:req===undefined?'':JSON.stringify(req),encoding:'utf8'});
  assert.equal(r.status,ok?0:1,r.stdout+'\n'+r.stderr);
  const q=JSON.parse(r.stdout);assert.equal(q.ok,ok);return q;
}
const lire=n=>JSON.parse(fs.readFileSync(path.join(tmp,n),'utf8'));
try{
  cli(['--creer','cube','--sortie','cube.galbescene']);
  let r=cli(['cube.galbescene'],{action:'mesurer'}).objets[0];
  assert.equal(r.triangles,12);assert.equal(r.sommets,8);assert.equal(r.aretes,18);assert.equal(r.euler,2);
  assert.deepEqual(r.bornes,{min:[-15,-15,-15],max:[15,15,15]});assert(Math.abs(r.aireMm2-5400)<1e-8);
  assert(Math.abs(r.volumeSigneMm3-27000)<1e-8);
  cli(['--creer','plan','--sortie','plan.galbescene']);
  r=cli(['plan.galbescene'],{action:'mesurer',ferme:false}).objets[0];assert.equal(r.triangles,2);
  assert.equal(r.volumeSigneMm3,null);assert.equal(r.bords,4);
  cli(['--vide','--sortie','anime.galbescene'],{action:'construire',etapes:[
    {action:'ajouter',forme:'cube',nom:'Parent'},{action:'ajouter',forme:'cube',nom:'Enfant'},
    {action:'regler',objet:1,s:[2,1,1],p:[10,0,0],cles:[{t:0,p:[10,0,0],r:[0,0,0],s:[2,1,1]},{t:2,p:[20,0,0],r:[0,0,0],s:[2,1,1]}]},
    {action:'regler',objet:2,parent:1}]});
  const m=cli(['anime.galbescene'],{action:'mesurer',objet:2,temps:1,entre:[1,2],maxTriangles:24});
  assert.equal(m.triangles,12);assert.equal(m.distanceMm,0); // héritage du parent animé
  assert.deepEqual(m.objets[0].origine,[15,0,0]);
  const budget=cli(['anime.galbescene'],{action:'mesurer',maxTriangles:23},false);assert.match(budget.erreur,/triangles/);
  for(const req of [{temps:-1},{temps:11},{temps:NaN},{ferme:1},{maxTriangles:1.5},{objet:999},{entre:[1]},{surprise:true}])
    assert.equal(cli(['cube.galbescene'],{action:'mesurer',...req},false).ok,false);
  assert.equal(cli(['plan.galbescene'],{action:'mesurer',ferme:true},false).ok,false);
  console.log('Mesure CLI cube/plan, animation parentale, échelle, origine, distance, budget, temps, volume et rejets OK.');
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
