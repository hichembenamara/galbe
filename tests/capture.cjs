// Exécuter les exemples de composition du catalogue sur les pièces réellement exportées.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {spawnSync,execFile}=require('node:child_process');
const agent=process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs');
const rendu=process.env.GALBE_RENDU||path.resolve(__dirname,'../dist/galbe-rendu.cjs');
const d=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'capture-galbe-'));
const lire=nom=>fs.readFileSync(path.join(d,nom));
const lot=require('../examples/Optique.json');
const commandes=require('../studio/commandes.json').map(f=>f.options).filter(q=>q?.source==='Optique.galbepasses'||q?.nom==='Optique.galbepasses');
const sortie={action:'composer',source:'Optique.galbepasses',nom:'Retour.png'};
async function essai(){
  const req=[lot,...commandes,{...commandes[0],nom:'Direct.png'},
    {action:'construire',etapes:[{action:'supprimer',objet:24}]},sortie];
  const input=req.map((requete,id)=>JSON.stringify({id,revision:id===req.length-1?2:id?1:0,requete})).join('\n');
  const r=spawnSync(process.execPath,[agent,'--session','--dossier',d],{input,encoding:'utf8',timeout:45000});
  assert.equal(r.status,0,r.stderr);
  const a=r.stdout.trim().split('\n').map(l=>JSON.parse(l));
  assert.equal(a.length,req.length);
  for(const x of a)assert(x.ok,x.erreur);
  const {meta}=a[1].rapport;
  assert.equal(meta.revision,1);assert.equal(meta.matieres[21].objet,20);assert.equal(meta.matieres[21].indice,1);
  assert.equal(a.at(-1).revision,2);assert.equal(a.at(-1).rapport.revisionSource,1);
  assert.deepEqual(lire('Retour.png'),lire('Direct.png'));
  for(const e of commandes.slice(1))assert.notDeepEqual(lire(e.nom),lire('Direct.png'));
  // Deux processus qui visent le même nom doivent laisser une image entière.
  const course=()=>new Promise(resolve=>execFile(process.execPath,[rendu,sortie.source,'--sortie','Unique.png'],
    {cwd:d,timeout:20000},(err,stdout)=>resolve([err?.code??0,JSON.parse(stdout).ok])));
  const resultats=await Promise.all([course(),course()]);
  assert.deepEqual(resultats.sort(),[[0,true],[1,false]]);
  assert.deepEqual(lire('Unique.png'),lire('Direct.png'));
  assert(!fs.readdirSync(d).some(s=>s.startsWith('.galbe-rendu-')));
  console.log('Optique, exemples de passes, révision indépendante, recomposition et sortie exclusive OK');
}
essai().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(d,{recursive:true,force:true}));
