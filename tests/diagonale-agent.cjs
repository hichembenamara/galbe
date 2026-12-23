'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const agent=path.resolve(__dirname,'../dist/galbe-agent.cjs'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-diagonale-'));
const cible={objet:1,mode:'aretes'},inspecter={action:'inspecter',...cible,attribut:'Cible'};
const tourner={action:'tournerArete',...cible},req={...tourner,selection:'Cible',attendu:1};
const exporter=nom=>({action:'exporter',nom:nom+'.galbescene'});
const lire=nom=>fs.readFileSync(path.join(dir,nom+'.galbescene'));
try{
  const lignes=[
    [0,{action:'construire',etapes:[{action:'ajouter',forme:'plan'},{action:'projeterUV',objet:1,mode:'xy'},
      {action:'attribuer',...cible,nom:'Cible',type:'selection',indices:[2],valeur:true}]}],
    [1,inspecter],[1,exporter('avant')],[1,{...req,action:'simuler',operation:'tournerArete'}],
    [1,exporter('simulation')],[1,req],[2,inspecter],[2,exporter('apres')],
    [2,{...tourner,ids:[3]}],[2,{...tourner,indices:[1]}],[2,{...tourner,indices:[0,1]}],
    [2,{...tourner,indices:[0],mode:'faces'}],[2,{...tourner,indices:[0],sens:1}],
    [2,exporter('refus')],[2,{action:'annuler'}],[3,exporter('annule')],[3,{action:'retablir'}],[4,exporter('retabli')],
    [4,{action:'coutures',...cible,indices:[0],marquer:true}],[5,{...tourner,indices:[0]}],
    [5,{action:'construire',etapes:[{action:'ajouter',forme:'cube'},{action:'projeterUV',objet:2,mode:'boite'},
      {action:'memoriserUV',objet:2,nom:'Décor'},{...tourner,objet:2,indices:[7]},
      {action:'activerUV',objet:2,nom:'Décor'},
      {action:'matiere',objet:2,faces:[2],matiere:{nom:'Ambre',rgb:[242,158,51],metal:0,rough:.55}}]}],
    [6,{action:'mesurer',objet:2,temps:0,ferme:true}],[6,{...tourner,objet:2,indices:[5]}]];
  const input=lignes.map(([revision,requete],id)=>JSON.stringify({id,revision,requete})).join('\n')+'\n';
  const r=require('node:child_process').execFileSync(process.execPath,[agent,'--session','--dossier',dir],{input,encoding:'utf8'}).trim().split('\n').map(JSON.parse);
  assert.equal(r.length,lignes.length);
  const erreurs=new Map([[8,/périmé/],[9,/bord/],[10,/une seule/],[11,/mode/],[12,/inconnu/],[19,/Couture/],[22,/matières/]]);
  for(const [i,reponse] of r.entries()){
    if(!erreurs.has(i))assert(reponse.ok,JSON.stringify(reponse));
    else{
      assert(!reponse.ok);assert.equal(reponse.revision,lignes[i][0]);
      assert.match(reponse.erreur,erreurs.get(i));
    }
  }
  const avant=r[1].rapport.elements,apres=r[6].rapport.elements,bilan=r[5].rapport;
  assert.deepEqual(r[3].rapport,{...bilan,action:'simuler',applique:false});
  assert.deepEqual([bilan.diagonaleAvant,bilan.diagonaleApres,bilan.facesModifiees],[[0,2],[1,3],[0,1]]);
  assert.deepEqual(bilan.indices,[0]);assert.deepEqual(bilan.ids,[apres[0].id]);
  assert(avant[2].valeur&&!apres.some(e=>e.valeur||e.id===avant[2].id));
  for(const e of avant.filter(e=>e.nature==='bord'))assert.deepEqual(apres.find(x=>x.id===e.id).sommets,e.sommets);
  for(const nom of ['simulation','annule'])assert.deepEqual(lire(nom),lire('avant'));
  for(const nom of ['refus','retabli'])assert.deepEqual(lire(nom),lire('apres'));
  const solide=r[21].rapport.objets[0];
  assert.equal(r[20].rapport.etapes[4].ilots,6);
  assert.deepEqual([solide.bords,solide.conflits,solide.degeneres,solide.volumeSigneMm3],[0,0,0,27000]);
  console.log('Diagonale JSONL, identifiants, simulation, sept refus, historique et cube fermé vérifiés.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
