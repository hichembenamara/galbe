const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');

const binaire = process.argv[2] || __dirname + '/../dist/galbe-host';
const wasm = fs.readFileSync(process.env.GALBE_WASM || __dirname + '/../dist/galbe.wasm');
const moteur = fs.readFileSync(__dirname + '/../portable/moteur.js', 'utf8')
  .replace('/*WASM*/', wasm.toString('base64'));
const {glisserSommetRattle} = vm.runInThisContext(
  '(()=>{' + moteur + '\nreturn {glisserSommetRattle}})()');

const basePlan = faces => ({
  pos: Float64Array.from([-15,-15,0, 15,-15,0, 15,15,0, -15,15,0]),
  faces: Uint32Array.from(faces),
});
const obj = base => {
  const sommets = Array.from({length: base.pos.length / 3}, (_, i) =>
    'v ' + [...base.pos.slice(3*i, 3*i+3)].join(' ') + '\n').join('');
  const faces = Array.from({length: base.faces.length / 3}, (_, i) =>
    'f ' + [...base.faces.slice(3*i, 3*i+3)].map(v => v + 1).join(' ') + '\n').join('');
  return sommets + faces;
};
const natif = (base, de, vers, facteur) => execFileSync(binaire,
  ['obj', 'glisser', String(de), String(vers), String(facteur)],
  {input: obj(base), encoding: 'utf8', stdio: 'pipe', timeout: 60000})
  .split('\n').filter(l => l.startsWith('v '))
  .flatMap(l => l.slice(2).trim().split(/\s+/).map(Number));
const proche = (a, b) => {
  assert.equal(a.length, b.length);
  for (let i=0; i<a.length; i++) assert(Math.abs(a[i]-b[i]) <= 1e-12, `${i}: ${a[i]} != ${b[i]}`);
};
const base = basePlan([0,1,2, 0,2,3]);
const avant = new Float64Array(base.pos);
const rendu = glisserSommetRattle(base, 0, 3, 0.5);
const renduNatif = natif(base, 0, 3, 0.5);
const attendu = [-15,0,0, 15,-15,0, 15,15,0, -15,15,0];
proche(rendu, attendu);
proche(renduNatif, attendu);
assert.deepEqual(base.pos, avant);

const absent = basePlan([0,1,2, 0,2,3]);
assert.throws(() => glisserSommetRattle(absent, 1, 3, 0.5));
assert.throws(() => natif(absent, 1, 3, 0.5));

for (const rotation of [0,1,2]) {
  const triangle = [0,1,2];
  triangle.push(...[0,2,3]);
  const [a,b,c] = [0,1,2].map(i => [0,1,2][(i+rotation)%3]);
  triangle.splice(0,3,a,b,c);
  const quasiEcrase = basePlan(triangle);
  const snapshot = new Float64Array(quasiEcrase.pos);
  for (const run of [
    () => glisserSommetRattle(quasiEcrase, 0, 1, 1 - 1e-12),
    () => natif(quasiEcrase, 0, 1, 1 - 1e-12),
  ]) assert.throws(run, /aplati/i);
  assert.deepEqual(quasiEcrase.pos, snapshot);
  proche(glisserSommetRattle(quasiEcrase, 0, 3, 0.5), attendu);
  proche(natif(quasiEcrase, 0, 3, 0.5), attendu);
}
console.log('Glissement sommet WASM/CLI : déplacement, voisin absent, triangle aplati permuté, non-mutation et reprise OK.');
