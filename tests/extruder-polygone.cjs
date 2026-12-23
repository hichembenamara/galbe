'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const agent=path.resolve(process.env.GALBE_AGENT||__dirname+'/../dist/galbe-agent.cjs');
const exemple=path.resolve(__dirname,'../examples/Equerre.obj');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-extruder-polygone-'));
const fichier=nom=>path.join(dir,nom),scene=nom=>JSON.parse(fs.readFileSync(fichier(nom))),base=nom=>scene(nom).objets[0].base;
function session(nom,lignes){
  const input=lignes.map(([revision,requete],id)=>JSON.stringify({id,revision,requete})).join('\n')+'\n';
  const r=spawnSync(process.execPath,[agent,'--session',nom,'--dossier',dir],{cwd:dir,input,encoding:'utf8',timeout:30000});
  assert.ifError(r.error);assert.equal(r.status,0,r.stdout+r.stderr);
  const retours=r.stdout.trim().split('\n').map(JSON.parse);
  assert.equal(retours.length,lignes.length);return retours;
}
const etape={action:'extruderPolygone',objet:1,polygone:2,delta:[0,0,2]};
const geste={action:'construire',etapes:[etape]},lecture={action:'polygones',objet:1};
const sauver=nom=>({action:'exporter',nom}),mesurer={action:'mesurer',objet:1};
function coinAttribut(b){return b.attributs.champs.find(c=>c.nom==='OBJ:coin').valeurs;}
function top(baseScene,element){
  const ids=element.triangles.flatMap(t=>[3*t,3*t+1,3*t+2]);
  return ids.map(i=>({position:Array.from(baseScene.pos.slice(3*baseScene.faces[i],3*baseScene.faces[i]+3)),
    uv:Array.from(baseScene.uv.slice(2*i,2*i+2)),coin:coinAttribut(baseScene)[i]}));
}
try{
  const lignes=session(exemple,[[0,lecture],[0,sauver('avant.galbescene')],
    [0,{...geste,action:'simuler',operation:'construire'}],[0,mesurer],[0,geste],[1,lecture],
    [1,{action:'annuler'}],[2,mesurer],[2,{action:'retablir'}],[3,mesurer],
    [3,sauver('apres.galbescene')],[3,{action:'exporterPolygones',objet:1,nom:'apres.obj'}]]);
  assert(lignes.every(r=>r.ok),JSON.stringify(lignes.filter(r=>!r.ok)));
  const [avant,,simulation,initial,fait,apres,,annule,,refait]=lignes.map(r=>r.rapport);
  assert.equal(avant.total,9);assert.equal(apres.total,15);
  assert(!simulation.applique&&fait.applique);
  assert.deepEqual({polygone:simulation.etapes[0].polygone,delta:simulation.etapes[0].delta,flancs:simulation.etapes[0].flancs},
    {polygone:2,delta:[0,0,2],flancs:[10,11,12,13,14,15]});
  assert.deepEqual(fait.etapes,simulation.etapes);
  assert.deepEqual(annule,initial);assert.equal(initial.objets[0].volumeSigneMm3,3912);
  assert.equal(refait.objets[0].volumeSigneMm3,5216);
  assert.deepEqual([refait.objets[0].bords,refait.objets[0].conflits,refait.objets[0].degeneres],[0,0,0]);
  const original=avant.elements.find(p=>p.id===2),haut=apres.elements.find(p=>p.id===2);
  assert.deepEqual(haut.triangles,original.triangles);
  const avantBase=base('avant.galbescene'),apresBase=base('apres.galbescene');
  const sommetsHauts=haut.sommets.map(i=>Array.from(apresBase.pos.slice(3*i,3*i+3)));
  assert.deepEqual(sommetsHauts,original.sommets.map(i=>Array.from(avantBase.pos.slice(3*i,3*i+3)).map((v,k)=>v+etape.delta[k])));
  assert.deepEqual(top(apresBase,haut),top(avantBase,original).map(c=>({...c,position:c.position.map((v,k)=>v+etape.delta[k])})));
  assert.deepEqual(session('apres.galbescene',[[0,lecture],[0,mesurer]]).map(r=>r.rapport),[apres,refait]);
  const obj=session('apres.obj',[[0,lecture],[0,mesurer]]);
  assert(obj.every(r=>r.ok),JSON.stringify(obj));
  assert.equal(obj[0].rapport.total,15);assert.equal(obj[1].rapport.objets[0].volumeSigneMm3,5216);

  const invalides=[{...etape,delta:[2,0,0]},{...etape,polygone:10}];
  const refus=session(exemple,[[0,{action:'construire',etapes:[invalides[0]]}],
    [0,{action:'construire',etapes:[invalides[1]]}],
    [0,{action:'construire',etapes:[etape,{...etape,delta:[2,0,0]}]}],
    [0,mesurer],[0,{action:'etat'}]]);
  assert(refus.slice(0,3).every(r=>!r.ok),JSON.stringify(refus.slice(0,3)));
  assert.equal(refus[2].diagnostic.etape,2);
  assert.equal(refus[3].rapport.objets[0].volumeSigneMm3,3912);
  assert.equal(refus[4].rapport.annuler,false);
  console.log('Extrusion OBJ, attributs du dessus, fermeture, annulation et refus atomiques vérifiés.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
