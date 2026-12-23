const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {lireGlb} = require('./relire-geste.cjs');

const agent = path.resolve(process.env.GALBE_AGENT || path.join(__dirname, '../dist/galbe-agent.cjs'));
const geste = require('../examples/Geste.json');
const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'galbe-relief-'));
const fichier = nom => path.join(dossier, nom);
const lire = nom => JSON.parse(fs.readFileSync(fichier(nom), 'utf8'));

function cli(args, requete) {
  const proces = spawnSync(process.execPath, [agent, ...args], {
    cwd:dossier, input:requete ? JSON.stringify(requete) : '', encoding:'utf8', timeout:120000
  });
  if (proces.error) throw proces.error;
  assert.equal(proces.status, 0, proces.stderr || proces.stdout);
  const rapport = JSON.parse(proces.stdout);
  assert(rapport.ok, rapport.erreur);
  return rapport;
}

function peau(indices, poids, nombreOs) {
  assert.equal(indices.length, poids.length);
  const utilises = new Set();
  for (let i = 0; i < poids.length; i += 4) {
    let somme = 0;
    for (let j = i; j < i + 4; j++) {
      assert(Number.isInteger(indices[j]) && indices[j] >= 0 && indices[j] < nombreOs);
      assert(poids[j] >= 0 && poids[j] <= 1);
      somme += poids[j];
      if (poids[j] > 0) utilises.add(indices[j]);
    }
    assert(Math.abs(somme - 1) < 1e-5);
  }
  assert.equal(utilises.size, nombreOs);
}

try {
  cli(['--vide', '--sortie', 'source.galbescene'], geste);
  const avant = lire('source.galbescene');
  const etape = {action:'retopologiser', objet:1, cible:3000, angle:70, niveaux:1};
  cli(['source.galbescene', '--sortie', 'detail.galbescene'], {action:'construire', etapes:[etape]});
  const scene = lire('detail.galbescene');
  assert.equal(scene.objets.length, 2);
  const [original, copie] = scene.objets;
  assert.deepEqual(original, {...avant.objets[0], visible:false});
  assert.deepEqual(scene.bases[original.base], avant.bases[avant.objets[0].base]);
  assert.equal(copie.visible, true);
  assert.equal(scene.actif, copie.id);
  const base = scene.bases[copie.base], sommets = base.pos.length / 3;
  assert.equal(base.faces.length / 3, 12000);
  assert.deepEqual(copie.mouvement, original.mouvement);
  assert.deepEqual(copie.squelette.os, original.squelette.os);
  assert.equal(copie.squelette.poids.length, 4 * sommets);
  peau(copie.squelette.indices, copie.squelette.poids, copie.squelette.os.length);

  const noms = [...original.formes.map(f => f.nom), 'Détail'];
  assert.deepEqual(copie.formes.map(f => f.nom), noms);
  assert.deepEqual(copie.formes.map(f => f.poids), [...original.formes.map(f => f.poids), 1]);
  const [thenar, detail] = copie.formes;
  assert(thenar.indices.length > 0 && thenar.indices.length < sommets * .1);
  const amplitude = f => Math.max(...f.delta.filter((_, i) => i % 3 === 2));
  assert(amplitude(thenar) > .9 * amplitude(original.formes[0]));
  assert(detail.delta.some(v => Math.abs(v) > .01));

  // Mesurer au repos la même cage avec puis sans son seul déplacement de projection.
  const mesure = {action:'ecartSurface', objet:copie.id, reference:original.id, temps:0};
  const projete = cli(['detail.galbescene'], mesure);
  detail.poids = 0;
  fs.writeFileSync(fichier('cage.galbescene'), JSON.stringify(scene));
  const brut = cli(['cage.galbescene'], mesure);
  assert(projete.rmsMm < brut.rmsMm, 'La projection doit réduire l’écart RMS à la surface source');
  assert.deepEqual(lire('source.galbescene'), avant);

  cli(['detail.galbescene', '--sortie', 'detail.glb']);
  const {doc, lire:acces} = lireGlb(fichier('detail.glb'));
  assert.equal(doc.meshes.length, 1);
  assert.equal(doc.skins.length, 1);
  const [skin] = doc.skins;
  assert.deepEqual(skin.joints.map(i => doc.nodes[i].name), copie.squelette.os.map(o => o.nom));
  const porteur = doc.nodes.findIndex(n => n.skin === 0);
  const mesh = doc.meshes[doc.nodes[porteur].mesh];
  assert.deepEqual(mesh.extras.targetNames, noms);
  assert.deepEqual(doc.nodes[porteur].weights, [0, 1]);
  assert.equal(mesh.primitives.length, 1);
  const [p] = mesh.primitives, attr = p.attributes;
  assert.equal(doc.accessors[p.indices].count, 36000);
  assert.equal(p.targets.length, noms.length);
  for (const cible of p.targets) assert(acces(cible.POSITION).some(v => Math.hypot(...v) > .0001));
  assert.equal(doc.accessors[attr.WEIGHTS_0].count, doc.accessors[attr.POSITION].count);
  peau(acces(attr.JOINTS_0).flat(), acces(attr.WEIGHTS_0).flat(), skin.joints.length);
  const [anim] = doc.animations;
  const piste = anim.channels.find(c => c.target.node === porteur && c.target.path === 'weights');
  const sampler = anim.samplers[piste.sampler];
  const valeurs = acces(sampler.output).flat();
  assert.equal(valeurs.length, 2 * doc.accessors[sampler.input].count);
  assert(valeurs.some((v, i) => i % 2 === 0 && v > .95));
  assert(valeurs.every((v, i) => i % 2 === 0 || v === 1));
  assert(anim.channels.some(c => c.target.path === 'rotation' && skin.joints.includes(c.target.node) &&
    acces(anim.samplers[c.sampler].output).some(q => Math.hypot(...q.slice(0, 3)) > .1)));
  console.log(`Geste, 12 000 triangles, ${skin.joints.length} os, morphage animé. Écart RMS au repos ${brut.rmsMm.toFixed(4)} → ${projete.rmsMm.toFixed(4)} mm.`);
} finally {
  fs.rmSync(dossier, {recursive:true, force:true});
}
