const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const agent=path.resolve(__dirname,'../dist/galbe-agent.cjs');
const lire=nom=>JSON.parse(fs.readFileSync(path.resolve(__dirname,'../examples/'+nom+'.json')));
const lot=etapes=>({action:'construire',etapes});
function tester(exemple,erreurs){
  const q=lire(exemple),e=q.etapes[0],simulation={...q,action:'simuler',operation:'construire'};
  const etat={action:'etat'},requetes=[simulation,etat,...erreurs.map(modif=>lot([e,{...e,...modif}])),
    ...[lot([{...e,pas:1.2}]),lot([{...e,n:2**32+24}]),lot([{...e,nom:''}]),lot([{...e,extra:true}]),
      lot([{...e,taille:null}]),lot([{...e,n:48,pas:e.action==='liquide'?1200:32},...Array(3).fill({...e,n:48,pas:e.action==='liquide'?1200:32})])],
    etat,q,{action:'annuler'},q];
  const input=requetes.map((requete,id)=>JSON.stringify({id,revision:Math.max(0,id-requetes.length+3),requete})).join('\n')+'\n';
  const lignes=execFileSync(process.execPath,[agent,'--session'],{encoding:'utf8',input}).trim().split('\n').map(l=>JSON.parse(l));
  assert.equal(lignes.length,requetes.length);
  assert.equal(lignes[0].rapport.applique,false);
  assert.equal(lignes[1].rapport.objets,0);
  for(const r of lignes.slice(2,-4)){
    assert.equal(r.ok,false,JSON.stringify(requetes[r.id]));
    assert.match(r.erreur,/Étape/);assert.equal(r.revision,0);
  }
  assert.match(lignes.at(-5).erreur,/budget de construction/);
  assert.deepEqual(lignes.at(-4).rapport,lignes[1].rapport);
  const a=lignes.at(-3),b=lignes.at(-1);
  assert(a.ok&&b.ok&&a.revision===1&&b.revision===3);
  assert.deepEqual(a.rapport,b.rapport);
  assert.deepEqual({...lignes[0].rapport,applique:true,action:'construire'},a.rapport);
  return a.rapport.etapes[0];
}
const l=tester('Bassin',[{poses:0},{poses:9},{pas:121},{hauteur:-1},{duree:11},{apport:-1},{source:[0,41]},{source:[0,null]}]);
assert(Math.abs(l.initialMm3-19200)<1e-8&&Math.abs(l.finalMm3-21200)<1e-8&&l.erreurMaxMm3<1e-8&&l.hauteurMaxMm>6);
const f=tester('Panache',[{seuil:0},{seuil:1e6},{vent:[0,0]},{turbulence:2},{graine:2**32},{graine:-1},{n:48,pas:36}]);
assert(f.restante>0&&f.perdue>0&&f.erreurMax<1e-8&&Math.abs(f.injectee-f.restante-f.perdue)<1e-8);
console.log('Bilans Rattle, refus atomiques, budgets, simulation, annulation et rejeu des fluides OK.');
