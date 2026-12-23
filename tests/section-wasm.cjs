const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');

const binaire = process.argv[2] || __dirname + '/../dist/galbe';
const wasm = fs.readFileSync(process.env.GALBE_WASM || __dirname + '/../dist/galbe.wasm');
const js = fs.readFileSync(__dirname + '/../portable/moteur.js', 'utf8').replace('/*WASM*/', wasm.toString('base64'));
const sectionRattle = vm.runInThisContext('(()=>{' + js + '\nreturn sectionRattle})()');

const cube = `v -1 -1 -1
v 1 -1 -1
v -1 1 -1
v 1 1 -1
v -1 -1 1
v 1 -1 1
v -1 1 1
v 1 1 1
f 1 3 4
f 1 4 2
f 5 6 8
f 5 8 7
f 1 2 6
f 1 6 5
f 3 7 8
f 3 8 4
f 1 5 7
f 1 7 3
f 2 4 8
f 2 8 6
`;

function lireObj(texte) {
  const pos = [], faces = [];
  for (const ligne of texte.trimEnd().split('\n')) {
    const [type, ...champs] = ligne.trim().split(/\s+/);
    if (type === 'v') pos.push(...champs.map(Number));
    if (type === 'f') faces.push(...champs.map(c => Number(c.split('/')[0]) - 1));
  }
  return {pos: Float64Array.from(pos), faces: Uint32Array.from(faces)};
}

const base = lireObj(cube);
function cli(format, normale, decalage) {
  return execFileSync(binaire, [format, 'section', ...normale.map(String), String(decalage)],
    {input: cube, encoding: 'utf8', stdio: 'pipe'});
}

function proche(valeur, attendu, nom) {
  assert(Math.abs(valeur - attendu) < 1e-7, `${nom} : ${valeur} au lieu de ${attendu}`);
}

function comparer(normale, decalage, aire, volume) {
  const stats = JSON.parse(cli('stats', normale, decalage));
  const natif = lireObj(cli('obj', normale, decalage));
  const portable = sectionRattle(base, normale, decalage);
  assert(portable.pos instanceof Float64Array && portable.faces instanceof Uint32Array);
  assert(portable.bilan instanceof Float64Array && portable.bilan.length === 5);
  assert.deepEqual(portable.faces, natif.faces);
  assert.equal(portable.pos.length, natif.pos.length);
  for (let i = 0; i < natif.pos.length; ++i) proche(portable.pos[i], natif.pos[i], 'coordonnée OBJ');
  assert.deepEqual([stats.sommets, stats.triangles, stats.bords, stats.conflits, stats.degeneres, stats.euler],
    [natif.pos.length / 3, natif.faces.length / 3, 0, 0, 0, 2]);

  const norme = Math.hypot(...normale);
  const distances = [];
  for (let i = 0; i < portable.pos.length; i += 3) {
    const distance = normale.reduce((s, n, k) => s + n * portable.pos[i + k], 0) / norme - decalage;
    assert(distance >= -1e-7, 'sommet hors du demi-espace retenu');
    distances.push(distance);
  }
  let bouchon = 0;
  for (let i = 0; i < portable.faces.length; i += 3) {
    if (portable.faces.subarray(i, i + 3).every(j => Math.abs(distances[j]) < 1e-7)) ++bouchon;
  }
  assert(bouchon > 0);
  const {contours, trianglesAjoutes, aireMm2, volumeAvantMm3, volumeApresMm3} = stats.section;
  assert.deepEqual([contours, trianglesAjoutes], [1, bouchon]);
  proche(aireMm2, aire, 'aire du bouchon');
  proche(volumeAvantMm3, 8, 'volume initial');
  proche(volumeApresMm3, volume, 'volume conservé');
  assert.deepEqual(Array.from(portable.bilan.slice(0, 2)), [contours, trianglesAjoutes]);
  for (const [i, valeur] of [aireMm2, volumeAvantMm3, volumeApresMm3].entries()) {
    proche(portable.bilan[i + 2], valeur, 'bilan Wasm');
  }
  return volumeApresMm3;
}

const droite = comparer([2, 0, 0], 0.25, 4, 3);
const gauche = comparer([-2, 0, 0], -0.25, 4, 5);
proche(droite + gauche, 8, 'somme des deux volumes');
// Le plan x+y+z=2 découpe un tétraèdre dont les trois arêtes orthogonales mesurent 1 mm.
comparer([1, 1, 1], 2 / Math.sqrt(3), Math.sqrt(3) / 2, 1 / 6);

for (const decalage of [-2, -1, 1, 2]) {
  const normale = [1, 0, 0];
  assert.throws(() => sectionRattle(base, normale, decalage));
  assert.throws(() => cli('stats', normale, decalage), e => Number.isInteger(e.status) && e.status > 0);
}
console.log('Section native et Wasm : OBJ, topologie, aires, volumes et plans refusés vérifiés.');
