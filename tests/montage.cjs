'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {join, resolve} = require('node:path');
const {tmpdir} = require('node:os');
const {spawnSync} = require('node:child_process');

const agent = process.env.GALBE_AGENT || resolve(__dirname, '../dist/galbe-agent.cjs');
const rendu = process.env.GALBE_RENDU || resolve(__dirname, '../dist/galbe-rendu.cjs');
const tmp = fs.mkdtempSync(join(tmpdir(), 'galbe-montage-'));
const dossier = join(tmp, 'projet');
const manifeste = join(dossier, 'Film.galbemontage');
const film = nom => join(dossier, nom + '.avi');

function cli(outil, args, succes = true) {
  const r = spawnSync(process.execPath, [outil, ...args], {cwd: tmp, encoding: 'utf8', timeout: 60000});
  assert.ifError(r.error);
  assert.equal(r.status, succes ? 0 : 1, r.stderr || r.stdout);
  const bilan = JSON.parse(r.stdout);
  assert.equal(bilan.ok, succes);
  if (!succes) assert.equal(typeof bilan.erreur, 'string');
  return bilan;
}

// Le son mono tient dans une image à 12 i/s. Chaque échantillon porte son indice.
function wav() {
  const n = 4000, b = Buffer.alloc(44 + 2*n);
  b.write('RIFF', 0); b.writeUInt32LE(b.length - 8, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(48000, 24); b.writeUInt32LE(96000, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(2*n, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(1000+i, 44+2*i);
  return b;
}

function monter(document, nom, succes = true) {
  fs.writeFileSync(manifeste, JSON.stringify(document));
  const avant = fs.readdirSync(dossier).sort();
  const bilan = cli(rendu, [manifeste, '--sortie', film(nom)], succes);
  if (!succes) assert.deepEqual(fs.readdirSync(dossier).sort(), avant, 'Sortie ou temporaire après refus');
  return bilan;
}

const marque = {rgb: [255,0,0], largeur: 5, points: [{objet: 3, sommet: 0}]};
// À la clé de 1 s, le poignet d’Orion atteint [35,0,36]. Son sommet axial est à +5 mm sur Y.
const temoin = {...marque, opacite: 0, points: [[35,5,36]]};
const orion = {source: 'Orion.galbescene', debut: 1, images: 3, vue: 'iso', traits: [marque, temoin]};
const embleme = {source: 'Embleme.galbescene', images: 2};
const sinus = {debut: 0, duree: .2, gain: .3, onde: 'sinus', frequence: 440};
const voix = {debut: .25, duree: 1/12, gain: 1, attaque: 0, relache: 0, source: 'Son.wav'};
const projet = {largeur: 96, fps: 12, echantillons: 1, plans: [orion, embleme], pistes: [sinus, voix]};

try {
  fs.mkdirSync(dossier);
  for (const nom of ['Orion', 'Embleme']) {
    cli(agent, ['--requete', resolve(__dirname, '../examples', nom+'.json'),
      '--sortie', join(dossier, nom+'.galbescene')]);
  }
  fs.writeFileSync(join(dossier, 'Son.wav'), wav());

  const bilan = monter(projet, 'Film');
  const avi = fs.readFileSync(film('Film'));
  assert.deepEqual([bilan.largeur, bilan.hauteur, bilan.fps, bilan.images, bilan.octets, bilan.echantillonsAudio],
    [96,72,12,5,avi.length,20000]);
  assert.deepEqual(bilan.plans.map(p => p.images), [3,2]);
  const suivi = bilan.plans[0].suivi;
  assert.equal(suivi.length, 3);
  const points = suivi.map(traits => {
    assert.equal(traits.length, 2);
    const p = traits[0].points[0];
    assert(p.visible && p.dansCadre && Number.isFinite(p.x) && Number.isFinite(p.y));
    return p;
  });
  const fixe = suivi[0][1].points[0];
  assert(Math.hypot(points[0].x-fixe.x, points[0].y-fixe.y) < .001, 'Projection à la clé source de 1 s');
  assert(Math.hypot(points[2].x-points[0].x, points[2].y-points[0].y) > .1, 'Suivi du poignet animé');
  assert.deepEqual(bilan.plans[1].suivi, [[],[]]);

  assert.equal(avi.toString('ascii', 0, 4), 'RIFF');
  assert.equal(avi.toString('ascii', 8, 12), 'AVI ');
  const movi = avi.indexOf('movi');
  assert(movi >= 12);
  let position = movi + 4;
  for (let i = 0; i < 5; i++) {
    assert.equal(avi.toString('ascii', position, position+4), '00db');
    const taille = avi.readUInt32LE(position+4);
    if (i < points.length) {
      const {x,y} = points[i];
      const pixel = position+8 + 3*(96*(71-Math.floor(y)) + Math.floor(x));
      assert.deepEqual([...avi.subarray(pixel, pixel+3)], [0,0,255], 'Marque rouge au sommet projeté');
    }
    position += 8 + taille + (taille % 2);
    assert.equal(avi.toString('ascii', position, position+4), '01wb');
    const tailleSon = avi.readUInt32LE(position+4);
    assert.equal(tailleSon, 16000);
    const pcm = avi.subarray(position+8, position+8+tailleSon);
    if (i === 0) assert(pcm.some(v => v !== 0), 'Synthèse audible');
    if (i === 3) for (let j = 0; j < 4000; j++) {
      assert.equal(pcm.readInt16LE(4*j), 1000+j);
      assert.equal(pcm.readInt16LE(4*j+2), 1000+j);
    }
    if (i === 4) assert(pcm.every(v => v === 0), 'Silence après la fin des pistes');
    position += 8 + tailleSon;
  }
  const reprise = monter(projet, 'Reprise');
  assert.deepEqual(reprise.plans, bilan.plans);
  assert(avi.equals(fs.readFileSync(film('Reprise'))), 'Rendu déterministe');
  monter(projet, 'Film', false);
  assert(avi.equals(fs.readFileSync(film('Film'))), 'Film initial intact');

  const court = {largeur: 96, fps: 12, echantillons: 1, plans: [{source: orion.source, images: 1}]};
  const refuserPlan = plan => monter({...court, plans: [{...court.plans[0], ...plan}]}, 'Refus', false);
  fs.symlinkSync(orion.source, join(dossier, 'Lien.galbescene'));
  fs.symlinkSync(voix.source, join(dossier, 'Lien.wav'));
  fs.linkSync(join(dossier, orion.source), join(tmp, orion.source));
  for (const source of [join(dossier, orion.source), '../'+orion.source, './'+orion.source, 'Lien.galbescene'])
    refuserPlan({source});
  for (const source of ['Lien.wav', './'+voix.source])
    monter({...projet, pistes: [{...voix, source}]}, 'Refus', false);
  refuserPlan({images: 121});
  monter({...court, plans: [60,61].map(images => ({source: orion.source, images}))}, 'Refus', false);
  refuserPlan({traits: Array(33).fill(marque)});
  monter({...court, plans: [court.plans[0], {...embleme, traits: [
    {...marque, points: [{objet: 1, sommet: 999999}]}]}]}, 'Refus', false);
  assert(!fs.existsSync(film('Refus')));
  console.log('Montage CLI vérifié : Orion et Emblème, suivi, AVI sonorisé reproductible et refus sans résidu.');
} finally {
  fs.rmSync(tmp, {recursive: true, force: true});
}
