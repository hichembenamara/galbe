'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const agent=path.resolve(process.env.GALBE_AGENT||__dirname+'/../dist/galbe-agent.cjs');
const exemple=path.resolve(__dirname,'../examples/Equerre.obj');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-deplacer-polygones-'));
const fichier=nom=>path.join(dir,nom),base=nom=>JSON.parse(fs.readFileSync(fichier(nom))).objets[0].base;
function session(nom,lignes){
  const input=lignes.map(([revision,requete],id)=>JSON.stringify({id,revision,requete})).join('\n')+'\n';
  const r=spawnSync(process.execPath,[agent,'--session',nom,'--dossier',dir],{cwd:dir,input,encoding:'utf8',timeout:30000});
  assert.ifError(r.error);assert.equal(r.status,0,r.stdout+r.stderr);
  const retours=r.stdout.trim().split('\n').map(JSON.parse);
  assert.equal(retours.length,lignes.length);return retours;
}
const etape={action:'deplacerPolygones',objet:1,polygones:[2],delta:[0,0,2]};
const geste={action:'construire',etapes:[etape]},lecture={action:'polygones',objet:1};
const sauver=nom=>({action:'exporter',nom}),mesurer={action:'mesurer',objet:1};
try{
  const ids=[1,2,3,4,5,6,7,8,9];
  const lignes=session(exemple,[
    [0,lecture],[0,sauver('avant.galbescene')],[0,{...geste,action:'simuler',operation:'construire'}],
    [0,mesurer],[0,geste],[1,lecture],[1,{action:'annuler'}],[2,mesurer],
    [2,{action:'retablir'}],[3,mesurer],[3,sauver('apres.galbescene')],
    [3,{action:'construire',etapes:[{...etape,polygones:ids}]}],[4,sauver('ensemble.galbescene')]
  ]);
  assert(lignes.every(r=>r.ok),JSON.stringify(lignes.filter(r=>!r.ok)));
  const [avant,,simulation,initial,fait,apres,,annule,,refait,,ensemble]=lignes.map(r=>r.rapport);
  assert.equal(avant.total,9);assert.deepEqual(avant.elements.map(p=>p.id),ids);
  assert(!simulation.applique&&fait.applique);
  assert.deepEqual(simulation.etapes,[{...etape,sommets:6,voisins:7,retriangules:0}]);
  assert.deepEqual(fait.etapes,simulation.etapes);
  assert.deepEqual(apres.elements,avant.elements);
  assert.deepEqual(annule,initial);assert.equal(initial.objets[0].volumeSigneMm3,3912);
  assert.equal(refait.objets[0].volumeSigneMm3,5216);
  assert.equal(ensemble.etapes[0].sommets,12);
  const b=base('avant.galbescene'),haut=base('apres.galbescene');
  assert.deepEqual(haut,{...b,pos:b.pos.map((v,i)=>i%3===2&&v===6?8:v)});
  assert.deepEqual(base('ensemble.galbescene'),{...haut,pos:haut.pos.map((v,i)=>i%3===2?v+2:v)});
  assert.deepEqual(session('apres.galbescene',[[0,lecture]])[0].rapport,apres);

  const invalides=[
    [{polygones:[2,2]},/distincts/],[{polygones:[10]},/introuvable/],[{polygones:[0]},/distincts/],
    [{delta:[0,0,0]},/non nul/],[{delta:[0,0,-6]},/dégénérée/],[{polygones:[3]},/non plane/]
  ];
  const refus=session(exemple,[
    ...invalides.map(([options])=>[0,{action:'construire',etapes:[{...etape,...options}]}]),
    [0,{action:'construire',etapes:[etape,{...etape,delta:[0,0,-8]}]}],
    [undefined,geste],[0,mesurer],[0,{action:'etat'}]
  ]);
  for(const [i,[,motif]] of invalides.entries()){
    assert.equal(refus[i].ok,false);assert.match(refus[i].erreur,motif);
  }
  assert.equal(refus.at(-4).diagnostic.etape,2);
  assert.equal(refus.at(-3).diagnostic.code,'REVISION');
  assert.deepEqual(refus.at(-2).rapport,initial);assert.equal(refus.at(-1).rapport.annuler,false);
  const nu=fs.readFileSync(exemple,'utf8').replace(/^vt .*\n/gm,'').replace(/\/(?:-?\d+)/g,'');
  fs.writeFileSync(fichier('nu.obj'),nu);
  assert(session('nu.obj',[[0,geste]])[0].ok);
  fs.writeFileSync(fichier('tri.obj'),'v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n');
  const [ancien]=session('tri.obj',[[0,{action:'construire',etapes:[{...etape,polygones:[1]}]}]]);
  assert.equal(ancien.ok,false);assert.match(ancien.erreur,/Attribut absent/);
  console.log('Translation OBJ, UV, révisions, annulation et refus sans mutation vérifiés.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
