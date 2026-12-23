const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const dist=path.resolve(__dirname,'../dist'),agent=path.join(dist,'galbe-agent.cjs');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-glb-'));
function lancer(args,input='',ok=true){
  const r=spawnSync(process.execPath,[agent,...args],{cwd:dir,input,encoding:'utf8'});
  assert.ifError(r.error);assert.equal(r.status,ok?0:1,r.stderr||r.stdout);
  const lignes=r.stdout.trim().split('\n').map(l=>JSON.parse(l));
  assert(lignes.length&&lignes.every(r=>r.ok===ok));
  return lignes;
}
try{
  const orion=path.join(dist,'Orion.glb');
  const commandes=[
    {action:'etat'},{action:'exporter',nom:'Robot.galbescene'},
    {action:'construire',etapes:[{action:'regler',objet:1,nom:'Épaule éditée'}]},
    {action:'exporter',nom:'Modifie.glb'},{action:'annuler'},{action:'exporter',nom:'Retour.galbescene'}
  ];
  const input=commandes.map((requete,id)=>JSON.stringify({id,revision:[0,0,0,1,1,2][id],requete})).join('\n');
  const lignes=lancer(['--session',orion,'--dossier','.'],input);
  assert.equal(lignes[0].rapport.objets,23);
  const lire=n=>fs.readFileSync(path.join(dir,n));
  assert.deepEqual(lire('Robot.galbescene'),lire('Retour.galbescene'));
  assert.equal(lancer(['Modifie.glb'])[0].objets[0].nom,'Épaule éditée');
  const optique=path.join(dist,'Optique.glb');
  lancer([optique,'--sortie','Optique.galbescene']);
  const scene=JSON.parse(lire('Optique.galbescene'));
  assert.equal(scene.plateau.lumieres.length,4);
  assert.equal(scene.objets.filter(o=>o.matieres).length,2);
  assert.equal(scene.objets.length,24);
  const b=fs.readFileSync(orion),j=20+b.readUInt32LE(12);
  for(const changer of [
    d=>d.scenes.push(d.scenes[0]),d=>d.scenes[0].nodes.push(1),d=>d.nodes[0].children.push(0),
    d=>d.nodes[0].children.push(-1),d=>d.nodes[0].children.push(9999),d=>d.nodes[0].children=[],
    d=>d.nodes[0].camera=0,d=>d.nodes[0].extensions={nonLu:{}},d=>d.nodes[0].mesh=5000,
    d=>d.nodes[0].skin=0,d=>d.nodes[0].weights=[],d=>d.nodes[1].name='',
    d=>d.nodes[0].scale=[0,1,1],d=>d.meshes[0].primitives[0].mode=1,
    d=>d.buffers[0].uri='externe.bin',d=>d.images[0].uri='externe.png'
  ]){
    const doc=JSON.parse(b.subarray(20,j));changer(doc);
    const json=Buffer.from(JSON.stringify(doc)),longueur=(json.length+3)&~3;
    const copie=Buffer.concat([b.subarray(0,20),json,Buffer.alloc(longueur-json.length,32),b.subarray(j)]);
    copie.writeUInt32LE(copie.length,8);copie.writeUInt32LE(longueur,12);
    fs.writeFileSync(path.join(dir,'Cas.GLB'),copie);
    const [r]=lancer(['Cas.GLB','--sortie','refus.galbescene'],'',false);
    assert(r.erreur&&!fs.existsSync(path.join(dir,'refus.galbescene')));
  }
  const cles=[{t:0,r:[0,0,0]},{t:2,r:[0,0,25]}];
  const req=[
    {action:'exporter',nom:'Initial.galbescene'},
    {action:'construire',etapes:[{action:'articuler',objet:1,os:0,cles}]},
    {action:'exporter',nom:'Tourne.glb'},{action:'annuler'},{action:'exporter',nom:'Retabli.galbescene'}
  ];
  lancer(['--session',path.join(dist,'Geste.glb'),'--dossier','.'],
    req.map((requete,id)=>JSON.stringify({id,revision:[0,0,1,1,2][id],requete})).join('\n'));
  assert.deepEqual(lire('Initial.galbescene'),lire('Retabli.galbescene'));
  lancer(['Tourne.glb','--sortie','Tourne.galbescene']);
  const modifie=JSON.parse(lire('Tourne.galbescene')).objets[0];
  assert.equal(modifie.formes.length,1);assert.equal(modifie.squelette.os.length,21);
  assert(Math.abs(modifie.squelette.os[0].cles.at(-1).r[2]-25)<1e-4);
  const poids=JSON.parse(lire('Initial.galbescene')).objets[0].squelette.poids;
  assert.deepEqual(modifie.squelette.poids,poids);
  console.log('Import GLB, historique, édition, second import, plateau, liens et refus OK.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
