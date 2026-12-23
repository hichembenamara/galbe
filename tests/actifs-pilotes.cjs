const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');

const agent = path.resolve(process.env.GALBE_AGENT || path.join(__dirname, '../dist/galbe-agent.cjs'));
const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'galbe-actifs-pilotes-'));
const fichier = nom => path.join(dossier, nom);
const scene = nom => JSON.parse(fs.readFileSync(fichier(nom)));
const empreinte = nom => createHash('sha256').update(fs.readFileSync(fichier(nom))).digest('hex');
const source = 'Module.galbescene', hote = 'Hote.galbescene';
const construire = (...etapes) => ({ action: 'construire', etapes });
const cube = nom => ({ action: 'ajouter', forme: 'cube', nom });
const exporter = nom => ({ action: 'exporter', nom });
const asservir = (objet, source, facteur) => ({ action: 'asservir', objet,
  pilotes: [{ source, entree: 'p.x', canal: 'p.y', facteur }] });
const mesurer = (objet, temps) => ({ action: 'mesurerMouvement', objet, temps, sommets: [4] });
const detacher = actif => ({ action: 'detacherActif', actif });

// L'attendu est la révision résultante, ou le motif du refus à révision constante.
function session(initial, lignes) {
  let revision = 0;
  const input = lignes.map(([requete, attendu], id) => {
    const ligne = JSON.stringify({ id, revision, requete });
    if (typeof attendu === 'number') revision = attendu;
    return ligne;
  }).join('\n') + '\n';
  const args = [agent, '--session', ...(initial ? [fichier(initial)] : []), '--dossier', dossier];
  const r = spawnSync(process.execPath, args, { input, encoding: 'utf8', timeout: 60000 });
  assert.ifError(r.error);
  assert.equal(r.status, 0, r.stderr || r.stdout);
  const reponses = r.stdout.trim().split('\n').map(l => JSON.parse(l));
  assert.equal(reponses.length, lignes.length);
  revision = 0;
  return reponses.map(({ id, ok, erreur, revision: obtenue, rapport }, i) => {
    const [requete, attendu] = lignes[i];
    assert.equal(id, i);
    assert.equal(ok, typeof attendu === 'number', requete.action + ' : ' + (erreur || JSON.stringify(rapport)));
    if (ok) revision = attendu;
    else assert.match(erreur, attendu);
    assert.equal(obtenue, revision);
    return rapport;
  });
}

function verifierLiens(nom, facteurs) {
  const s = scene(nom);
  assert.equal(s.galbeScene, 14);
  assert.deepEqual(s.actifs.map(a => [a.id, a.version, a.liens.map(l => [l.origine, l.objet])]),
    [[2, 14, [[1, 2], [2, 3]]], [4, 14, [[1, 4], [2, 5]]]]);
  for (const [i, id] of [2, 4].entries()) {
    const cible = s.objets.find(o => o.id === id + 1);
    assert.equal(cible.parent, id);
    assert.deepEqual(cible.pilotes, asservir(cible.id, id, facteurs[i]).pilotes);
  }
}

function verifierPose(rapport, commande, facteur) {
  assert.deepEqual(rapport.canaux.p, [0, facteur * commande, 0]);
  assert.deepEqual(rapport.sommets[0].p, [commande - 15, facteur * commande - 15, 15]);
}

try {
  session(null, [[construire(cube('Commande'), cube('Chariot'),
    { action: 'regler', objet: 2, parent: 1 },
    { action: 'mixer', objet: 1, actions: [{ nom: 'Course', duree: 2,
      pistes: [{ canal: 'p.x', cles: [{ t: 0, v: 0, mode: 'lineaire' }, { t: 2, v: 8 }] }] }],
      bandes: [{ action: 'Course', debut: 0, duree: 2 }], pilotes: [] }, asservir(2, 1, 2)), 1],
    [exporter(source), 1]]);
  assert.equal(scene(source).galbeScene, 14);
  const ancienne = empreinte(source);
  const lier = { action: 'lierActif', source, empreinte: ancienne };
  const reglages = { nom: 'Chariot local', rgb: [45, 70, 90] };
  session(null, [[construire(cube('Hôte')), 1], [lier, 2], [lier, 3],
    [{ action: 'varierActif', actif: 2, objet: 3, reglages }, 4], [exporter(hote), 4]]);
  verifierLiens(hote, [2, 2]);
  const [poseA, poseB] = session(hote, [[mesurer(3, 0.5), 0], [mesurer(5, 1.5), 0],
    [exporter('Relu.galbescene'), 0]]);
  verifierPose(poseA, 2, 2);
  verifierPose(poseB, 6, 2);
  verifierLiens('Relu.galbescene', [2, 2]);

  session(source, [[construire(asservir(2, 1, 3)), 1], [exporter('Revision.galbescene'), 1]]);
  fs.copyFileSync(fichier('Revision.galbescene'), fichier(source));
  const nouvelle = empreinte(source);
  assert.notEqual(nouvelle, ancienne);
  const maj = { action: 'actualiserActif', actif: 2, precedente: ancienne, empreinte: nouvelle };
  const croiser = construire(asservir(3, 4, 5));
  const frontiere = /détacher l.actif/i;
  const [, actualisee, intacte] = session(hote, [[maj, 1], [mesurer(3, 1), 1], [mesurer(5, 1), 1],
    [croiser, frontiere], [exporter('Actualise.galbescene'), 1]]);
  verifierPose(actualisee, 4, 3);
  verifierPose(intacte, 4, 2);
  verifierLiens('Actualise.galbescene', [3, 2]);
  const s = scene('Actualise.galbescene');
  assert.deepEqual(s.actifs.map(a => a.empreinte), [nouvelle, ancienne]);
  assert.deepEqual(s.actifs[0].liens[1].propres, ['nom', 'rgb']);
  const chariot = s.objets.find(o => o.id === 3);
  assert.deepEqual({ nom: chariot.nom, rgb: chariot.rgb }, reglages);

  fs.unlinkSync(fichier(source));
  const detachement = session('Actualise.galbescene', [
    [{ ...maj, actif: 4 }, /source locale indisponible/i], [detacher(2), 1], [croiser, frontiere],
    [detacher(4), 2], [construire(asservir(3, 999, 5)), /source absente/i],
    [croiser, 3], [mesurer(3, 1), 3], [exporter('Libre.galbescene'), 3]]);
  verifierPose(detachement.at(-2), 4, 5);
  const finale = scene('Libre.galbescene');
  assert.equal(finale.actifs?.length ?? 0, 0);
  assert.equal(finale.objets.find(o => o.id === 3).pilotes[0].source, 4);
  console.log('Actifs et pilotes V14 : deux instances rechargées, poses, variante, actualisation et détachement vérifiés.');
} finally {
  fs.rmSync(dossier, { recursive: true, force: true });
}
