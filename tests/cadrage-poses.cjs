'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {tmpdir} = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {inflateSync} = require('node:zlib');
const geste = require('../examples/Geste.json');
const agent = process.env.GALBE_AGENT || path.resolve(__dirname, '../dist/galbe-agent.cjs');
const dossier = fs.mkdtempSync(path.join(tmpdir(), 'galbe-cadrage-poses-'));
const temps = [0, .55, 1.15, 1.8, 2.4];
const largeur = 640, margePx = 24, largeurPNG = 160, hauteurPNG = 120;

function bordsAlpha(nom) {
  const png = fs.readFileSync(path.join(dossier, nom)), blocs = [];
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20), png[24], png[25]], [largeurPNG, hauteurPNG, 8, 6]);
  for (let i = 8; i < png.length;) {
    const n = png.readUInt32BE(i);
    if (png.toString('ascii', i + 4, i + 8) === 'IDAT') blocs.push(png.subarray(i + 8, i + 8 + n));
    i += n + 12;
  }
  const pixels = inflateSync(Buffer.concat(blocs)), pas = 1 + 4 * largeurPNG;
  assert.equal(pixels.length, hauteurPNG * pas);
  const bords = [largeurPNG, hauteurPNG, 0, 0];
  let couverts = 0;
  for (let y = 0; y < hauteurPNG; y++) {
    assert.equal(pixels[y * pas], 0);
    for (let x = 0; x < largeurPNG; x++) {
      if (!pixels[y * pas + 4 * x + 4]) continue;
      bords[0] = Math.min(bords[0], x); bords[1] = Math.min(bords[1], y);
      bords[2] = Math.max(bords[2], x + 1); bords[3] = Math.max(bords[3], y + 1);
      couverts++;
    }
  }
  assert(couverts > 100, 'Silhouette de la main absente ou trop petite');
  return bords;
}

try {
  const camera = {nom: 'Doigts', position: [150, 290, 45], cible: [150, 0, 45], focale: 45, capteur: 36, roulis: 0};
  const plateau = {action: 'plateau', plateau: {camera, environnement: {rgb: [200, 200, 200], intensite: 1, sol: false}}};
  const recette = {...geste, vue: {...geste.vue, fond: 'transparent'}, etapes: [...geste.etapes, plateau]};
  const mesurer = t => ({action: 'mesurerCadrage', largeur, temps: t});
  const cadre = {action: 'cadrerCamera', largeur, margePx, temps};
  const mouvement = t => ({action: 'mesurerMouvement', objet: 1, temps: t, sommets: [13099]});
  const lots = [
    [recette],
    [mesurer(0), mouvement(0), mouvement(1.15), {action: 'construire', etapes: [cadre]}],
    [...temps.map(t => ({...mesurer(t), margePx})),
      ...temps.map((t, i) => ({action: 'rendre', nom: i + '.png', largeur: largeurPNG, temps: t, echantillons: 4, vue: 'camera'}))]
  ];
  const demandes = lots.flatMap((lot, revision) => lot.map(requete => ({revision, requete})));
  const input = demandes.map((q, id) => JSON.stringify({...q, id})).join('\n') + '\n';
  const sortie = execFileSync(process.execPath, [agent, '--session', '--dossier', dossier], {cwd: dossier, input, encoding: 'utf8', timeout: 90000});
  const rapports = sortie.trim().split('\n').map((ligne, i) => {
    const r = JSON.parse(ligne);
    assert.equal(r.id, i); assert(r.ok, r.erreur);
    return r.rapport;
  });
  assert.equal(rapports.length, demandes.length);
  const [creation, avant, repos, flexion, ajustement, ...poses] = rapports;
  assert(avant.objets[0].horsCadre > 0);
  assert.equal(repos.canaux.formes[0], 0); assert(flexion.canaux.formes[0] > .95);
  assert.notDeepEqual(flexion.canaux.os, repos.canaux.os);
  const bilan = ajustement.etapes[0];
  assert.deepEqual(bilan.temps, temps);
  assert.equal(bilan.sommets, temps.length * creation.sommets);
  const echelle = largeurPNG / largeur;
  const silhouettes = [];
  let ecartMax = 0, margeRendue = Infinity, margeMesuree = Infinity;
  for (const [i, t] of temps.entries()) {
    const mesure = poses[i], image = poses[i + temps.length];
    assert.deepEqual([mesure.temps, image.temps, image.vue], [t, t, 'camera']);
    const {min, max} = mesure.objets[0].bornesPx;
    margeMesuree = Math.min(margeMesuree, ...min, largeur - max[0], mesure.hauteur - max[1]);
    const bords = bordsAlpha(image.sortie);
    silhouettes.push(bords);
    margeRendue = Math.min(margeRendue, bords[0], bords[1], largeurPNG - bords[2], hauteurPNG - bords[3]);
    const attendus = [...min, ...max].map(v => v * echelle);
    ecartMax = Math.max(ecartMax, ...bords.map((v, j) => Math.abs(v - attendus[j])));
  }
  const variation = Math.max(...silhouettes.flatMap(bords => bords.map((v, j) => Math.abs(v - silhouettes[0][j]))));
  assert(variation > 10, 'Le contour rendu doit suivre la flexion des doigts');
  assert(Math.abs(margeMesuree - bilan.margeObtenuePx) < 1e-6);
  assert(margeRendue >= margePx * echelle, 'Marge insuffisante sur le PNG');
  assert(ecartMax <= 1.5, 'Écart des bords de la silhouette : ' + ecartMax + ' px');
  console.log(`Geste, ${temps.length} poses, ${bilan.sommets} sommets projetés, marges ${margeMesuree.toFixed(2)} px à 640 et ${margeRendue} px à 160, écart maximal des bords ${ecartMax.toFixed(2)} px, déplacement du contour ${variation} px.`);
} finally {fs.rmSync(dossier, {recursive: true, force: true})}
