const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');

const binaire = process.argv[2] || __dirname + '/../dist/galbe-host';
const wasm = fs.readFileSync(process.env.GALBE_WASM || __dirname + '/../dist/galbe.wasm');
const moteur = fs.readFileSync(__dirname + '/../portable/moteur.js', 'utf8')
  .replace('/*WASM*/', wasm.toString('base64'));
const {ajusterRattle} = vm.runInThisContext(
  '(()=>{' + moteur + '\nreturn {ajusterRattle}})()');

const base = {
  pos: Float64Array.from([-2,-1,0, 2,-1,1, 2,1,0, -2,1,1, 0,0,0.2]),
  faces: Uint32Array.from([0,1,4, 1,2,4, 2,3,4, 3,0,4]),
};
const selectionPlan = [0,1,2,3];
const selectionCercle = [0,1, 1,2, 2,3, 3,0];
const obj = (maillage, selection) => {
  const sommets = Array.from({length: maillage.pos.length / 3}, (_, i) =>
    'v ' + [...maillage.pos.slice(3*i, 3*i+3)].join(' ') + '\n').join('');
  const faces = Array.from({length: maillage.faces.length / 3}, (_, i) =>
    'f ' + [...maillage.faces.slice(3*i, 3*i+3)].map(v => v + 1).join(' ') + '\n').join('');
  return sommets + faces + '#champ ' + selection.join(' ') + '\n';
};
const natif = (maillage, cercle, selection, options, fmt='obj') => {
  const args = cercle
    ? ['circulariser', ...options.slice(0,3).map(String),
        ...(options[3] ? ['centre', ...options.slice(4,7).map(String)] : []),
        ...(options[7] ? ['normale', ...options.slice(8,11).map(String)] : [])]
    : ['aplatir', String(options[0]),
        ...(options[3] ? ['centre', ...options.slice(4,7).map(String)] : []),
        ...(options[7] ? ['normale', ...options.slice(8,11).map(String)] : [])];
  const texte = execFileSync(binaire, [fmt, ...args], {
    input: obj(maillage, selection), encoding: 'utf8', stdio: 'pipe', timeout: 60000,
  });
  return fmt === 'stats' ? JSON.parse(texte) : texte.split('\n')
    .filter(l => l.startsWith('v ')).flatMap(l => l.slice(2).trim().split(/\s+/).map(Number));
};
// Différences d’arrondi Rust/JS sur sin/cos; une tolérance de 1e-10 mm suffit ici.
const proche = (a, b) => {
  assert.equal(a.length, b.length);
  for (let i=0; i<a.length; i++)
    assert(Math.abs(a[i]-b[i]) <= 1e-10, `${i}: ${a[i]} != ${b[i]}`);
};
const optionsPlan = [0.5,0,0, 1,0,0,0, 1,0,0,1];
const optionsCercle = [1,2.5,1, 1,0,0,0, 1,0,0,1];
const avant = new Float64Array(base.pos);

const plan = ajusterRattle(base, false, selectionPlan, optionsPlan);
const planNatif = natif(base, false, selectionPlan, optionsPlan);
const planAttendu = [...base.pos];
for (const i of selectionPlan) planAttendu[3*i+2] *= 0.5;
proche(plan.pos, planAttendu);
proche(planNatif, planAttendu);
proche(plan.pos, planNatif);
const planStats = natif(base, false, selectionPlan, optionsPlan, 'stats');
proche(plan.bilan, [0,0,0, 0,0,1, 0, 1,0.5, 0,0,0.5]);
proche(planStats.min, [-2,-1,0]);
proche(planStats.max, [2,1,0.5]);

const cercle = ajusterRattle(base, true, selectionCercle, optionsCercle);
const cercleNatif = natif(base, true, selectionCercle, optionsCercle);
proche(cercle.pos, cercleNatif);
const centre = [0,0,0], rayon = 2.5;
for (const i of [0,1,2,3]) {
  const p = cercle.pos.slice(3*i,3*i+3);
  assert(Math.abs(p[2]) <= 1e-10, `sommet ${i} hors du plan du cercle`);
  assert(Math.abs(Math.hypot(p[0]-centre[0],p[1]-centre[1])-rayon) <= 1e-10,
    `sommet ${i} hors du cercle attendu`);
}
const cercleStats = natif(base, true, selectionCercle, optionsCercle, 'stats');
proche(cercle.bilan.slice(0,7), [0,0,0, 0,0,1, rayon]);
const bornes = [0,1,2].map(k => Math.min(...Array.from({length: cercle.pos.length/3}, (_,i) => cercle.pos[3*i+k])));
const maxima = [0,1,2].map(k => Math.max(...Array.from({length: cercle.pos.length/3}, (_,i) => cercle.pos[3*i+k])));
proche(cercleStats.min, bornes);
proche(cercleStats.max, maxima);
assert.deepEqual(base.pos, avant);

assert.throws(() => ajusterRattle(base, false, [0,0,2], optionsPlan), /répété/i);
assert.throws(() => natif(base, false, [0,0,2], optionsPlan), /répété/i);
assert.throws(() => ajusterRattle(base, true, [0,1,1,2,2,3,3,4], optionsCercle));
assert.throws(() => natif(base, true, [0,1,1,2,2,3,3,4], optionsCercle));
assert.deepEqual(base.pos, avant);
proche(ajusterRattle(base, false, selectionPlan, optionsPlan).pos, planAttendu);
proche(natif(base, false, selectionPlan, optionsPlan), planAttendu);
console.log('Ajustement WASM/CLI : projection plane, cercle, bilans, refus, non-mutation et reprise OK.');
