'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const agent=path.resolve(process.env.GALBE_AGENT||__dirname+'/../dist/galbe-agent.cjs');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-trous-'));
const cassette=require('../examples/Cassette.json');
const construire=(...etapes)=>({action:'construire',etapes});
const exporter=nom=>({action:'exporter',nom});
const fichier=nom=>fs.readFileSync(path.join(dir,nom));
const session=lignes=>{
  const input=lignes.map(([revision,requete,controles=[]],id)=>JSON.stringify({id,revision,requete,controles})).join('\n')+'\n';
  const sorties=execFileSync(process.execPath,[agent,'--session','--dossier',dir],{cwd:dir,input,encoding:'utf8'}).trim().split('\n').map(JSON.parse);
  assert.equal(sorties.length,lignes.length);
  sorties.forEach((v,i)=>assert.equal(v.id,i));
  return sorties;
};
try{
  const etape=cassette.etapes[4],avant=construire(...cassette.etapes.slice(0,4)),reparer=construire(etape);
  const verifier={action:'mesurer',objet:2,ferme:true,maxTriangles:44};
  const erreurs=[{diametreMaxMm:undefined},{diametreMaxMm:74},{diametreMaxMm:'76'},{maxCotes:11},
    {maxCotes:12.5},{erreurPlanMm:-1},{erreurPlanMm:1.2},{outil:2},{objet:5}];
  const r=session([[0,avant],[1,exporter('avant.galbescene')],
    ...erreurs.map(m=>[1,construire({...etape,...m})]),
    [1,reparer,[{...verifier,maxTriangles:43}]],
    [1,{...reparer,action:'simuler',operation:'construire'},[verifier]],
    [1,exporter('simulation.galbescene')],[1,reparer,[verifier]],
    [2,exporter('copie.galbescene')],[2,{action:'annuler'}],[3,exporter('annule.galbescene')],
    [3,{action:'retablir'}],[4,exporter('retabli.galbescene')],
    [4,construire({...etape,objet:2})]]);
  for(const refus of r.slice(2,erreurs.length+3)){
    assert(!refus.ok&&refus.revision===1&&refus.erreur,JSON.stringify(refus));
  }
  const succes=r.slice(erreurs.length+3);
  assert(succes.every(x=>x.ok),JSON.stringify(succes));
  const simulation=succes[0],creation=succes[2],bis=succes.at(-1);
  assert.equal(simulation.revision,1);assert.equal(creation.revision,2);
  assert.deepEqual(simulation.rapport.etapes,creation.rapport.etapes);
  assert.deepEqual(simulation.rapport.controles,creation.rapport.controles);
  const bilan=creation.rapport.etapes[0],solide=creation.rapport.controles[0].objets[0];
  assert.deepEqual([bilan.trous,bilan.trianglesAjoutes,bilan.trianglesRetournes,bilan.cavites],[2,20,2,0]);
  assert.deepEqual([solide.triangles,solide.sommets,solide.euler,solide.volumeSigneMm3],[44,24,2,19632]);
  assert.deepEqual(fichier('avant.galbescene'),fichier('simulation.galbescene'));
  assert.deepEqual(fichier('avant.galbescene'),fichier('annule.galbescene'));
  assert.deepEqual(fichier('copie.galbescene'),fichier('retabli.galbescene'));
  const scene=JSON.parse(fichier('copie.galbescene'));
  assert.deepEqual(scene.objets.map(o=>o.visible),[false,true]);
  const source=JSON.parse(fichier('avant.galbescene'));
  const base=(s,o)=>s.bases?s.bases[o.base]:o.base;
  assert.deepEqual(base(scene,scene.objets[0]),base(source,source.objets[0]));
  const idem=bis.rapport.etapes[0];
  assert.deepEqual([idem.trous,idem.trianglesAjoutes,idem.trianglesRetournes],[0,0,0]);
  const [assemblage,glb]=session([[0,cassette,[verifier]],[1,exporter('Cassette.glb')]]);
  assert(assemblage.ok&&glb.ok);
  assert.equal(fichier('Cassette.glb').subarray(0,4).toString(),'glTF');
  console.log('Cassette OK, deux bouchons, deux faces retournées, 19 632 mm³, simulation, refus et historique.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
