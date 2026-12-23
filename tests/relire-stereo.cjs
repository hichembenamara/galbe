'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { tmpdir } = require('node:os');
const { inflateSync } = require('node:zlib');
const { execFileSync } = require('node:child_process');

const largeur = 160, hauteur = 120, focale = 45, capteur = 36;
const fpx = largeur * focale / capteur, entraxe = 8, convergence = 100;
const profondeurs = [75, 100, 200];
const dossier = fs.mkdtempSync(path.join(tmpdir(), 'galbe-relire-stereo-'));
const agent = path.resolve(process.env.GALBE_AGENT || path.join(__dirname, '../dist/galbe-agent.cjs'));
const rendu = path.resolve(process.env.GALBE_RENDU || path.join(__dirname, '../dist/galbe-rendu.cjs'));

function lancer(programme, args, input) {
  execFileSync(process.execPath, [programme, ...args], { cwd: dossier, input, timeout: 30000 });
}

function construire() {
  const etapes = [];
  for (const [i, z] of profondeurs.entries()) {
    // Une bande par profondeur, carrés de 20 px, déplacement de 10 px à la deuxième pose.
    const s = [z / 300, z / 300, 1];
    const cles = [0, .5].map(t => ({
      t, p: [(i - 1 + t) * z / 10, (1 - i) * z * .16, 200 - z], r: [0, 0, 0], s
    }));
    etapes.push({ action: 'ajouter', forme: 'plan' },
      { action: 'regler', objet: i + 1, rgb: [240, 15, 15], cles });
  }
  etapes.push({ action: 'plateau', plateau: {
    camera: { nom: 'Mire', position: [0, 0, 200], cible: [0, 0, 100], focale, capteur, roulis: 0 },
    lumieres: [{ nom: 'Face', type: 'soleil', position: [0, 0, 200], cible: [0, 0, 0],
      rgb: [255, 255, 255], intensite: 400 }],
    environnement: { rgb: [128, 128, 128], intensite: .5, sol: false }
  } });
  lancer(agent, ['--vide', '--sortie', 'a.galbescene'], JSON.stringify({ action: 'construire', etapes }));
}

function lireImages(nom, w, nombre) {
  const png = fs.readFileSync(path.join(dossier, nom)), poses = [];
  assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a');
  for (let p = 8; p < png.length;) {
    const taille = png.readUInt32BE(p), fin = p + 8 + taille;
    assert(fin + 4 <= png.length);
    const type = png.toString('ascii', p + 4, p + 8), d = png.subarray(p + 8, fin);
    if (type === 'IHDR') {
      assert.deepEqual([d.readUInt32BE(0), d.readUInt32BE(4), ...d.subarray(8)], [w, hauteur, 8, 6, 0, 0, 0]);
    }
    if (type === 'acTL') assert.equal(d.readUInt32BE(0), nombre);
    if (type === 'fcTL') {
      assert.deepEqual([4, 8, 12, 16].map(k => d.readUInt32BE(k)), [w, hauteur, 0, 0]);
      poses.push([]);
    }
    if (type === 'IDAT' || type === 'fdAT') {
      if (!poses.length) poses.push([]);
      poses.at(-1).push(type === 'fdAT' ? d.subarray(4) : d);
    }
    p = fin + 4;
  }
  assert.equal(poses.length, nombre);
  return poses.map(blocs => {
    const brut = inflateSync(Buffer.concat(blocs)), pas = 1 + 4 * w;
    assert.equal(brut.length, pas * hauteur);
    for (let y = 0; y < hauteur; y++) assert.equal(brut[y * pas], 0, 'filtre PNG Galbe');
    return brut;
  });
}

function centre(brut, w, oeil, bande) {
  const pas = 4 * w + 1, milieu = hauteur / 2 + (bande - 1) * 32;
  let sx = 0, sy = 0, masse = 0;
  for (let y = milieu - 15; y < milieu + 15; y++) {
    for (let x = 0; x < largeur; x++) {
      const k = y * pas + 1 + 4 * (oeil * largeur + x);
      const rouge = brut[k] - Math.max(brut[k + 1], brut[k + 2]);
      if (rouge <= 30) continue;
      const poids = rouge * brut[k + 3] / 255;
      sx += (x + .5) * poids;
      sy += (y + .5) * poids;
      masse += poids;
    }
  }
  assert(masse > 3000, 'mire rouge absente de la bande ' + bande);
  return [sx / masse, sy / masse];
}

function proche(valeur, reference, tolerance, contexte) {
  assert(Math.abs(valeur - reference) <= tolerance, contexte + ' : ' + valeur + ' px, attendu ' + reference + ' px');
}

try {
  construire();
  const options = ['--vue', 'camera', '--largeur', String(largeur), '--echantillons', '4'];
  const stereo = ['--entraxe', String(entraxe), '--convergence', String(convergence)];
  for (const [nom, nombre, plage] of [['paire.png', 1, []], ['film.apng', 2, ['--debut', '0', '--fin', '1', '--fps', '2']]]) {
    lancer(rendu, ['a.galbescene', '--sortie', nom, ...options, ...stereo, ...plage]);
    const w = 2 * largeur;
    for (const [image, brut] of lireImages(nom, w, nombre).entries()) {
      for (const [i, z] of profondeurs.entries()) {
        const [xg, yg] = centre(brut, w, 0, i), [xd, yd] = centre(brut, w, 1, i);
        const info = nom + ', image ' + image + ', Z=' + z + ' mm';
        proche(xd - xg, fpx * entraxe * (1 / convergence - 1 / z), .65, info + ', disparité');
        proche(yd - yg, 0, .45, info + ', écart vertical');
        proche((xg + xd) / 2, largeur / 2 + 20 * (i - 1) + image * 10, .8, info + ', abscisse');
        proche((yg + yd) / 2, hauteur / 2 + 32 * (i - 1), .8, info + ', ordonnée');
      }
    }
  }
  console.log('Stéréo PNG et deux poses APNG : disparités à 75, 100 et 200 mm, ordre des yeux et alignement vérifiés.');
} finally {
  fs.rmSync(dossier, { recursive: true, force: true });
}
