const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');

const binaire = process.argv[2] || __dirname + '/../dist/galbe-host';
const wasm = fs.readFileSync(process.env.GALBE_WASM || __dirname + '/../dist/galbe.wasm');
const lire = nom => fs.readFileSync(__dirname + '/../' + nom, 'utf8');
const moteur = lire('portable/moteur.js').replace('/*WASM*/', wasm.toString('base64'));
const {trajetRattle, vrillerRattle} = vm.runInThisContext(
  '(()=>{' + moteur + '\nreturn {trajetRattle, vrillerRattle}})()');
const sommets = [[0,0,0],[1,0,0],[2,0,0],[0,1,0],[1,1,0],[2,1,0]];
const faces = [[0,1,4],[0,4,3],[1,2,5],[1,5,4]];
const base = {pos: Float64Array.from(sommets.flat()), faces: Uint32Array.from(faces.flat())};
const obj = sommets.map(p => 'v ' + p.join(' ') + '\n').join('') +
  faces.map(f => 'f ' + f.map(i => i + 1).join(' ') + '\n').join('');
function stats(mode, args, input) {
  const commande = mode === 'vriller' ? ['obj', 'vriller', ...args] : ['stats', mode, ...args];
  const sortie = execFileSync(binaire, commande.map(String), {
    input, encoding: 'utf8', stdio: 'pipe', timeout: 60000,
  });
  if (mode === 'vriller') return sortie.split('\n').filter(l => l.startsWith('v '))
    .flatMap(l => l.slice(2).trim().split(/\s+/).map(Number));
  return JSON.parse(sortie);
}
function comparer(a, b, attendu) {
  assert.equal(a.length, attendu.length);
  assert.equal(b.length, attendu.length);
  attendu.forEach((v, i) => {
    assert(Math.abs(a[i] - v) <= 1e-9, 'WASM valeur ' + i + ': ' + a[i] + ' != ' + v);
    assert(Math.abs(b[i] - v) <= 1e-9, 'natif valeur ' + i + ': ' + b[i] + ' != ' + v);
  });
}

const trajet = trajetRattle(base, 0, 2);
const natifTrajet = stats('trajet', [0,2], obj);
assert.equal(trajet.longueurMm, natifTrajet.longueurMm);
assert.deepEqual(trajet.sommets, natifTrajet.sommets);
assert.equal(trajet.longueurMm, 2);
assert.deepEqual(trajet.sommets, [0,1,2]);
assert.throws(() => trajetRattle(base, -1, 2));
assert.deepEqual(trajetRattle(base, 0, 2), trajet);

const centre = [0,0,0], axe = [1,2,3], angle = 90;
const poids = Float64Array.from([1,0,.5,1,0,.25]);
const masque = obj + '#masque ' + Array.from(poids).join(' ') + '\n';
const tordu = vrillerRattle(base, centre, axe, angle, poids);
const natifTordu = stats('vriller', [...centre, ...axe, angle], masque);
const norm = Math.hypot(...axe), u = axe.map(v => v / norm);
const attendu = [];
for (let i=0;i<sommets.length;i++) {
  const p = sommets[i], a = angle * poids[i] * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const dot = u[0]*p[0] + u[1]*p[1] + u[2]*p[2];
  attendu.push(...p.map((v,k) => v*c + (u[(k+1)%3]*p[(k+2)%3] - u[(k+2)%3]*p[(k+1)%3])*s + u[k]*dot*(1-c)));
}
comparer(tordu, natifTordu, attendu);
assert.throws(() => vrillerRattle(base, centre, axe, angle, new Float64Array(1)));
assert.deepEqual(vrillerRattle(base, centre, axe, angle, poids), tordu);
console.log('Trajet et vrille WASM/CLI, optimum, sommet fixé, rotation oblique, refus et reprise OK.');
