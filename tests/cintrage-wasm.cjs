const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');

const binaire = process.argv[2] || __dirname + '/../dist/galbe';
const wasm = fs.readFileSync(process.env.GALBE_WASM || __dirname + '/../dist/galbe.wasm');
const js = fs.readFileSync(__dirname + '/../portable/moteur.js', 'utf8').replace('/*WASM*/', wasm.toString('base64'));
const {cintrerRattle, garnirRattle, champRattle} = vm.runInThisContext('(()=>{' + js + '\nreturn {cintrerRattle,garnirRattle,champRattle}})()');

function lireObj(texte) {
  const pos = [], faces = [];
  for (const ligne of texte.trim().split(/\r?\n/)) {
    const [type, ...champs] = ligne.trim().split(/\s+/);
    if (type === 'v') pos.push(...champs.map(Number));
    if (type === 'f') faces.push(...champs.map(c => Number(c.split('/')[0]) - 1));
  }
  return {pos: Float64Array.from(pos), faces: Uint32Array.from(faces)};
}
function obj(base) {
  let s = '';
  for (let i = 0; i < base.pos.length; i += 3) s += 'v ' + base.pos.subarray(i, i + 3).join(' ') + '\n';
  for (let i = 0; i < base.faces.length; i += 3) s += 'f ' + [...base.faces.subarray(i, i + 3)].map(v => v + 1).join(' ') + '\n';
  return s;
}
function cli(fmt, mode, args, input) {
  return execFileSync(binaire, [fmt, mode, ...args.map(String)], {input, encoding: 'utf8', stdio: 'pipe', timeout: 60000});
}
function close(a, b, tol = 1e-9) {
  assert.equal(a.length, b.length);
  a.forEach((v, i) => assert(Math.abs(v - b[i]) <= tol, `écart ${i}: ${v} / ${b[i]}`));
}

// Prisme triangulé, centré autour de son axe z et de longueur axiale 1.
const base = {pos: Float64Array.of(-.1,-.1,0, .1,-.1,0, .1,.1,0, -.1,.1,0,
  -.1,-.1,1, .1,-.1,1, .1,.1,1, -.1,.1,1),
faces: Uint32Array.of(0,2,1, 0,3,2, 4,5,6, 4,6,7, 0,1,5, 0,5,4, 1,2,6, 1,6,5, 2,3,7, 2,7,6, 3,0,4, 3,4,7)};
const entree = obj(base);
const points = [[0,0,0], [0,.3,1/3], [0,.3,2/3], [0,0,1]];
const pointsTxt = points.map(p => p.join(' ')).join('\n');
const args = ['2',1,0,0,0,0,1];

const courbe = cintrerRattle(base, points, 2, [1,0,0], 0, 0, 1);
const natifObj = lireObj(cli('obj', 'cintrer', args, entree + '---\n' + pointsTxt + '\n'));
close(courbe.pos, natifObj.pos);
assert.equal(courbe.pos.length, base.pos.length);
assert(Math.max(...Array.from(courbe.pos, (v, i) => Math.abs(v - base.pos[i]))) > .01, 'la Bézier courbe doit déformer le prisme');
for (let r = 0; r < 2; r++) {
  for (const [a, b] of [[0,1],[1,2],[2,3],[3,0]]) {
    const ia = (r * 4 + a) * 3, ib = (r * 4 + b) * 3;
    const d = Math.hypot(courbe.pos[ia]-courbe.pos[ib], courbe.pos[ia+1]-courbe.pos[ib+1], courbe.pos[ia+2]-courbe.pos[ib+2]);
    assert(Math.abs(d - .2) < 1e-8, 'la section carrée est conservée');
  }
}
const stats = JSON.parse(cli('stats', 'cintrer', args, entree + '---\n' + pointsTxt + '\n'));
assert(Number.isFinite(courbe.longueurMm) && courbe.longueurMm > 1);
assert(Math.abs(stats.longueurMm - courbe.longueurMm) < 1e-9);

const droit = [[0,0,0], [0,0,1/3], [0,0,2/3], [0,0,1]];
const identite = cintrerRattle(base, droit, 2, [1,0,0], 0, 0, 1);
close(identite.pos, base.pos);
assert(Math.abs(identite.longueurMm - 1) < 1e-9);
assert.deepEqual(lireObj(cli('obj', 'cintrer', args, entree + '---\n' + droit.map(p => p.join(' ')).join('\n') + '\n')).pos, base.pos);

const support = {pos: Float64Array.of(0,0,0, 2,0,0, 2,2,0, 0,2,0), faces: Uint32Array.of(0,1,2,0,2,3)};
const supportObj = obj(support), n = 160, graine = 1234567, axe = [0,0,1], minimum = .24;
const zero = garnirRattle(support, null, n, graine, axe, null, 200000, 0).racines;
assert.deepEqual([...zero], JSON.parse(cli('stats', 'racines', [n,graine,...axe,0], supportObj)));
const espace = garnirRattle(support, null, n, graine, axe, null, 200000, minimum).racines;
assert.deepEqual([...espace], JSON.parse(cli('stats', 'racines', [n,graine,...axe,minimum], supportObj)));
assert(espace.length > 17 && espace.length < zero.length && espace.length % 17 === 0);
for (let i = 0; i < espace.length; i += 17) for (let j = i + 17; j < espace.length; j += 17) {
  const d = Math.hypot(espace[i+4]-espace[j+4], espace[i+5]-espace[j+5], espace[i+6]-espace[j+6]);
  assert(d + 1e-10 >= minimum, `racines trop proches: ${d} mm`);
}
assert.deepEqual(garnirRattle(support, null, n, graine, axe, null, 200000, 0).racines, zero);

const plane = support;
const octa = {pos: Float64Array.of(1,0,0, -1,0,0, 0,1,0, 0,-1,0, 0,0,1, 0,0,-1),
  faces: Uint32Array.of(0,2,4, 2,1,4, 1,3,4, 3,0,4, 2,0,5, 1,2,5, 3,1,5, 0,3,5)};
const mode7 = [7,0,0,0,0,0,0,0,2,0,1,0];
const courbure = champRattle(octa, null, mode7, null, null).valeurs;
assert(courbure.every(v => Math.abs(v-.5)<1e-12), 'courbure signée positive sur la sphère extérieure');
const plate = champRattle(plane, null, mode7, null, null).valeurs;
assert(plate.every(v => Math.abs(v) < 1e-9), 'courbure nulle sur le plan');
for (const [mesh, expected] of [[octa,courbure], [plane,plate]]) {
  const input = obj(mesh);
  const actual = JSON.parse(cli('stats', 'champ', mode7, input)).valeurs;
  close(actual, expected);
}

assert.throws(() => cintrerRattle(base, points, 3, [1,0,0], 0, 0, 1));
assert.throws(() => cintrerRattle(base, droit, 2, [0,0,1], 0, 0, 1));
assert.throws(() => cintrerRattle(base, points, 2, [1,0,0], 0, .8, .2));
assert.throws(() => cli('obj', 'cintrer', ['3',1,0,0,0,0,1], entree + '---\n' + pointsTxt + '\n'));
assert.deepEqual(cintrerRattle(base, droit, 2, [1,0,0], 0, 0, 1).pos, base.pos);
console.log('Cintrage WASM/CLI, longueur Bézier, espacement des racines, courbure signée et reprise OK.');
