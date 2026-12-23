'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const agent = process.env.GALBE_AGENT || path.resolve(__dirname, '../dist/galbe-agent.cjs');
const pince = require('../examples/Pince.json');
const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'galbe-recadrer-'));
const temps = [0, .75, 1.5, 2, 2.5, 3.25, 4];
const etape = {action: 'cadrerCamera', largeur: 640, margePx: 24, temps};
const construire = (...etapes) => ({action: 'construire', etapes});
const exporter = nom => ({action: 'exporter', nom});
const mesurer = (t, margePx) => ({action: 'mesurerCadrage', largeur: 640, temps: t, margePx});
const lire = nom => fs.readFileSync(path.join(dossier, nom));
function session(source, lignes) {
  const input = lignes.map(([requete, revision, controles], id) => JSON.stringify({id, requete, revision, controles})).join('\n') + '\n';
  const sortie = execFileSync(process.execPath, [agent, '--session', ...(source ? [source] : []), '--dossier', dossier],
    {cwd: dossier, input, encoding: 'utf8'});
  const reponses = sortie.trim().split('\n').map(ligne => JSON.parse(ligne));
  assert.deepEqual(reponses.map(r => r.id), lignes.map((_, i) => i));
  return reponses;
}
function succes(r, revision) {
  assert.equal(r.ok, true, r.erreur);
  assert.equal(r.revision, revision);
  return r.rapport;
}
function proche(a, b, tolerance) {
  assert(Math.abs(a - b) <= tolerance, `${a} diffère de ${b} de plus de ${tolerance}`);
}
function marge(mesure, ids) {
  return Math.min(...mesure.objets.filter(o => !ids || ids.includes(o.id)).map(o => {
    assert.equal(o.derriere, 0);
    const {min, max} = o.bornesPx;
    return Math.min(...min, mesure.largeur - max[0], mesure.hauteur - max[1]);
  }));
}
try {
  const controles = temps.map(t => mesurer(t, 24));
  const requete = construire(etape);
  const [debut, sauvegarde, simulation, apresSimulation, refus, apresRefus, application, glb, annulation, restauree] = session(null, [
    [pince, 0], [exporter('avant.galbescene'), 1],
    [{...requete, action: 'simuler', operation: 'construire'}, 1, controles], [exporter('simulee.galbescene'), 1],
    [requete, 1, [mesurer(0, 241)]], [exporter('refusee.galbescene'), 1],
    [requete, 1, controles], [exporter('cadree.glb'), 2], [{action: 'annuler'}, 2], [exporter('restauree.galbescene'), 3]
  ]);
  succes(debut, 1); succes(sauvegarde, 1); succes(apresSimulation, 1); succes(apresRefus, 1);
  assert.equal(refus.ok, false); assert.equal(refus.revision, 1); assert.match(refus.erreur, /marge/i);
  succes(glb, 2); succes(annulation, 3); succes(restauree, 3);
  for (const nom of ['simulee', 'refusee', 'restauree']) assert.deepEqual(lire(nom + '.galbescene'), lire('avant.galbescene'));
  const prevu = succes(simulation, 1), obtenu = succes(application, 2);
  assert.equal(prevu.applique, false); assert.equal(obtenu.applique, true);
  assert.deepEqual(prevu.etapes, obtenu.etapes); assert.deepEqual(prevu.controles, obtenu.controles);
  const [cadre] = obtenu.etapes;
  const poses = obtenu.controles;
  assert.equal(cadre.camera.nom, 'Transfert'); assert.deepEqual(cadre.temps, temps);
  assert.equal(cadre.largeur, 640); assert.equal(cadre.hauteur, 480); assert.equal(cadre.margePx, 24);
  assert.deepEqual(cadre.objets, poses[0].objets.map(o => o.id));
  assert(Number.isSafeInteger(cadre.sommets) && cadre.sommets > 0); assert(Number.isFinite(cadre.reculMm));
  assert.deepEqual(poses.map(p => p.temps), temps);
  proche(cadre.margeObtenuePx, Math.min(...poses.map(p => marge(p))), 1e-6);
  proche(cadre.margeObtenuePx, 24.01, 1e-6);

  const ancienneCamera = JSON.parse(lire('avant.galbescene')).plateau.camera;
  function direction(camera) {
    const axe = camera.cible.map((v, i) => v - camera.position[i]);
    const norme = Math.hypot(...axe);
    return axe.map(v => v / norme);
  }
  const axe = direction(ancienneCamera);
  direction(cadre.camera).forEach((v, i) => proche(v, axe[i], 1e-10));
  for (const k of ['roulis', 'focale', 'capteur', 'nom']) assert.equal(cadre.camera[k], ancienneCamera[k]);

  const toleranceGLB = .05; // Les positions GLB sont en float32 et les pilotes exportés en pistes linéaires.
  const reprise = session('cadree.glb', temps.map(t => [mesurer(t, 24 - toleranceGLB), 0]));
  let ecartGLB = 0;
  reprise.forEach((r, i) => {
    const pose = succes(r, 0);
    assert.equal(pose.camera, cadre.camera.nom); assert.equal(pose.temps, temps[i]);
    assert.deepEqual(pose.objets.map(o => o.nom), poses[i].objets.map(o => o.nom));
    for (const [j, objet] of pose.objets.entries()) {
      for (const bord of ['min', 'max']) for (const axe of [0, 1]) {
        ecartGLB = Math.max(ecartGLB, Math.abs(objet.bornesPx[bord][axe] - poses[i].objets[j].bornesPx[bord][axe]));
      }
    }
  });
  assert(ecartGLB <= toleranceGLB, `${ecartGLB} px > ${toleranceGLB} px`);

  // Cube de 30 mm vu du dessus. Sa face avant doit remplir la hauteur à la garde de 0,01 px près.
  const camera = {nom: 'Dessus', position: [0, 0, 300], cible: [0, 0, 0], focale: 36, capteur: 36, roulis: 0};
  const cube = {action: 'ajouter', forme: 'cube'};
  const selection = {action: 'cadrerCamera', largeur: 640, objets: [1], temps: 2};
  const [initiale, selectionnee, sortie, vue] = session(null, [
    [construire(cube, cube, {action: 'regler', objet: 2, p: [200, 0, 0]}, {action: 'plateau', plateau: {camera}}), 0],
    [construire(selection), 1], [exporter('selection.galbescene'), 2], [mesurer(2), 2]
  ]);
  succes(initiale, 1); succes(sortie, 2);
  const [choix] = succes(selectionnee, 2).etapes;
  const vueChoisie = succes(vue, 2);
  assert.equal(choix.margePx, 0); assert.deepEqual(choix.temps, [2]); assert.deepEqual(choix.objets, [1]);
  assert.equal(choix.sommets, 8);
  proche(marge(vueChoisie, [1]), .01, 1e-6); assert(vueChoisie.objets.find(o => o.id === 2).horsCadre > 0);
  const cameraSauvee = JSON.parse(lire('selection.galbescene')).plateau.camera;
  assert.deepEqual(choix.camera, cameraSauvee);
  const hauteurCamera = 15 + 15 * 640 / (240 - .01);
  proche(cameraSauvee.position[2], hauteurCamera, 1e-6);
  proche(choix.reculMm, hauteurCamera - 300, 1e-6);
  for (const k of ['nom', 'focale', 'capteur', 'roulis']) assert.equal(cameraSauvee[k], camera[k]);
  for (const axe of [0, 1]) {proche(cameraSauvee.position[axe], 0, 1e-8); proche(cameraSauvee.cible[axe], 0, 1e-8)}
  assert(cameraSauvee.cible[2] < cameraSauvee.position[2]);

  const invalides = [{largeur: undefined}, {largeur: 15}, {largeur: 4097}, {largeur: 32.5}, {margePx: -1}, {margePx: 240},
    {temps: []}, {temps: [0, 0]}, {temps: [1, 0]}, {temps: -1}, {temps: 10.1}, {temps: Array.from({length: 62}, (_, i) => i / 10)},
    {objets: []}, {objets: [1, 1]}, {objets: ['1']}, {objets: [999]}, {objets: [2]}, {inconnu: 1}];
  const essais = invalides.map(champs => [construire({action: 'regler', objet: 2, visible: false}, {...selection, ...champs}), 0]);
  const resultats = session('selection.galbescene', [...essais, [{action: 'etat'}, 0], [exporter('intacte.galbescene'), 0]]);
  for (const r of resultats.slice(0, -2)) {assert.equal(r.ok, false, JSON.stringify(invalides[r.id])); assert.equal(r.revision, 0)}
  assert.equal(succes(resultats.at(-2), 0).annuler, false); succes(resultats.at(-1), 0);
  assert.deepEqual(lire('intacte.galbescene'), lire('selection.galbescene'));
  console.log(`Recadrage Pince vérifié à ${temps.length} instants, écart GLB maximal ${ecartGLB.toFixed(5)} px (tolérance ${toleranceGLB} px).`);
} finally {fs.rmSync(dossier, {recursive: true, force: true})}
