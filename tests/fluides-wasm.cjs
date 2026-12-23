const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');

const cli = process.argv[2];
assert(cli, 'Usage : node tests/fluides-wasm.cjs ./dist/galbe');
const octets = readFileSync(join(__dirname, '../dist/galbe.wasm'));
const w = new WebAssembly.Instance(new WebAssembly.Module(octets)).exports;
const hauteursVides = w.hauteurs_ptr();
const bassin = [24,120,8,80,3,2000,-20,10,4];
const panache = [32,30,80,0.06,0.01,0,0.85,0.12,17];
const toleranceMm = 1e-9;
let ecartMax = 0;

function bilan() {
  return Array.from(new Float64Array(w.memory.buffer, w.bilan_ptr(), 5));
}

function sortie(format, recette) {
  return execFileSync(cli, [format, ...recette.map(String)], {
    encoding: 'utf8', input: '', timeout: 90000,
  });
}

function comparer(recette, hauteurs) {
  assert.equal(w.err_len(), 0);
  assert.equal(w.err_ptr(), 0);
  const pos = new Float64Array(w.memory.buffer, w.pos_ptr(), w.pos_len());
  const faces = new Uint32Array(w.memory.buffer, w.idx_ptr(), w.idx_len());
  const stats = JSON.parse(sortie('stats', recette));
  assert(stats.sommets > 0 && stats.triangles > 0);
  assert.equal(pos.length, 3 * stats.sommets);
  assert.equal(faces.length, 3 * stats.triangles);
  assert.deepEqual([stats.bords, stats.conflits, stats.degeneres], [0,0,0]);
  const lignes = sortie('obj', recette).trimEnd().split('\n');
  let sommets = 0, triangles = 0;
  for (const ligne of lignes) {
    if (ligne.startsWith('#')) continue;
    const [type, ...valeurs] = ligne.split(/\s+/);
    assert.equal(valeurs.length, 3, ligne);
    if (type === 'v') {
      for (let axe = 0; axe < 3; axe++) {
        const coord = axe === 2 && hauteurs ? hauteurs[sommets] : pos[3 * sommets + axe];
        const ecart = Math.abs(coord - Number(valeurs[axe]));
        assert(ecart <= toleranceMm, `${recette} sommet ${sommets} axe ${axe} : ${ecart} mm`);
        ecartMax = Math.max(ecartMax, ecart);
      }
      sommets++;
    } else {
      assert.equal(type, 'f', ligne);
      for (let k = 0; k < 3; k++) {
        const indice = faces[3 * triangles + k];
        assert(indice < stats.sommets);
        assert.equal(indice + 1, Number(valeurs[k]), `${recette} triangle ${triangles}`);
      }
      triangles++;
    }
  }
  assert.equal(sommets, stats.sommets);
  assert.equal(triangles, stats.triangles);
  return stats;
}

function verifierRefus(ok, motif) {
  assert.equal(ok, 0);
  const message = new TextDecoder().decode(new Uint8Array(w.memory.buffer, w.err_ptr(), w.err_len()));
  assert.match(message, motif);
  assert.deepEqual([w.pos_ptr(), w.pos_len(), w.idx_ptr(), w.idx_len()], [0,0,0,0]);
  assert.deepEqual(bilan(), [0,0,0,0,0]);
  assert.equal(w.hauteurs_ptr(), hauteursVides);
}

assert.equal(w.liquide_calculer(...bassin), 1);
const [initial, final, derive, pic, reserve] = bilan();
const sommetsBassin = w.pos_len() / 3;
const hauteurs = new Float64Array(w.memory.buffer, w.hauteurs_ptr(), bassin[2] * sommetsBassin);
assert(derive >= 0 && derive < 1e-8);
assert.equal(reserve, 0);
assert(Math.abs(initial - 19200) < 1e-8 && Math.abs(final - 21200) < 1e-8);
assert.equal(pic, Math.max(...hauteurs));
for (let pose = 0; pose <= bassin[2]; pose++) {
  const debut = (pose - 1) * sommetsBassin;
  const stats = comparer(['liquide', ...bassin, pose],
    pose === 0 ? null : hauteurs.subarray(debut, debut + sommetsBassin));
  const attendu = initial + 2000 * Math.min(1, pose / 4);
  assert(Math.abs(stats.volumeSigneMm3 - attendu) < 1e-8, `volume pose ${pose}`);
}

verifierRefus(w.fumee_calculer(...panache.slice(0,7), 1000, 17), /vide/);
assert.equal(w.fumee_calculer(...panache), 1);
assert.equal(w.hauteurs_ptr(), hauteursVides);
comparer(['fumee', ...panache]);
const [injectee, restante, pertes, erreur, reserveFumee] = bilan();
assert(injectee > 0 && restante > 0 && pertes > 0);
assert(Math.abs(injectee - restante - pertes) <= erreur && erreur < injectee * 1e-10);
assert.equal(reserveFumee, 0);
verifierRefus(w.liquide_calculer(5, ...bassin.slice(1)), /subdivisions/);
assert.equal(w.liquide_calculer(...bassin), 1);
assert.deepEqual(bilan(), [initial, final, derive, pic, reserve]);
comparer(['liquide', ...bassin, 0]);

console.log(`Neuf poses du liquide et panache en WASM et CLI, indices exacts, écart maximal ${ecartMax} mm.`);
