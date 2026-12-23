// Une mesure de rail ne consomme pas la révision, même avant le premier objet.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const agent=path.resolve(__dirname,'../dist/galbe-agent.cjs');
const lancer=(args,input)=>execFileSync(process.execPath,[agent,...args],{input,encoding:'utf8',timeout:30000});
const points=[[0,0,0],[0,0,0],[0,0,0],[0,0,50],[0,0,80],[0,0,90],[0,0,100]];
const q={action:'echantillonnerRail',points,nombre:5,axe:[1,0,0],torsion:360,debut:.25,fin:.75};
const lecture=JSON.parse(lancer(['--vide'],JSON.stringify(q)));
assert.equal(lecture.ok,true);
const pres=(a,b)=>assert(Math.abs(a-b)<1e-8,a+' / '+b);
pres(lecture.longueurMm,100);pres(lecture.pasMm,12.5);
for(const [i,{p,x,y,z}] of lecture.reperes.entries()){
  const angle=Math.PI*(.5+i/4);
  pres(p[2],25+12.5*i);pres(x[0],Math.cos(angle));pres(x[1],Math.sin(angle));
  pres(y[0],-x[1]);pres(y[1],x[0]);assert.deepEqual(z,[0,0,1]);
}
const refus=[{nombre:1},{nombre:257},{nombre:2.1},{chose:1},{debut:.75},{fin:1.1},{axe:[0,0,-1]},
  {torsion:36001},{points:[...points,[1,2,3]]},{points:[...points.slice(0,4),[0,10,50],[1,1,1],[9,9,9]]}];
const etat={action:'etat'},lot={action:'construire',etapes:[{action:'ajouter',forme:'cube'},
  {action:'trajectoire',objet:1,points,orienter:true,cadence:4,duree:1,debut:q.debut,fin:q.fin}]};
const commandes=[...refus.map(v=>({...q,...v})),q,etat,lot,q,etat];
const lignes=commandes.map((requete,id)=>JSON.stringify({id,requete,...requete===lot?{revision:0}:{}})).join('\n');
const ret=lancer(['--session'],lignes+'\n').trim().split('\n').map(l=>JSON.parse(l));
assert.equal(ret.length,commandes.length);
ret.forEach((r,i)=>{assert.equal(r.id,i);assert.equal(r.ok,i>=refus.length);assert.equal(r.revision,+(i>=ret.length-3))});
assert.deepEqual(ret.at(-5).rapport,ret.at(-2).rapport);
assert.deepEqual({ok:true,...ret.at(-5).rapport},lecture);
assert.equal(ret.at(-4).rapport.objets,0);assert.equal(ret.at(-1).rapport.objets,1);
pres(ret.at(-3).rapport.etapes[1].longueurMm,50);
const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-reperes-'));
try{
  const sortie=path.join(tmp,'test.galbescene');
  lancer(['--vide','--sortie',sortie],JSON.stringify(lot));
  const cles=JSON.parse(fs.readFileSync(sortie)).objets[0].cles;
  assert.equal(cles.length,5);
  cles.forEach(({p,r},i)=>{assert.deepEqual(p,lecture.reperes[i].p);pres(r[1],-90)});
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
console.log('Repères en lecture seule, torsion, raccords, trajectoire et révisions OK.');
