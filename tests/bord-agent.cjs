'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const agent=path.resolve(__dirname,'../dist/galbe-agent.cjs'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-bord-'));
const exporter=nom=>({action:'exporter',nom:nom+'.galbescene'});
const lire=nom=>fs.readFileSync(path.join(dir,nom+'.galbescene'));
const cible={objet:1,mode:'aretes'},bord={action:'extruderBord',...cible,delta:[0,0,5]};
const req={...bord,selection:'Bord',attendu:2};
function session(lignes,initial){
  const input=lignes.map(([revision,requete],id)=>JSON.stringify({id,revision,requete})).join('\n')+'\n';
  const args=[agent,'--session','--dossier',dir];
  if(initial)args.splice(2,0,path.join(dir,initial+'.galbescene'));
  const r=require('node:child_process').execFileSync(process.execPath,args,{input,encoding:'utf8'}).trim().split('\n').map(JSON.parse);
  assert.equal(r.length,lignes.length);
  for(const [i,rep] of r.entries()){
    const [revision,,erreur]=lignes[i];
    assert.equal(rep.ok,!erreur,JSON.stringify(rep));
    if(erreur){assert.equal(rep.revision,revision);assert.match(rep.erreur,erreur)}
  }
  return r.map(x=>x.rapport);
}
try{
  const r=session([
    [0,{action:'construire',etapes:[{action:'ajouter',forme:'plan'},
      {action:'attribuer',...cible,nom:'Bord',type:'selection',indices:[0,1],valeur:true}]}],
    [1,exporter('avant')],[1,{...req,action:'simuler',operation:'extruderBord'}],[1,exporter('simulation')],
    [1,{...bord,indices:[2]},/libres/],[1,{...bord,indices:[0,3]},/connexe/],
    [1,{...bord,indices:[0],delta:[0,5,0]},/intersection/],[1,{...req,delta:[0,0,0]},/non nul/],
    [1,{...req,delta:[0,0,'5']},/fini/],[1,{...bord,mode:'faces',indices:[0]},/mode/],
    [1,{...req,attendu:3},/Effectif/],[1,{...req,miroir:true},/inconnu/],[1,exporter('refus')],
    [1,req],[2,{action:'inspecter',...cible,attribut:'Bord'}],[2,exporter('apres')],
    [2,{action:'annuler'}],[3,exporter('annule')],[3,{action:'retablir'}],[4,exporter('retabli')]]);
  const bilan=r[13],aretes=r[14].elements;
  assert.deepEqual(r[2],{...bilan,action:'simuler',applique:false});
  assert.deepEqual([bilan.sommetsAjoutes,bilan.trianglesAjoutes,bilan.delta,bilan.boucle,bilan.bordsAvant,bilan.bordsApres],
    [3,4,[0,0,5],false,4,6]);
  assert.deepEqual(aretes.filter(e=>e.valeur).map(e=>e.i),[0,1]);
  const levre=bilan.indices.map(i=>aretes[i]);
  assert.deepEqual(levre.map(e=>e.sommets),[[4,5],[5,6]]);
  assert(levre.every(e=>e.nature==='bord'));assert.deepEqual(bilan.ids,levre.map(e=>e.id));
  for(const nom of ['simulation','refus','annule'])assert.deepEqual(lire(nom),lire('avant'));
  assert.deepEqual(lire('retabli'),lire('apres'));
  const [suite]=session([[0,{...bord,ids:bilan.ids}]],'apres');
  assert.deepEqual([suite.bordsAvant,suite.bordsApres,suite.apres.max[2]],[6,8,10]);
  session([[0,{action:'construire',etapes:[{action:'matiere',objet:1,faces:[0],
    matiere:{nom:'Ambre',rgb:[242,158,51],metal:0,rough:.55}}]}],[1,req,/matières/]],'avant');
  console.log('Extrusion du bord en session, simulation, neuf refus, historique et reprise par identifiants vérifiés.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
