'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const agent=path.resolve(process.env.GALBE_AGENT||__dirname+'/../dist/galbe-agent.cjs');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-section-'));
const construire=(...etapes)=>({action:'construire',etapes});
const exporter=nom=>({action:'exporter',nom:nom+'.galbescene'});
const lire=nom=>fs.readFileSync(path.join(dir,nom+'.galbescene'),'utf8');
const cle=t=>({t,p:[t*10,0,0],r:[0,0,0],s:[2,1,1]});
const initial=construire({action:'ajouter',forme:'cube'},{action:'projeterUV',objet:1,mode:'boite'},
  {action:'regler',objet:1,cles:[cle(0),cle(2)]});
const coupe={action:'couperPlan',objet:1,normale:[2,0,0],temps:1,decalage:5};
const erreurs=[{normale:null},{normale:[0,0,0]},{normale:[1,0]},{normale:[1,0,0,0]},{normale:['1',0,0]},
  {decalage:null},{decalage:40},{decalage:41},{decalage:'5'},{temps:11},{objet:2},{operation:'rogner'},{masquerSources:1}];
const lot=construire(coupe),verifier={action:'mesurer',objet:2,ferme:true,maxTriangles:20};
const lignes=[[0,initial],[1,exporter('avant')],...erreurs.map(e=>[1,construire({...coupe,...e})]),
  [1,lot,[{...verifier,maxTriangles:19}]],[1,construire(coupe,{...coupe,objet:42})],
  [1,{...lot,action:'simuler',operation:'construire'},[verifier]],[1,exporter('simulation')],
  [1,lot,[verifier]],[2,exporter('apres')],[2,{action:'annuler'}],[3,exporter('annule')],
  [3,{action:'retablir'}],[4,exporter('retabli')]];
try{
  const input=lignes.map(([revision,requete,controles=[]],id)=>JSON.stringify({id,revision,requete,controles})).join('\n')+'\n';
  const sorties=require('node:child_process').execFileSync(process.execPath,[agent,'--session','--dossier',dir],{cwd:dir,input,encoding:'utf8'}).trim().split('\n').map(JSON.parse);
  assert.equal(sorties.length,lignes.length);
  sorties.forEach((v,i)=>{
    assert.equal(v.id,i);
    assert.equal(v.ok,i<2||i>=erreurs.length+4,JSON.stringify(v));
    if(!v.ok)assert.equal(v.revision,1);
  });
  const [simulation,,creation]=sorties.slice(-8);
  assert.equal(simulation.revision,1);assert.equal(creation.revision,2);
  assert.deepEqual(simulation.rapport.etapes,creation.rapport.etapes);
  assert.deepEqual(simulation.rapport.controles,creation.rapport.controles);
  const bilan=creation.rapport.etapes[0];
  assert.deepEqual(bilan.section,{contours:1,trianglesAjoutes:6,aireMm2:900,volumeAvantMm3:54000,volumeApresMm3:31500});
  assert(!('ecart' in bilan)&&bilan.nonTransferes.includes('cles')&&bilan.nonTransferes.includes('uv'));
  assert.equal(lire('avant'),lire('simulation'));assert.equal(lire('avant'),lire('annule'));
  assert.equal(lire('apres'),lire('retabli'));
  const apres=JSON.parse(lire('apres')),avant=JSON.parse(lire('avant'));
  assert.deepEqual(apres.objets[0],{...avant.objets[0],visible:false});
  assert.deepEqual(apres.objets.map(o=>o.visible),[false,true]);
  assert.equal(apres.objets[1].cles.length,0);
  console.log('Coupe sur pose animée, décalage monde, pertes déclarées, refus atomiques et historique OK.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
