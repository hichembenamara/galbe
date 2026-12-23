// Une seule session par groupe de requêtes. Les révisions doivent survivre aux refus.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const agent=path.resolve(process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs'));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-regenerer-'));
const exemple=nom=>fs.readFileSync(path.resolve(__dirname,'..','examples',nom),'utf8');
const lire=nom=>fs.readFileSync(path.join(tmp,nom));
function session(documents,...args){
  const r=spawnSync(process.execPath,[agent,'--session',...args,'--dossier','.'],{cwd:tmp,encoding:'utf8',
    input:documents.map(x=>JSON.stringify(x)).join('\n')+'\n',timeout:30000});
  assert.equal(r.status,0,r.stderr);
  const a=r.stdout.trim().split('\n').map(l=>JSON.parse(l));
  assert.deepEqual(a.map(d=>d.id),documents.map(d=>d.id));
  return a;
}
const regenerer=pales=>({action:'construire',etapes:[{action:'regenerer',objet:1,valeurs:{pales}}]});
const exporter=nom=>({action:'exporter',nom});
try{
  const req=JSON.parse(exemple('Helice.json'));
  const [creation,sauvegarde]=session([{id:1,revision:0,requete:req},{id:2,revision:1,requete:exporter('h.galbescene')}]);
  assert(creation.ok&&sauvegarde.ok,JSON.stringify([creation,sauvegarde]));
  const reponses=session(exemple('Variantes.jsonl').trim().split('\n').map(l=>JSON.parse(l)),'h.galbescene');
  assert(reponses.every(r=>r.ok));assert.deepEqual(reponses.map(r=>r.revision),[0,1,1,2,2,2]);
  assert.deepEqual(reponses[0].rapport.controles,reponses[1].rapport.controles);
  assert.equal(reponses[1].rapport.etapes[0].calculs,0);
  assert.equal(reponses[1].rapport.etapes[0].verification.calculs,4);
  assert.deepEqual(reponses[1].rapport.etapes[0].retires,[10,11,12,13,14,15]);
  assert.deepEqual(reponses[3].rapport.etapes[0].ids,[1,2,3,4,5,6,7,8,9,...Array.from({length:18},(_,i)=>16+i)]);
  assert.deepEqual([reponses[1].rapport.triangles,creation.rapport.triangles,reponses[3].rapport.triangles],[1928,2192,2720]);
  for(const n of [6,24]){
    const octets=lire('Helice-'+n+'.glb');
    const doc=JSON.parse(octets.toString('utf8',20,20+octets.readUInt32LE(12)));
    assert.equal(doc.nodes.length,n+3);assert.equal(doc.meshes.length,4);
    for(let i=0;i<n;i++){
      const pale=doc.nodes[3+i],a=Math.PI*i/n;
      assert.equal(pale.mesh,3);
      assert(Math.abs(pale.rotation[1]-Math.sin(a))<1e-6&&Math.abs(pale.rotation[3]-Math.cos(a))<1e-6);
    }
  }
  const refus=session([
    {id:1,revision:1,requete:regenerer(12)},
    {id:2,revision:0,requete:regenerer(25)},
    {id:3,revision:0,requete:regenerer(12),controles:[{action:'mesurer',maxTriangles:10}]},
    {id:4,requete:{action:'inspecter'}},
    {id:5,revision:0,requete:regenerer(12)},
    {id:6,revision:1,requete:{action:'annuler'}},
    {id:7,revision:2,requete:exporter('restaure.galbescene')},
    {id:8,revision:2,requete:{action:'retablir'}},
    {id:9,requete:{action:'inspecter'}}
  ],'Helice-24.galbescene');
  assert.deepEqual(refus.map(r=>r.ok),[false,false,false,true,true,true,true,true,true]);
  assert.deepEqual(refus.map(r=>r.revision),[0,0,0,0,1,2,2,3,3]);
  assert.equal(refus[3].rapport.objets[0].graphe.valeurs.pales,24);
  assert.equal(refus[8].rapport.objets[0].graphe.valeurs.pales,12);
  assert.deepEqual(lire('restaure.galbescene'),lire('Helice-24.galbescene'));
  // Témoin avec 27 objets et les mêmes sommets, chaque copie porte sa propre base.
  const temoin=JSON.parse(lire('Helice-24.galbescene'));
  for(const o of temoin.objets){o.base=temoin.bases[o.base];delete o.generateur}
  delete temoin.bases;delete temoin.prochainObjet;temoin.galbeScene=1;
  fs.writeFileSync(path.join(tmp,'copies.galbescene'),JSON.stringify(temoin));
  for(const nom of ['Helice-24','copies']){
    const r=session([{id:1,revision:0,requete:exporter(nom+'.obj')}],nom+'.galbescene');
    assert(r[0].ok);
  }
  assert.deepEqual(lire('Helice-24.obj'),lire('copies.obj'));
  assert(session([{id:1,revision:0,requete:exporter('copies.glb')}],'copies.galbescene')[0].ok);
  assert(lire('Helice-24.glb').length<lire('copies.glb').length);
  console.log('Session V8 OK, turbine, angles des instances GLB, contrôles, refus, annulation et reprise.');
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
