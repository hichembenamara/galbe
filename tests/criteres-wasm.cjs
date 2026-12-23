const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');

const binaire = process.argv[2] || __dirname + '/../dist/galbe';
const wasm = fs.readFileSync(process.env.GALBE_WASM || __dirname + '/../dist/galbe.wasm');
const lire = nom => fs.readFileSync(__dirname + '/../' + nom, 'utf8');
const moteur = lire('portable/moteur.js').replace('/*WASM*/', wasm.toString('base64'));
const {alignerRattle, cheminsRattle, criteresRattle} = vm.runInThisContext(
  '(()=>{' + moteur + '\nreturn {alignerRattle, cheminsRattle, criteresRattle}})()');
const topologieElements = vm.runInThisContext(
  '(()=>{' + lire('studio/uv.js') + '\n' + lire('studio/elements.js') + '\nreturn topologieElements})()');

function stats(mode, args, input) {
  return JSON.parse(execFileSync(binaire, ['stats', mode, ...args.map(String)], {
    input, encoding: 'utf8', stdio: 'pipe', timeout: 60000,
  }));
}
function comparer(wasm, natif, attendu) {
  assert(wasm instanceof Float64Array);
  for (const resultat of [wasm, natif]) {
    assert.equal(resultat.length, attendu.length);
    attendu.forEach((v, i) => assert(Math.abs(resultat[i] - v) <= 1e-9,
      'valeur ' + i + ' : ' + resultat[i] + ' au lieu de ' + v));
  }
}

const a = [[0,0,0],[2,0,0],[0,2,0]], b = [[10,0,2],[10,2,2],[8,2,2]];
const pa = [.25,.5,.25], pb = [.5,.25,.25];
const points = [...a.flat(), ...b.flat(), ...pa, ...pb].join(' ') + '\n';
const args = [2,1,-.75,90];
assert.throws(() => alignerRattle(a, b, pa, pb, 3, 1, -.75, 90));
assert.throws(() => stats('aligner', [3,1,-.75,90], points));
comparer(alignerRattle(a, b, pa, pb, ...args), stats('aligner', args, points).matrice,
  [-1,0,0, 0,1,0, 0,0,-1, 10.5,.5,1.25]);

const sommets = [[0,0,0],[2,0,0],[2,2,0],[0,2,0],[0,0,1],[5,0,0],[6,0,0],[5,1,0]];
const triangles = [[0,1,2],[0,2,3],[1,0,4],[5,6,7]];
const base = {pos: Float64Array.from(sommets.flat()), faces: Uint32Array.from(triangles.flat())};
const obj = sommets.map(p => 'v ' + p.join(' ') + '\n').join('') +
  triangles.map(t => 'f ' + t.map(i => i + 1).join(' ') + '\n').join('');
const champ = graines => obj + '#champ ' + graines.join(' ') + '\n';
const graines = new Float64Array(sommets.length);
assert.throws(() => cheminsRattle(base, graines));
assert.throws(() => stats('chemins', [], champ(graines)));
graines[1] = 1;
comparer(cheminsRattle(base, graines), stats('chemins', [], champ(graines)).valeurs,
  [2,0,2,4,Math.sqrt(5),-1,-1,-1]);
graines[3] = 1;
comparer(cheminsRattle(base, graines), stats('chemins', [], champ(graines)).valeurs,
  [2,0,2,0,Math.sqrt(5),-1,-1,-1]);

const {aretes} = topologieElements(base);
function masqueAretes(paires) {
  const attendu = [];
  for (let i = 0; i < aretes.length; i += 2)
    attendu.push(Number(paires.some(([a,b]) => a === aretes[i] && b === aretes[i+1])));
  return attendu;
}
assert.throws(() => criteresRattle(base, 2, 4, 0));
assert.throws(() => stats('criteres', [2,4,0], obj));
for (const [mode, min, max, attendu] of [
  [0,0,180,masqueAretes([[0,1]])],
  [0,1,89,masqueAretes([])],
  [1,.5,1,[0,0,1,1]],
  [2,1,0,[1,1,1,0]],
  [2,3,0,[0,0,0,1]],
  [3,0,0,masqueAretes([[1,2],[2,3],[0,3],[0,4],[1,4],[5,6],[6,7],[5,7]])],
]) {
  comparer(criteresRattle(base, mode, min, max), stats('criteres', [mode,min,max], obj).valeurs, attendu);
}
console.log('Alignement, chemins et critères WASM/CLI, indices JS et reprise OK.');
