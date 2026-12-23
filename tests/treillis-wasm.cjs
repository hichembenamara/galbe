const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const test = require('node:test');
const {execFileSync} = require('node:child_process');

const binaire = process.argv[2] || __dirname + '/../dist/galbe';
const wasm = fs.readFileSync(process.env.GALBE_WASM || __dirname + '/../dist/galbe.wasm');
const js = fs.readFileSync(__dirname + '/../portable/moteur.js', 'utf8').replace('/*WASM*/', wasm.toString('base64'));
const {calculerSurface, treillisRattle} = vm.runInThisContext('(()=>{' + js + '\nreturn {calculerSurface, treillisRattle}})()');

function lireObj(texte) {
  const pos = [], faces = [];
  for (const ligne of texte.trim().split('\n')) {
    const [type, ...champs] = ligne.trim().split(/\s+/);
    if (type === 'v') pos.push(...champs.map(Number));
    if (type === 'f') faces.push(...champs.map(c => Number(c.split('/')[0]) - 1));
  }
  return {pos: Float64Array.from(pos), faces: Uint32Array.from(faces)};
}

function cli(format, args, input) {
  return execFileSync(binaire, [format, ...args], {input, encoding: 'utf8', stdio: 'pipe', timeout: 60000});
}

function comparer(args, obj, portable) {
  const natif = lireObj(cli('obj', args, obj));
  assert.deepEqual(portable.faces, natif.faces);
  assert.deepEqual(portable.pos, natif.pos);
  const stats = JSON.parse(cli('stats', args, obj));
  assert.deepEqual([stats.sommets, stats.aretes, stats.triangles, stats.bords, stats.conflits, stats.degeneres, stats.euler],
    [4, 6, 4, 0, 0, 0, 2]);
  assert(stats.volumeSigneMm3 > 0);
}

function refus(args, obj, operation) {
  assert.throws(() => cli('obj', args, obj), e => Number.isInteger(e.status) && e.status > 0);
  assert.throws(operation);
}

const coins = 'v 0 0 0\nv 2 0 0\nv 0 2 0\nv 0 0 2\n';
const tetra = coins + 'f 1 3 2\nf 1 2 4\nf 1 4 3\nf 2 3 4\n';
const base = lireObj(tetra);

test('enveloppe coplanaire refusée puis enveloppe de points sans faces', () => {
  const plat = 'v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\n';
  const enveloppe = obj => calculerSurface(lireObj(obj), null, 'enveloppe');
  refus(['enveloppe'], plat, () => enveloppe(plat));
  const nuage = coins + 'v 0.25 0.25 0.25\nv 0.5 0.25 0.125\n';
  const sortie = enveloppe(nuage);
  comparer(['enveloppe'], nuage, sortie);
  const points = [];
  for (let i = 0; i < sortie.pos.length; i += 3) points.push(sortie.pos.slice(i, i + 3).join(' '));
  assert.deepEqual(points.sort(), ['0 0 0', '0 0 2', '0 2 0', '2 0 0']);
});

test('déformation de sommet, refus d’un écrasement et reprise avec masque fractionnaire', () => {
  const grille = [2, 2, 2], args = ['treillis', ...grille.map(String)];
  const controles = new Float64Array(24);
  const entree = masque => tetra + '#treillis ' + controles.join(' ') + '\n' +
    (masque ? '#masque ' + masque.join(' ') + '\n' : '');
  function verifier(masque, x) {
    const pos = treillisRattle(base, grille, controles, masque);
    comparer(args, entree(masque), {pos, faces: base.faces});
    assert.deepEqual(pos, Float64Array.of(0,0,0, x,0,0, 0,2,0, 0,0,2));
  }
  controles[3] = 0.5;
  verifier(null, 2.5);
  controles[3] = -2;
  refus(args, entree(null), () => treillisRattle(base, grille, controles, null));
  controles[3] = 0.5;
  verifier(Float64Array.of(1, 0.25, 0, 1), 2.125);
  verifier(Float64Array.of(1, 0, 1, 1), 2);
  verifier(null, 2.5);
});
