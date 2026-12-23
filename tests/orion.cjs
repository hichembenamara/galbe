const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const lire = nom => fs.readFileSync(path.join(tmp, nom));
const json = nom => JSON.parse(lire(nom));
const proche = (a, b, tol, nom) => assert(
  Math.hypot(...a.map((v, i) => v - b[i])) <= tol, `${nom} : ${a} au lieu de ${b}`);
const melanger = (a, b, u) => a.map((v, i) => v + u * (b[i] - v));
const produit = ([x, y, z, w], [a, b, c, d]) => [
  w*a+x*d+y*c-z*b, w*b-x*c+y*d+z*a, w*c+x*b-y*a+z*d, w*d-x*a-y*b-z*c
];
const tourner = (q, v) => produit(produit(q, [...v, 0]), q.map((x, i) => i === 3 ? x : -x)).slice(0, 3);

function interpolerRotation(a, b, u) {
  let cos = a.reduce((s, v, i) => s + v * b[i], 0);
  if (cos < 0) { b = b.map(v => -v); cos = -cos; }
  const angle = Math.acos(Math.min(cos, 1));
  const q = angle < 1e-3 ? melanger(a, b, u) : a.map((v, i) =>
    (v * Math.sin((1-u)*angle) + b[i] * Math.sin(u*angle)) / Math.sin(angle));
  return q.map(v => v / Math.hypot(...q));
}

// Les pistes GLB sont relues à partir de leurs accessors binaires.
function animation(data, triangles) {
  const fin = 20 + data.readUInt32LE(12);
  assert.deepEqual([data.toString('ascii', 0, 4), data.readUInt32LE(4), data.readUInt32LE(8),
    data.toString('ascii', 16, 20), data.toString('ascii', fin+4, fin+8), fin+8+data.readUInt32LE(fin)],
  ['glTF', 2, data.length, 'JSON', 'BIN\0', data.length]);
  const g = JSON.parse(data.subarray(20, fin));
  assert.equal(g.meshes.flatMap(m => m.primitives).reduce((n, p) => {
    assert.equal(p.mode ?? 4, 4);
    return n + g.accessors[p.indices].count / 3;
  }, 0), triangles);
  function lirePiste(id, type, largeur) {
    const a = g.accessors[id], v = g.bufferViews[a.bufferView];
    assert.deepEqual([a.type, a.componentType, v.buffer], [type, 5126, 0]);
    const depart = a.byteOffset ?? 0, pas = v.byteStride ?? 4*largeur;
    assert(a.count > 1 && depart + pas*(a.count-1) + 4*largeur <= v.byteLength);
    assert(v.byteOffset + v.byteLength <= data.readUInt32LE(fin));
    return Array.from({length: a.count}, (_, i) => Array.from({length: largeur},
      (_, j) => data.readFloatLE(fin+8+v.byteOffset+depart+pas*i+4*j)));
  }
  assert.equal(g.animations.length, 1);
  const {channels, samplers} = g.animations[0], pistes = new Map(), parents = new Map();
  for (const [i, n] of g.nodes.entries()) {
    assert.equal(n.matrix, undefined);
    for (const e of n.children ?? []) {
      assert(!parents.has(e));
      parents.set(e, i);
    }
  }
  assert.deepEqual(g.scenes[g.scene].nodes, g.nodes.flatMap((_, i) => parents.has(i) ? [] : [i]));
  for (const {sampler, target} of channels) {
    const {input, output, interpolation} = samplers[sampler];
    assert.equal(interpolation ?? 'LINEAR', 'LINEAR');
    const t = lirePiste(input, 'SCALAR', 1).flat(), rotation = target.path === 'rotation';
    assert(['rotation', 'translation'].includes(target.path));
    const valeurs = lirePiste(output, rotation ? 'VEC4' : 'VEC3', rotation ? 4 : 3);
    const cle = target.node + ':' + target.path;
    assert(g.nodes[target.node] && !pistes.has(cle));
    assert.equal(valeurs.length, t.length);
    assert(t.every((x, i) => Number.isFinite(x) && (!i || x > t[i-1])));
    for (const v of valeurs) {
      assert(v.every(Number.isFinite));
      if (rotation) proche([Math.hypot(...v)], [1], 1e-6, 'quaternion');
    }
    pistes.set(cle, instant => {
      const i = t.findIndex(x => x >= instant);
      if (i <= 0) return valeurs[i < 0 ? t.length-1 : 0];
      const u = (instant-t[i-1]) / (t[i]-t[i-1]);
      return (rotation ? interpolerRotation : melanger)(valeurs[i-1], valeurs[i], u);
    });
  }
  const id = nom => {
    const i = g.nodes.findIndex(n => n.name === nom);
    assert(i >= 0, nom);
    return i;
  };
  function monde(i, t, profondeur = 0) {
    assert(profondeur < g.nodes.length, 'cycle dans la scène GLB');
    const n = g.nodes[i];
    assert.deepEqual(n.scale ?? [1,1,1], [1,1,1]);
    const p = pistes.get(i+':translation')?.(t) ?? n.translation ?? [0,0,0];
    const q = pistes.get(i+':rotation')?.(t) ?? n.rotation ?? [0,0,0,1];
    if (!parents.has(i)) return {p, q};
    const a = monde(parents.get(i), t, profondeur+1);
    return {p: tourner(a.q, p).map((v, j) => a.p[j] + v), q: produit(a.q, q)};
  }
  return {id, parents, pistes, monde};
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'galbe-orion-'));
function cli(args, ordre, ok = true) {
  const r = spawnSync(process.execPath, ['moteur.cjs', ...args], {
    cwd: tmp, input: ordre ? JSON.stringify(ordre) : '', encoding: 'utf8'
  });
  assert.ifError(r.error);
  assert.equal(r.status, ok ? 0 : 1, r.stderr || r.stdout);
  const bilan = JSON.parse(r.stdout);
  assert.equal(bilan.ok, ok);
  return bilan;
}
function construire(nom, maxTriangles, maxOctets) {
  const fichier = nom + '.json', scene = nom + '.galbescene', glb = nom + '.glb';
  fs.copyFileSync(path.join(__dirname, '../examples', fichier), path.join(tmp, fichier));
  const ordre = json(fichier);
  const simulation = {...ordre, action: 'simuler', operation: 'construire'};
  const avant = fs.readdirSync(tmp);
  const bilan = cli(['--vide'], simulation);
  assert.equal(bilan.applique, false);
  assert.deepEqual(fs.readdirSync(tmp), avant);
  assert.deepEqual(cli(['--vide'], simulation), bilan);
  assert(bilan.trianglesEvalues > 0 && bilan.trianglesEvalues <= maxTriangles);
  assert.equal(bilan.etapes.length, ordre.etapes.length);
  const applique = {...bilan, action: 'construire', applique: true};
  assert.deepEqual(cli(['--requete', fichier, '--sortie', scene]), applique);
  const projet = json(scene);
  assert.deepEqual(projet.vue, ordre.vue);
  assert.equal(projet.objets.length, ordre.etapes.filter(e => ['fabriquer', 'dupliquer'].includes(e.action)).length);
  cli(['--vide', '--sortie', 'copie.galbescene'], ordre);
  assert.deepEqual(lire('copie.galbescene'), lire(scene));
  fs.unlinkSync(path.join(tmp, 'copie.galbescene'));
  const exporte = cli(['--requete', fichier, '--sortie', glb]);
  const octets = lire(glb);
  assert.deepEqual(exporte, {...applique, format: 'glb', octets: octets.length});
  assert(octets.length <= maxOctets);
  cli([scene, '--sortie', 'copie.glb']);
  assert.deepEqual(lire('copie.glb'), octets);
  fs.unlinkSync(path.join(tmp, 'copie.glb'));
  return {ordre, bilan, projet, glb: animation(octets, bilan.trianglesEvalues)};
}

function refuser(ordre, index, champs, motif) {
  const etapes = ordre.etapes.map((e, i) => i === index ? {...e, ...champs} : e);
  const sortie = 'interdit.glb';
  const rep = cli(['--vide', '--sortie', sortie], {...ordre, etapes}, false);
  assert(rep.erreur.startsWith(`Étape ${index+1} :`), rep.erreur);
  assert.match(rep.erreur, motif);
  assert(!fs.existsSync(path.join(tmp, sortie)));
}

const mm = ([x, y, z]) => [1000*x, -1000*z, 1000*y];
try {
  fs.copyFileSync(process.env.GALBE_AGENT || path.resolve(__dirname, '../dist/galbe-agent.cjs'),
    path.join(tmp, 'moteur.cjs'));
  {
    const {ordre, bilan, projet, glb} = construire('Orion', 5500, 256*1024);
    const i = ordre.etapes.findIndex(e => e.action === 'cinematique');
    const {cibles} = ordre.etapes[i], rapport = bilan.etapes[i];
    assert.equal(rapport.cles, 121);
    proche([rapport.erreurAuxClesMm], [0], 1e-9, 'erreur cinématique');
    const noms = ['Orion · épaule', 'Avant-bras', 'Poignet', 'Traverse'];
    const bras = noms.map(glb.id);
    assert.equal(glb.pistes.size, bras.length);
    for (const [j, id] of bras.entries()) {
      if (j) assert.equal(glb.parents.get(id), bras[j-1]);
      assert(glb.pistes.has(id+':rotation'));
      assert.equal(projet.objets.find(o => o.nom === noms[j]).cles.length, rapport.cles);
    }
    assert.equal(glb.parents.get(glb.id('Mors')), bras[3]);
    function verifierPose(t, p, tol = 1e-4) {
      proche(mm(glb.monde(bras[2], t).p), p, tol, `poignet à ${t} s (mm)`);
      const q = glb.monde(glb.id('Mors'), t).q;
      proche(tourner(q, [1,0,0]), [1,0,0], 1e-5, `axe X de la pince à ${t} s`);
      proche(tourner(q, [0,1,0]), [0,1,0], 1e-5, `axe Y de la pince à ${t} s`);
    }
    for (const [j, {t, p}] of cibles.entries()) {
      verifierPose(t, p);
      if (j) for (const u of [4/30, 0.507, 26/30]) {
        const a = cibles[j-1];
        // La scène adoucit l’interpolation entre deux clés à 30 Hz.
        verifierPose(a.t + u*(t-a.t), melanger(a.p, p, u), u === 0.507 ? 0.15 : 1e-4);
      }
    }
    refuser(ordre, i, {cibles:[{t:0, p:[1000,0,20]}]}, /hors de portée/);
    refuser(ordre, i, {cibles:[{t:0, p:[49,1,22]}]}, /hors du plan/);
    refuser(ordre, i, {limites:[[0,0],[0,0]]}, /butée/);
    refuser(ordre, i, {cadence:60, cibles:[cibles[0], {...cibles[1], t:10}]}, /301 clés/);
  }
  {
    const {ordre, bilan, projet, glb} = construire('Impact', 4500, 128*1024);
    const i = ordre.etapes.findIndex(e => e.action === 'dynamique');
    const {corps, cles, pas, impactsSol, impactsCorps} = bilan.etapes[i];
    assert.deepEqual([corps, cles, pas, impactsSol, impactsCorps], [[1,2,3], 61, 480, 0, 2]);
    assert.equal(glb.pistes.size, corps.length);
    const billes = corps.map(id => projet.objets.find(o => o.id === id));
    for (const o of billes) {
      assert.equal(o.cles.length, cles);
      assert(glb.pistes.has(glb.id(o.nom)+':translation'));
    }
    const xs = t => billes.map(o => {
      const p = mm(glb.monde(glb.id(o.nom), t).p);
      proche(p.slice(1), [0,10], 1e-5, `${o.nom} sur le rail à ${t} s`);
      return p[0];
    });
    for (let k = 0; k < cles; k++) {
      const t = k/30, positions = xs(t);
      proche(positions, billes.map(o => o.cles[k].p[0]), 1e-5, `scène et GLB à ${t} s`);
      assert(positions[1]-positions[0] >= 20-1e-5 && positions[2]-positions[1] >= 20-1e-5);
      proche([positions.reduce((a, b) => a+b)], [-30+36*t], 0.2, `progression du barycentre à ${t} s`);
    }
    proche(xs(0), [-50,0,20], 1e-5, 'départ');
    proche(xs(0.5), [-32,0,20], 1e-5, 'avant le choc');
    proche(xs(2), [-20,0,62], 0.2, 'après transfert');
    proche([xs(2)[2]-xs(1.5)[2]], [18], 1e-5, 'vitesse transmise');
    const dilates = ordre.etapes[i].corps.map(c => ({...c, rayon: 11}));
    refuser(ordre, i, {corps: dilates}, /pénètre dans le sol/);
    refuser(ordre, i, {corps: dilates, sol: null}, /chevauchent/);
    refuser(ordre, i, {duree:10, cadence:60}, /301 clés/);
  }
  console.log('Orion et Impact : rapports, scènes et GLB animés vérifiés en mode headless.');
} finally {
  fs.rmSync(tmp, {recursive:true, force:true});
}
