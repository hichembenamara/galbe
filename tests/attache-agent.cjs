'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const cli = path.resolve(process.env.GALBE_AGENT || path.join(__dirname, '../dist/galbe-agent.cjs'));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'galbe-attache-'));
const lire = nom => fs.readFileSync(path.join(dir,nom),'utf8');
const construire = (...etapes) => ({action:'construire',etapes});
const exporter = (nom,temps) => ({action:'exporter',nom,temps});
const cube = nom => ({action:'ajouter',forme:'cube',nom});
const cle = (t,p,z) => ({t,p,r:[0,0,z],s:[1,1,1]});
const montage = [cube('Cible'),cube('Source'),cube('Pivot'),
  {action:'regler',objet:1,parent:3,p:[18,-7,4],r:[18,0,9]},
  {action:'regler',objet:3,cles:[cle(0,[3,4,0],0),cle(1,[14,-8,2],74)]}];
const lien = {action:'attacherFace',objet:2,face:0,cible:1,faceCible:2,coin:1,coinCible:2,
  poids:[.2,.3,.5],poidsCible:[.5,.4,.1],jeuMm:-.2,torsion:17,duree:1,fps:30,toleranceMm:.1};
const temps = 13/60;
function lancer(args,input) {
  const r = spawnSync(process.execPath,[cli,...args],{cwd:dir,input,encoding:'utf8',timeout:30000});
  assert.ifError(r.error);
  assert.equal(r.status,0,r.stderr || r.stdout);
  return r.stdout.trim().split('\n').map(JSON.parse);
}
function session(lignes,scene) {
  const input = lignes.map(([revision,requete],id) => JSON.stringify({id,revision,requete})).join('\n')+'\n';
  const rapports = lancer(['--session',...(scene?[scene]:[]),'--dossier','.'],input);
  assert.equal(rapports.length,lignes.length);
  for(const [id,[,,apres]] of lignes.entries()) {
    const r = rapports[id];
    assert.equal(r.id,id);
    assert.equal(r.ok,apres!==false,r.erreur || JSON.stringify(r));
    assert.equal(r.revision,apres===false ? lignes[id][0] : apres);
  }
  return rapports;
}
function geometrie(nom) {
  const sommets=[], groupes={};
  let groupe;
  for(const ligne of lire(nom).trim().split('\n')) {
    const [type,...champs]=ligne.trim().split(/\s+/);
    if(type==='g') groupe=groupes[champs[0]]=[];
    if(type==='v') sommets.push(champs.map(Number));
    if(type==='f') groupe.push(champs.map(c=>sommets[Number(c.split('/')[0])-1]));
  }
  return groupes;
}
const plus = (a,b) => a.map((v,i)=>v+b[i]);
const moins = (a,b) => a.map((v,i)=>v-b[i]);
const fois = (a,k) => a.map(v=>v*k);
const croix = ([x,y,z],[u,v,w]) => [y*w-z*v,z*u-x*w,x*v-y*u];
const unite = v => fois(v,1/Math.hypot(...v));
function proche(a,b,epsilon) {
  const ecart=Math.hypot(...moins(a,b));
  assert(ecart<=epsilon,'écart '+ecart+' > '+epsilon);
}
function repere(triangle,coin,poids) {
  return {
    ancre:triangle.reduce((p,v,i)=>plus(p,fois(v,poids[i])),[0,0,0]),
    normale:unite(croix(moins(triangle[1],triangle[0]),moins(triangle[2],triangle[0]))),
    tangente:unite(moins(triangle[(coin+1)%3],triangle[coin]))
  };
}
function verifierPose(nom) {
  const {Source_2,Cible_1}=geometrie(nom);
  const a=repere(Source_2[lien.face],lien.coin,lien.poids);
  const b=repere(Cible_1[lien.faceCible],lien.coinCible,lien.poidsCible);
  const angle=lien.torsion*Math.PI/180;
  proche(a.ancre,plus(b.ancre,fois(b.normale,lien.jeuMm)),1e-8);
  proche(a.normale,fois(b.normale,-1),1e-8);
  proche(a.tangente,plus(fois(b.tangente,Math.cos(angle)),
    fois(croix(b.normale,b.tangente),Math.sin(angle))),1e-8);
}
try {
  const edition={action:'regler',objet:1,p:[36,2,9]};
  const topologie={action:'regler',objet:1,pile:[{type:'subdiviser',axe:'z',actif:true,valeur:1}]};
  const detacher={action:'detacherFace',objet:2,temps};
  const [refusDuree]=session([
    [0,construire(...montage,{...lien,duree:undefined}),false],
    [0,construire(...montage,lien),1],
    [1,construire({action:'contraindre',objet:1,source:2,canal:'p'}),false],
    [1,construire({action:'contraindre',objet:2,source:1,canal:'r'}),false],
    [1,construire({action:'aligner',objet:1,face:2,cible:2,faceCible:0}),false],
    [1,exporter('depart.obj',0),1],[1,exporter('avant.obj',temps),1],[1,exporter('fin.obj',1),1],
    [1,construire(edition),2],[2,exporter('modifie.obj',temps),2],[2,exporter('lien.galbescene'),2],
    [2,construire({...edition,p:[100,0,0]},topologie),false],[2,exporter('intact.galbescene'),2],
    [2,construire(detacher),3],[3,exporter('libre.galbescene'),3],
    [3,exporter('libre.obj',1),3],[3,{action:'annuler'},4],[4,exporter('annule.obj',1),4],
    [4,exporter('cuit.glb'),4],[4,exporter('apres-glb.galbescene'),4]
  ]);
  assert.match(refusDuree.erreur,/durée|duree/i);
  for(const nom of ['depart.obj','avant.obj','fin.obj','modifie.obj','annule.obj']) verifierPose(nom);
  assert.notDeepEqual(geometrie('avant.obj').Source_2,geometrie('modifie.obj').Source_2);
  assert.notDeepEqual(geometrie('depart.obj').Source_2,geometrie('fin.obj').Source_2);
  const scene=JSON.parse(lire('lien.galbescene'));
  assert.equal(scene.galbeScene,18);
  assert.equal(scene.objets.find(o=>o.id===2).attache.cible,1);
  assert.deepEqual(JSON.parse(lire('intact.galbescene')),scene);
  assert.deepEqual(JSON.parse(lire('apres-glb.galbescene')),scene);
  assert(!JSON.parse(lire('libre.galbescene')).objets.find(o=>o.id===2).attache);
  const geometrieModifiee=geometrie('modifie.obj').Source_2;
  for(const [i,face] of geometrie('libre.obj').Source_2.entries())
    face.forEach((v,j)=>proche(v,geometrieModifiee[i][j],1e-8));

  lancer(['lien.galbescene','--temps',String(temps),'--sortie','relu.obj']);
  assert.equal(lire('relu.obj'),lire('modifie.obj'));

  const [{rapport}]=session([[0,{action:'inspecter'},0]],'cuit.glb');
  const id=nom=>rapport.objets.find(o=>o.nom===nom).id;
  const mesure={...lien,action:'mesurerAncrage',objet:id('Source'),cible:id('Cible'),toleranceDeg:.01};
  const [cuisson]=session([[0,mesure,0]],'cuit.glb');
  assert(cuisson.rapport.controles>=61);
  assert(cuisson.rapport.deriveMaxMm>.0001 && cuisson.rapport.deriveMaxMm<=lien.toleranceMm);
  const torsion={type:'torsion',axe:'z',actif:true,valeur:0,cles:[{t:1,valeur:30}]};
  session([[0,construire(cube('Cible'),cube('Source'),{action:'regler',objet:1,pile:[torsion]},lien),1],
    [1,exporter('torsion.obj',temps),1],[1,exporter('torsion.glb'),1]]);
  verifierPose('torsion.obj');
  const [retour]=session([[0,{...lien,action:'mesurerAncrage',toleranceDeg:.1},0]],'torsion.glb');
  assert(retour.rapport.deriveMaxMm<=lien.toleranceMm);
  console.log('Attache V18 relue, ancrage et orientation OBJ au mi-pas, édition, refus atomique, détachement, annulation et cuisson GLB vérifiés.');
} finally {
  fs.rmSync(dir,{recursive:true,force:true});
}
