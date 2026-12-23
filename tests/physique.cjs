const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const agent=path.resolve(__dirname,'../dist/galbe-agent.cjs');
function verifier(nom,action,controle){
  const lot=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../examples/'+nom+'.json')));
  const simuler={...lot,action:'simuler',operation:'construire'};
  const invalide=structuredClone(lot);
  invalide.etapes.find(e=>e.action===action).optionInconnue=true;
  const etat={action:'etat'},annuler={action:'annuler'};
  const commandes=[[0,simuler],[0,etat],[0,invalide],[0,etat],[0,lot],[0,annuler],[1,annuler],
    [2,etat],[2,{action:'retablir'}],[3,etat],[3,annuler],[4,lot]];
  const input=commandes.map(([revision,requete],id)=>JSON.stringify({id,revision,requete})).join('\n')+'\n';
  const lignes=execFileSync(process.execPath,[agent,'--session'],{encoding:'utf8',input}).trim().split('\n').map(l=>JSON.parse(l));
  assert.deepEqual(lignes.map(r=>r.id),commandes.map((_,i)=>i));
  assert.deepEqual(lignes.map(r=>r.revision),[0,0,0,0,1,1,2,2,3,3,4,5]);
  for(const [i,r] of lignes.entries())assert.equal(r.ok,i!==2&&i!==5,JSON.stringify(r.erreur));
  assert.match(lignes[2].erreur,/Étape/);assert.match(lignes[5].erreur,/Révision/);
  const rapports=lignes.map(r=>r.rapport);
  assert.equal(rapports[1].objets,0);assert.equal(rapports[1].annuler,false);
  assert.deepEqual(rapports[3],rapports[1]);assert.equal(rapports[7].objets,0);
  assert(rapports[9].objets>0&&rapports[9].annuler);
  assert.equal(rapports[0].applique,false);
  assert.deepEqual({...rapports[0],action:'construire',applique:true},rapports[4]);
  assert.deepEqual(rapports[4],rapports[11]);
  controle(rapports[4].etapes.find(e=>e.action===action));
}
verifier('Balancier','rigides',r=>{
  assert.equal(r.liaisons,2);assert.equal(r.mesures.length,61);
  const energie=m=>m.energieCinetique+m.energiePotentielle;
  assert(r.mesures.every(m=>m.ecartLiaisons<.03&&m.penetration<1e-6&&energie(m)<=1.01*energie(r.mesures[0])));
  assert(r.mesures.some(m=>m.energieCinetique>1000));
});
verifier('Etincelles','particules',r=>{
  assert.equal(new Set(r.ids).size,24);assert.equal(r.graine,42);
  assert(r.impactsSol>=24&&r.energieFinale<r.energieInitiale);
});
verifier('Voile','tissu',r=>{
  assert.equal(r.erreurEpinglesMm,0);assert.equal(r.echantillons,17);
  assert(r.etirementMax<.05&&r.penetrationMaxMm<.25&&r.deplacementMaxMm>30);
});
console.log('Physique JSONL, simulation, mesures, refus atomiques, historique et rejeu OK.');
