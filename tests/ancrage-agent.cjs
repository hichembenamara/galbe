'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const cli = path.resolve(process.env.GALBE_AGENT || path.join(__dirname, '../dist/galbe-agent.cjs'));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'galbe-ancrage-'));
function session(messages, scene) {
  const args = ['--session', ...(scene ? [scene] : []), '--dossier', dir];
  const input = messages.map((m,id) => JSON.stringify({id,...m})).join('\n')+'\n';
  const r = spawnSync(process.execPath,[cli,...args],{cwd:dir,input,encoding:'utf8'});
  if (r.error) throw r.error;
  assert.equal(r.status,0,r.stderr || r.stdout);
  const reponses = r.stdout.trim().split('\n').map(l => JSON.parse(l));
  assert.deepEqual(reponses.map(r => r.id), messages.map((_,i) => i));
  return reponses;
}
function succes(r,revision) {
  assert.equal(r.ok,true,r.erreur);
  assert.equal(r.revision,revision);
  return r.rapport;
}
function refus(r,motif) {
  assert.equal(r.ok,false);
  assert.equal(r.revision,0);
  assert.match(r.erreur,motif);
}
function proche(a,b,epsilon) {
  assert(Math.abs(a-b)<=epsilon,a+' attendu '+b+' ± '+epsilon);
}
const exporter = nom => ({action:'exporter',nom});
try {
  const recette = require('../examples/Palpeur.json');
  const suivi = recette.etapes.find(e => e.action==='suivreFace');
  const [creation,exportation] = session([{revision:0,requete:recette},
    {revision:1,requete:exporter('Palpeur.glb')}]);
  succes(creation,1);
  succes(exportation,1);
  const fichier = path.join(dir,'Palpeur.glb');
  const inspection = succes(session([{requete:{action:'inspecter'}}],fichier)[0],0);
  function identifiant(nom) {
    const trouves = inspection.objets.filter(o => o.nom===nom);
    assert.equal(trouves.length,1,nom);
    return trouves[0].id;
  }
  const mesure = {...suivi,action:'mesurerAncrage',objet:identifiant('Capteur · bride'),
    cible:identifiant('Bras · platine'),toleranceMm:.01,toleranceDeg:.001};
  const triangle = succes(session([{requete:{action:'inspecter',objet:mesure.objet,mode:'faces',
    debut:mesure.face,limite:1}}],fichier)[0],0).elements[0];
  const edition = {action:'deplacer',objet:mesure.objet,mode:'sommets',indices:triangle.sommets,
    attendu:3,delta:[0,0,2]};
  const [avant,lecture,mm,degres,transaction,apres,etat] = session([
    {revision:0,requete:exporter('avant.glb')},{requete:mesure},
    {requete:{...mesure,toleranceMm:.001}},{requete:{...mesure,torsion:170}},
    {revision:0,requete:edition,controles:[mesure]},
    {revision:0,requete:exporter('apres.glb')},{requete:{action:'etat'}}
  ],fichier);
  succes(avant,0);
  const rapport = succes(lecture,0);
  assert.equal(rapport.controles,121);
  // Valeur obtenue par le décodeur glTF indépendant de suivi-face-glb.cjs.
  proche(rapport.deriveMaxMm,.00792,.0001);
  proche(rapport.jeuMinMm,.12,.00001);
  proche(rapport.jeuMaxMm,.12,.00001);
  proche(rapport.angleMaxDeg,0,.001);
  proche(rapport.pireAngle.erreurTorsionDeg,0,.001);
  refus(mm,/dérive.*mm/i);
  refus(degres,/orientation.*°/i);
  refus(transaction,/dérive.*mm/i);
  succes(apres,0);
  assert.equal(succes(etat,0).annuler,false);
  assert(fs.readFileSync(path.join(dir,'avant.glb')).equals(fs.readFileSync(path.join(dir,'apres.glb'))));

  // L’ancre distante décrit un arc, alors que la bride interpole ses deux poses par une corde.
  const bras = {objet:2,face:0,cible:1,faceCible:2,duree:1,fps:1};
  const cube = nom => ({action:'ajouter',forme:'cube',nom});
  const cle = (t,z) => ({t,p:[0,0,0],r:[0,0,z],s:[1,1,1]});
  const [montage,ecart] = session([{revision:0,requete:{action:'construire',etapes:[
    cube('Cible'),cube('Bride'),cube('Pivot'),{action:'regler',objet:1,parent:3,p:[1000,0,0]},
    {action:'regler',objet:3,cles:[cle(0,0),cle(1,90)]},
    {...bras,action:'suivreFace',toleranceMm:500}]}},
    {requete:{...bras,action:'mesurerAncrage'}}]);
  succes(montage,1);
  const grandBras = succes(ecart,1);
  assert(grandBras.controles>=3);
  assert.equal(grandBras.pireDerive.temps,.5);
  assert(grandBras.deriveMaxMm>280 && grandBras.deriveMaxMm<310);
  console.log('Palpeur GLB, 121 instants, dérive '+rapport.deriveMaxMm.toFixed(5)+
    ' mm. Seuils et transaction vérifiés. Bras de levier à mi-pas '+grandBras.deriveMaxMm.toFixed(2)+' mm.');
} finally {
  fs.rmSync(dir,{recursive:true,force:true});
}
