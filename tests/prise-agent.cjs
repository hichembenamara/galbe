'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const dossier=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-prise-'));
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
  const recette=exemple('Prise'),bibliotheque=exemple('Poses'),prise=bibliotheque[1];
  const lecture={action:'capturerPrise',objet:1,nom:'Opposition',temps:.82};
  const appliquer={action:'appliquerPrise',objet:2,prise,attendu:21,maxMm:.001};
  const debut=recette.etapes.slice(0,3),transfert=recette.etapes[4];
  const r=session([
    [0,exemple('Geste')],[1,lecture],[1,{...lecture,fin:11}],
    [1,construire(...debut,appliquer)],[2,exporter('pose.galbescene')],
    [2,construire(appliquer)],[2,construire({...appliquer,remplacer:true,prise:{...prise,extra:1}})],
    [2,construire({...appliquer,remplacer:true,source:1})],[2,exporter('apres.galbescene')],
    [2,{action:'annuler'}],[3,construire(...debut,{...transfert,maxMm:.001})],
    [3,{...recette,action:'simuler',operation:'construire'}],[3,recette],[4,exporter('prise.glb')]
  ]);
  const echecs=[2,5,6,7,10];
  r.forEach((v,i)=>{
    assert.equal(v.ok,!echecs.includes(i),v.erreur||i);
    assert.equal(v.revision,[1,1,1,2,2,2,2,2,2,3,3,3,4,4][i]);
  });
  assert.equal(bibliotheque.length,3);
  assert.deepEqual(r[1].rapport.prise,prise);
  assert.match(r[5].erreur,/clés existent/);
  assert.match(r[10].erreur,/écart de contact/);
  assert.deepEqual(lire('pose.galbescene'),lire('apres.galbescene'));
  const rapport=r[12].rapport.etapes[4];
  assert.deepEqual(rapport,r[11].rapport.etapes[4]);
  assert.equal(rapport.controles,145);assert.equal(rapport.os,21);
  assert(rapport.ecartMm>.1&&rapport.ecartMm<.13&&rapport.angleDeg<.14);
  assert.equal(rapport.saturations,0);
  assert.equal(lire('prise.glb').subarray(0,4).toString(),'glTF');
  console.log('Bibliothèque, prise, rejeu, simulation et annulation OK',rapport);
}finally{fs.rmSync(dossier,{recursive:true,force:true})}
