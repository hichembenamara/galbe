'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const dossier=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-capteurs-'));
const agent=path.resolve(process.env.GALBE_AGENT||__dirname+'/../dist/galbe-agent.cjs');
const lire=nom=>fs.readFileSync(path.join(dossier,nom));
const exemple=nom=>JSON.parse(fs.readFileSync(path.join(__dirname,'../examples',nom+'.json')));
function session(lignes){
  const input=lignes.map(([revision,requete],id)=>JSON.stringify({id,revision,requete})).join('\n')+'\n';
  const ret=execFileSync(process.execPath,[agent,'--session','--dossier',dossier],
    {input,encoding:'utf8',cwd:dossier,maxBuffer:4e6}).trim().split('\n').map(JSON.parse);
  assert.equal(ret.length,lignes.length);
  return ret;
}
const construire=(...etapes)=>({action:'construire',etapes}),exporter=nom=>({action:'exporter',nom});
try{
  const suivi={duree:1.2,cadence:30,toleranceMm:.001,maxEcartMm:1};
  const fibres={action:'garnir',type:'fibres',objet:1,nombre:220,graine:52,longueur:3,suivi};
  const invalides=[
    [undefined,/suivi/],[null,/objet/],[{cadence:0},/cadence/],[{cadence:31},/cadence/],[{duree:11},/durée/],
    [{duree:0},/durée/],[{toleranceMm:-1},/tolérance/],[{maxAngleDeg:0},/inconnu/],
    [{maxEcartMm:0},/Écart/],[{duree:1,cadence:12,toleranceMm:.00001},/Dérive/]
  ];
  const avant=exporter('avant.galbescene');
  const r=session([[0,exemple('Voile')],[1,avant],...invalides.map(([change])=>
    [1,construire({...fibres,suivi:change==null?change:{...suivi,...change}})]),
    [1,{action:'simuler',operation:'construire',etapes:[fibres]}],[1,exporter('simulation.galbescene')],
    [1,construire(fibres)],[2,exporter('velours.glb')],[2,{action:'annuler'}],[3,exporter('annule.galbescene')]]);
  for(const [i,l] of r.entries()){
    if(i>=2&&i<2+invalides.length){
      assert.equal(l.ok,false);assert.equal(l.revision,1);assert.match(l.erreur,invalides[i-2][1]);
    }else assert(l.ok,l.erreur);
  }
  for(const f of ['simulation','annule'])assert.deepEqual(lire(f+'.galbescene'),lire(avant.nom));
  const bilan=r.at(-4).rapport.etapes[0];
  assert.deepEqual(bilan,r.at(-6).rapport.etapes[0]);
  assert.equal(bilan.suivi.controles,73);assert.equal(bilan.suivi.formes,8);
  assert(bilan.suivi.deriveMm<1e-10&&bilan.suivi.ecartMm<1);
  const glb=lire('velours.glb'),doc=JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12)));
  assert.equal(doc.meshes.at(-1).primitives[0].targets.length,8);
  const lot=exemple('Capteurs'),suivre=lot.etapes[4],refus=maxAngleDeg=>construire(...lot.etapes.slice(0,4),
    {...suivre,suivi:{...suivre.suivi,maxAngleDeg}});
  const main=session([[0,exemple('Geste')],[1,refus(.0001)],[1,lot],[2,exporter('capteurs.galbescene')]]);
  assert.match(main[1].erreur,/Rotation/);assert.equal(main[1].revision,1);
  assert(main[2].ok,main[2].erreur);
  const rep=main[2].rapport.etapes[4];
  assert.equal(rep.apercu.length,29);assert.equal(rep.suivi.controles,145);
  assert(rep.suivi.deriveMm<.11&&rep.suivi.angleDeg<.14);
  const s=JSON.parse(lire('capteurs.galbescene'));
  assert.equal(s.bases.length,2);assert.equal(s.objets.length,31);
  assert(s.objets.slice(2).every(o=>o.parent===1&&o.mouvement.actions[0].pistes.length===6));
  console.log('Suivi de surface OK',bilan.suivi,rep.suivi);
}finally{fs.rmSync(dossier,{recursive:true,force:true})}
