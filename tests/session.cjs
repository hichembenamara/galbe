const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const outil=process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs');
const initial=path.resolve(__dirname,'../examples/Aster.galbescene');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-session-'));
const req={action:'deplacer',objet:1,mode:'aretes',indices:[0],attendu:1,delta:[0,0,.2]};
function session(lines,args=[]){
  const r=spawnSync(process.execPath,[outil,'--session',initial,'--dossier',tmp,...args],{cwd:tmp,input:lines.map(x=>typeof x==='string'?x:JSON.stringify(x)).join('\n')+'\n',encoding:'utf8'});
  assert.equal(r.status,0,r.stderr||r.stdout);
  return r.stdout.trim().split(/\r?\n/).map(x=>JSON.parse(x));
}
try{
  let [bad,etat]=session(['{',{id:'e',requete:{action:'etat'}}]);
  assert.equal(bad.ok,false);assert.equal(etat.id,'e');assert.equal(etat.ok,true);
  let rep=session([
    {id:'stale',revision:2,requete:req},
    {id:'missing',requete:req},
    {id:'sim',revision:0,requete:{...req,action:'simuler'},controles:[{action:'mesurer',objet:1,ferme:true,maxTriangles:128}]},
    {id:'bad-control',revision:0,requete:req,controles:[{action:'mesurer',ferme:true,maxTriangles:12}]},
    {id:'failed',revision:0,requete:{action:'deplacer',objet:1,mode:'aretes',indices:[999999],delta:[0,0,.2]}},
    {id:'undo-after-failure',revision:0,requete:{action:'annuler'}},
    {id:'apply',revision:0,requete:req,controles:[{action:'mesurer',objet:1}]},
    {id:'undo',revision:1,requete:{action:'annuler'}},
    {id:'redo',revision:2,requete:{action:'retablir'}},
    {id:'export',revision:3,requete:{action:'exporter',nom:'piece.galbescene'}}
  ]);
  for(const i of [0,1,3,4,5])assert.equal(rep[i].ok,false,JSON.stringify(rep[i]));
  assert.equal(rep[2].ok,true);assert.equal(rep[6].ok,true);assert.equal(rep[7].ok,true);assert.equal(rep[8].ok,true);assert.equal(rep[9].ok,true);
  assert.equal(rep[2].revision,0);assert.equal(rep[6].revision,1);
  assert.deepEqual(rep[2].rapport.controles,rep[6].rapport.controles);
  assert.equal(rep[9].revision,3);assert(fs.existsSync(path.join(tmp,'piece.galbescene')));
  const [exp,retour]=session([
    {id:'sim-plan',requete:{action:'simuler',operation:'construire',etapes:[{action:'ajouter',forme:'plan'}]},
      controles:[{action:'mesurer',objet:54,ferme:true}]},
    {id:'apres-plan',requete:{action:'etat'}}
  ]);
  assert.equal(exp.ok,false);assert.match(exp.erreur,/ouverte/);
  assert.equal(retour.rapport.objets,53);assert.equal(retour.revision,0);
  const gestes=session([
    {id:0,revision:0,requete:{action:'construire',etapes:[{action:'ajouter',forme:'cube'}]}},
    {id:1,requete:{action:'inspecter',objet:54,mode:'faces',debut:2,limite:1}},
    {id:2,requete:{action:'selectionner',objet:54,mode:'faces',indices:[2],type:'coplanaires'}},
    {id:3,revision:1,requete:{action:'construire',etapes:[{action:'extruder',objet:54,faces:[2,3],distance:2}]},
      controles:[{action:'mesurer',objet:54,ferme:true,maxTriangles:20}]}
  ]);
  assert(gestes.every(x=>x.ok),JSON.stringify(gestes));
  assert.deepEqual(gestes[1].rapport.elements[0].normale,[0,0,1]);
  assert.deepEqual(gestes[2].rapport.indices,[2,3]);
  assert.equal(gestes[3].revision,2);
  assert(Math.abs(gestes[3].rapport.controles[0].objets[0].volumeSigneMm3-28800)<1e-8);
  const prior=fs.readFileSync(path.join(tmp,'piece.galbescene'));
  rep=session([
    {id:'path',revision:0,requete:{action:'exporter',nom:'../outside.glb'}},
    {id:'overwrite',revision:0,requete:{action:'exporter',nom:'piece.galbescene'}}
  ]);
  assert(rep.every(x=>!x.ok));assert.deepEqual(fs.readFileSync(path.join(tmp,'piece.galbescene')),prior);
  const lot={action:'construire',etapes:[req,{...req,indices:[999999]}]};
  const lotRep=session([{id:'lot',revision:0,requete:lot},{id:'state',requete:{action:'etat'}}]);
  assert.equal(lotRep[0].ok,false);assert.equal(lotRep[1].revision,0);
  const first=session([{id:'save',revision:0,requete:{action:'exporter',nom:'restart.galbescene'}}]);
  assert.equal(first[0].ok,true);
  const restarted=spawnSync(process.execPath,[outil,'--session',path.join(tmp,'restart.galbescene'),'--dossier',tmp],{
    cwd:tmp,input:JSON.stringify({id:'resume',requete:{action:'etat'}})+'\n',encoding:'utf8'
  });
  assert.equal(restarted.status,0,restarted.stderr||restarted.stdout);assert.equal(JSON.parse(restarted.stdout).ok,true);
  const reads=session(Array.from({length:1000},(_,i)=>({id:i,requete:{action:'etat'}})));
  assert.equal(reads.length,1000);assert(reads.every(x=>x.ok));
  console.log('Session Galbe JSONL, révisions, contrôles, historique, export, reprise et 1000 lectures OK.');
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
