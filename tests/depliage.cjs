const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const modules = ['rendu', 'camera', 'animation', 'modificateurs', 'uv', 'scene', 'elements'];
for (const nom of modules)
  vm.runInThisContext(fs.readFileSync(__dirname + '/../studio/' + nom + '.js', 'utf8'), {filename: nom + '.js'});

const epsilon = 1e-6;
const proche = (a, b) => assert(Math.abs(a - b) < epsilon, a + ' ≠ ' + b);
const base = (pos, faces) => ({pos: Float64Array.from(pos), faces: Uint32Array.from(faces)});
const suivant = i => i % 3 === 2 ? i - 2 : i + 1;
const cle = (a, b) => [Math.min(a, b), Math.max(a, b)].join(',');
const point = (uv, i) => uv.slice(2 * i, 2 * i + 2);

function incidences({faces}) {
  const aretes = new Map();
  faces.forEach((v, i) => {
    const k = cle(v, faces[suivant(i)]);
    if (!aretes.has(k)) aretes.set(k, []);
    aretes.get(k).push(i);
  });
  return aretes;
}

function marquer(m, paires) {
  const aretes = incidences(m);
  const coutures = new Uint8Array(m.faces.length);
  for (const [a, b] of paires) {
    const coins = aretes.get(cle(a, b));
    assert(coins?.length === 2, 'arête intérieure attendue dans la fixture');
    for (const i of coins) coutures[i] = 1;
  }
  return {...m, coutures};
}

function triangle(uv, i) {
  return [i, i + 1, i + 2].map(j => point(uv, j));
}

function aire([a, b, c]) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function separes(a, b) {
  // Deux triangles convexes ont des intérieurs disjoints si un côté fournit un axe séparateur.
  return [a, b].some(points => points.some(([x, y], i) => {
    const [u, v] = points[(i + 1) % 3];
    const projeter = forme => forme.map(([p, q]) => (u - x) * q - (v - y) * p);
    const p = projeter(a), q = projeter(b);
    return Math.max(...p) <= Math.min(...q) + 1e-8 || Math.max(...q) <= Math.min(...p) + 1e-8;
  }));
}

function verifier(m, nombre, marge, isometrique = true) {
  const avant = structuredClone(m);
  const r = marge === undefined ? deplierUV(m) : deplierUV(m, marge);
  assert.deepEqual(m, avant);
  assert.deepEqual(deplierUV(m, marge), r);
  assert.deepEqual(r.pos, m.pos);
  assert.deepEqual(r.faces, m.faces);
  assert.deepEqual(r.coutures, m.coutures ?? new Uint8Array(m.faces.length));
  assert.equal(r.uv.length, 2 * m.faces.length);
  const bord = marge ?? .01;
  assert(r.uv.every(v => Number.isFinite(v) && v >= bord - epsilon && v <= 1 - bord + epsilon));
  const ilots = ilotsUV(r);
  assert.equal(ilots.nombre, nombre);
  assert.equal(ilots.aplatis, 0);

  for (const coins of incidences(r).values()) {
    if (coins.length !== 2) continue;
    const [i, j] = coins;
    assert.equal(r.faces[i], r.faces[suivant(j)]);
    assert.equal(r.faces[suivant(i)], r.faces[j]);
    const raccord = point(r.uv, i).every((v, k) => v === point(r.uv, suivant(j))[k])
      && point(r.uv, suivant(i)).every((v, k) => v === point(r.uv, j)[k]);
    assert.equal(raccord, !r.coutures[i], 'raccord UV contraire à la couture');
  }

  const triangles = [];
  let echelle;
  for (let i = 0; i < r.faces.length; i += 3) {
    const t = triangle(r.uv, i);
    assert(aire(t) > 0, 'triangle UV inversé ou aplati');
    for (const autre of triangles) assert(separes(t, autre), 'triangles UV superposés');
    triangles.push(t);

    if (isometrique) {
      for (let j = 0; j < 3; j++) {
        const a = 3 * r.faces[i + j], b = 3 * r.faces[i + (j + 1) % 3];
        const longueur3D = Math.hypot(...[0, 1, 2].map(k => r.pos[a + k] - r.pos[b + k]));
        const longueurUV = Math.hypot(...t[j].map((v, k) => v - t[(j + 1) % 3][k]));
        echelle ??= longueurUV / longueur3D;
        proche(longueurUV / longueur3D / echelle, 1);
      }
    }
  }
  return r;
}

const cube = primitiveScene('cube');
const croix = marquer(cube, [[0, 3], [1, 2], [2, 3], [0, 4], [1, 5], [2, 6], [3, 7]]);
const sixFaces = marquer(cube, [
  [0, 1], [1, 2], [2, 3], [0, 3], [4, 5], [5, 6], [6, 7], [4, 7],
  [0, 4], [1, 5], [2, 6], [3, 7],
]);
const cylindre = primitiveScene('cylindre', 8);
const rebords = [];
for (const debut of [0, 9]) {
  for (let i = 0; i < 8; i++) rebords.push([debut + i, debut + (i + 1) % 8]);
}
const cylindreFendu = marquer(cylindre, [...rebords, [0, 9]]);
const plan = primitiveScene('plan');
const tailles = base(
  [0, 0, 0, 3, 0, 0, 3, 3, 0, 0, 3, 0, 8, 0, 0, 9, 0, 0, 9, 1, 0, 8, 1, 0],
  [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7],
);
const courbe = base(
  [0, 0, 0, 2, 0, 0, 2, 2, 0, 0, 2, 0, 1, 1, .4],
  [0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4],
);
const degenere = base([0, 0, 0, 1, 0, 0, 2, 0, 0], [0, 1, 2]);
const nonManifold = base([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 1], [0, 1, 2, 1, 0, 3, 0, 1, 4]);
// Cinq angles droits autour d’un sommet de bord donnent 450° à plat.
const recouvrement = base(
  [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, -1, 0, 0, 0, -1, 0, 0, 0, -1],
  [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6],
);

// Prouve les partitions attendues en ne considérant que les coutures et les incidences.
for (const [m, nombre, marques] of [[croix, 1, 7], [sixFaces, 6, 12], [cylindreFendu, 3, 17]]) {
  const uv = Float32Array.from([...m.faces].flatMap(v => [v, v]));
  const ilots = ilotsUV({...m, uv});
  assert.equal(ilots.nombre, nombre);
  assert.equal(ilots.marques, marques);
}
assert.equal(incidences(nonManifold).get('0,1').length, 3);
for (let i = 3; i < 18; i += 3) {
  const pos = recouvrement.pos;
  proche(pos[i] * pos[i + 3] + pos[i + 1] * pos[i + 4] + pos[i + 2] * pos[i + 5], 0);
}

vm.runInThisContext(fs.readFileSync(__dirname + '/../studio/depliage.js', 'utf8'), {filename: 'depliage.js'});

const deployee = verifier(croix, 1);
// La première arête fixe l'orientation du patron développable, à un quart de tour près.
assert(deployee.uv[0] === deployee.uv[2] || deployee.uv[1] === deployee.uv[3]);
const ancienneCarte = {...projeterUV(cube, 'boite'), coutures: croix.coutures};
assert.deepEqual(verifier(ancienneCarte, 1), deployee);
verifier(sixFaces, 6, .05);
verifier(cylindreFendu, 3);
verifier(plan, 1, 0);
verifier(tailles, 2, .1);
verifier(courbe, 1, undefined, false);

// Ouvrir la sphère à l'équateur et le tore selon ses deux tours.
for (const type of ['sphere', 'tore']) {
  const n = 128, m = primitiveScene(type, n);
  const coutures = Uint8Array.from(m.faces, (a, i) => {
    const b = m.faces[suivant(i)];
    return type === 'sphere' ? m.pos[3*a+2] === 0 && m.pos[3*b+2] === 0 :
      (a%n === 0 && b%n === 0) || (a < n && b < n);
  });
  const r = deplierUV({...m, coutures});
  const ilots = ilotsUV(r);
  assert.equal(ilots.nombre, type === 'sphere' ? 2 : 1);
  assert.equal(ilots.aplatis, 0);
  assert.equal(discontinuitesUV(r, topologieElements(r)).length, ilots.marques);
}
const asymetrique = structuredClone(croix);
asymetrique.coutures[asymetrique.coutures.indexOf(1)] = 0;
assert.throws(() => deplierUV(asymetrique), /incohérente/);

for (const [m, motif] of [
  [cube, /ferm|disque/i],
  [marquer(cylindre, rebords), /disque|boucle|bord/i],
  [degenere, /dégénér|surface|aire|aplati/i],
  [nonManifold, /non.manifold/i],
  [recouvrement, /recouvr|chevauch|superpos/i],
]) {
  const avant = structuredClone(m);
  assert.throws(() => deplierUV(m), motif);
  assert.deepEqual(m, avant);
}
for (const marge of [-.01, .11, NaN, Infinity, null, '.05'])
  assert.throws(() => deplierUV(plan, marge), /marge/i);

// Déplier une face d'un plan dont l'autre triangle recouvre la moitié du carré.
const carre = projeterUV(plan,'xy');
for (const face of [0,1]) {
  const voisin = 1-face, r = deplierUV(carre,.01,[face]);
  assert.deepEqual(triangle(r.uv,3*voisin),triangle(carre.uv,3*voisin));
  assert.notDeepEqual(triangle(r.uv,3*face),triangle(carre.uv,3*face));
  assert(separes(triangle(r.uv,0),triangle(r.uv,3)));
  assert.deepEqual(r.coutures,carre.coutures);
}
assert.deepEqual(deplierUV(carre,.01,[1,0]),deplierUV(carre));
assert.throws(()=>deplierUV(plan,.01,[0]),/carte UV/);
const plein = projeterUV(tailles,'xy',[0,1]);
assert.throws(()=>deplierUV(plein,0,[2,3]),/libre/);
const local = deplierUV(ancienneCarte,.01,[1,0]);
assert.deepEqual(local.uv.slice(12),ancienneCarte.uv.slice(12));
assert.deepEqual(local,deplierUV(ancienneCarte,.01,[0,1]));
for (const i of [0,3]) for (let j=6;j<36;j+=3)
  assert(separes(triangle(local.uv,i),triangle(local.uv,j)));

// Une contrainte fixe aussi le coin du même sommet de l'autre côté d'une arête continue.
const tourne = transformerUV(carre,[],.2,-.3,25,.5);
const vide = epinglerUV({...carre,uv:new Float32Array(12)},[0],true);
assert.equal(ilotsUV(deplierUV(vide)).aplatis,0);
for (const choix of [[0],[0,3],[0,1],[0,1,2],[0,1,2,3,4,5]]) {
  const m = epinglerUV(tourne,choix,true), avant = structuredClone(m);
  const r = deplierUV(m,.1);
  assert.deepEqual(m,avant);
  assert.deepEqual(r.epingles,m.epingles);
  for (const i of choix) assert.deepEqual(point(r.uv,i),point(m.uv,i));
  r.uv.forEach((v,i)=>proche(v,m.uv[i]));
}
const contraint = epinglerUV(carre,[0,1,2],true);
contraint.uv = carre.uv.slice();
contraint.uv[4]=.8;
const corrige = deplierUV(contraint);
assert.deepEqual(corrige.uv.slice(0,6),contraint.uv.slice(0,6));
assert.deepEqual(point(corrige.uv,4),point(contraint.uv,2));
assert.notDeepEqual(point(corrige.uv,5),point(contraint.uv,5));
const courbeUV = deplierUV(courbe);
const epinglee = epinglerUV(courbeUV,[0,1,2],true);
const aplani = deplierUV(epinglee);
assert.deepEqual(aplani.uv.slice(0,6),courbeUV.uv.slice(0,6));
assert.equal(ilotsUV(aplani).aplatis,0);

const double = epinglerUV(transformerUV(carre,[1],-.1,0,0,1),[0,3],true);
assert.throws(()=>deplierUV(double),/incompatibles/);
assert.deepEqual(deplierUV(double,0,[0]).uv.slice(6),double.uv.slice(6));
const confondu = epinglerUV(carre,[0,1],true);
confondu.uv = carre.uv.slice();confondu.uv[2]=0;
assert.throws(()=>deplierUV(confondu),/confondues/);
const inverse = structuredClone(contraint);
inverse.uv[5] = -1;
assert.throws(()=>deplierUV(inverse),/replié/);
const deux = projeterUV(tailles,'xy');
const mixte = deplierUV(epinglerUV(deux,[0,1],true));
assert.deepEqual(mixte.uv.slice(0,4),deux.uv.slice(0,4));
for (const i of [0,3]) for (const j of [6,9]) assert(separes(triangle(mixte.uv,i),triangle(mixte.uv,j)));
const superposes = epinglerUV(projeterUV(plein,'xy',[2,3]),[0,1,6,7],true);
assert.throws(()=>deplierUV(superposes),/recouvrement/);
assert.throws(()=>deplierUV(superposes,0,[0,1]),/recouvrement/);
console.log('Dépliage UV OK, coutures, orientation, échelle commune, sélection, épingles et refus.');
