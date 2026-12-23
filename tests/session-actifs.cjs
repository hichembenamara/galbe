const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');

const agent = path.resolve(process.env.GALBE_AGENT || path.join(__dirname, '../dist/galbe-agent.cjs'));
const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'galbe-actifs-'));
const fichier = nom => path.join(dossier, nom);
const lire = nom => fs.readFileSync(fichier(nom));
const scene = nom => JSON.parse(lire(nom));
const empreinte = nom => createHash('sha256').update(lire(nom)).digest('hex');
const source = 'Module.galbescene';
const glb = 'Module.glb';
const construire = (...etapes) => ({ action: 'construire', etapes });
const cube = nom => ({ action: 'ajouter', forme: 'cube', nom });
const regler = (objet, valeurs) => ({ action: 'regler', objet, ...valeurs });
const exporter = nom => ({ action: 'exporter', nom });
const lister = { action: 'listerActifs' };
const decrire = source => ({ action: 'decrireActif', source });
const lier = (source, empreinte) => ({ action: 'lierActif', source, empreinte });
const simuler = ({ action: operation, ...champs }) => ({ action: 'simuler', operation, ...champs });
const limite = [{ action: 'mesurer', objet: 2, maxTriangles: 0 }];

// Chaque ligne indique le résultat et la révision attendus, y compris après un refus.
const lecture = (requete, revision = 0) => ({ requete, attendu: revision });
const mutation = (requete, revision, controles) => ({ requete, revision, attendu: revision + 1, controles });
const refus = (requete, revision, attendu = revision, controles) => ({ requete, revision, attendu, controles, refuse: true });
function session(lignes, initial) {
  const args = [agent, '--session', ...(initial ? [fichier(initial)] : []), '--dossier', dossier];
  const input = lignes.map(({ requete, revision, controles }, id) => JSON.stringify({ id, revision, requete, controles })).join('\n') + '\n';
  const r = spawnSync(process.execPath, args, { cwd: dossier, input, encoding: 'utf8', timeout: 60000 });
  assert.ifError(r.error);
  assert.equal(r.status, 0, r.stderr || r.stdout);
  const reponses = r.stdout.trim().split('\n').map(l => JSON.parse(l));
  assert.equal(reponses.length, lignes.length);
  return reponses.map(({ id, ok, revision, rapport, erreur }, i) => {
    const ligne = lignes[i], contexte = JSON.stringify({ ligne, erreur, rapport }).slice(0,1200);
    assert.equal(id, i, contexte);
    assert.equal(ok, !ligne.refuse, contexte);
    assert.equal(revision, ligne.attendu, contexte);
    if (!ok) assert.equal(typeof erreur, 'string', contexte);
    return rapport;
  });
}
const sauver = (nom, revision) => ({ requete: exporter(nom), revision, attendu: revision });
function inventaire() {
  return fs.readdirSync(dossier).sort().map(n => {
    const stat = fs.lstatSync(fichier(n));
    return [n, stat.isFile() ? empreinte(n) : stat.isSymbolicLink() ? fs.readlinkSync(fichier(n)) : 'dossier'];
  });
}

try {
  session([
    mutation(construire(cube('Corps'), cube('Patte'), regler(1, { opacite: .9 }),
      regler(2, { parent: 1, p: [4, 0, 0] })), 0),
    sauver(source, 1), sauver(glb, 1)
  ]);
  const version = scene(source).galbeScene, ancienne = empreinte(source), digestGLB = empreinte(glb);
  assert(version >= 8 && version <= 12);
  const liaison = lier(source, ancienne);
  const variante = { action: 'varierActif', actif: 2, objet: 3, reglages: { nom: 'Patte locale', rgb: [45, 70, 90] } };
  const detacher = { action: 'detacherActif', actif: 2 };
  const temoin = construire(cube('Témoin'));
  const faux = '0'.repeat(64);

  fs.copyFileSync(fichier(source), fichier('Module.txt'));
  const mesure = [{ action: 'mesurer', objet: 2, ferme: true }];
  let alias = true;
  try { fs.symlinkSync(source, fichier('Alias.galbescene')); }
  catch (e) {
    if (!['EPERM', 'EACCES', 'ENOSYS', 'ENOTSUP'].includes(e.code)) throw e;
    alias = false;
    console.log('Lien symbolique indisponible sur ce système, contrôle omis.');
  }
  const avantEssai = inventaire();
  const frontiere = session([
    lecture(decrire(source)), lecture(decrire(glb)), mutation(temoin, 0),
    refus(decrire(source), 1, 1, mesure), refus(decrire(fichier(source)), 1),
    refus(decrire('Module.txt'), 1), refus(lier('Module.txt', ancienne), 1),
    refus(decrire('./' + source), 1), refus(lier('./' + source, ancienne), 1),
    ...(alias ? [refus(decrire('Alias.galbescene'), 1), refus(lier('Alias.galbescene', ancienne), 1)] : []),
    refus(lier(source, faux), 1),
    refus(liaison, 0, 1), refus(liaison, undefined, 1), refus(liaison, 1, 1, limite),
    { ...lecture(simuler(liaison), 1), controles: mesure }, lecture(lister, 1), lecture({ action: 'etat' }, 1)
  ]);
  const [description, descriptionGLB] = frontiere;
  const [essai, listeVide, apresEssai] = frontiere.slice(-3);
  for (const [d, nom, hash, v] of [[description, source, ancienne, version], [descriptionGLB, glb, digestGLB, 0]]) {
    assert.equal(d.action, 'decrireActif'); assert.equal(d.source, nom);
    assert.equal(d.empreinte, hash); assert.equal(d.version, v); assert.equal(d.objets, 2);
  }
  assert.equal(essai.applique, false); assert.deepEqual(listeVide.actifs, []);
  assert.equal(apresEssai.objets, 1);
  assert.deepEqual(inventaire(), avantEssai);

  const liaisonEtVariante = session([
    mutation(temoin, 0), mutation(liaison, 1, mesure), sauver('Lie.galbescene', 2),
    refus({ ...variante, reglages: { groupe: 'Hors variante' } }, 2),
    refus({ ...variante, inconnu: 1 }, 2), refus({ ...variante, objet: 1 }, 2),
    lecture(simuler(variante), 2), sauver('Avant-variante.galbescene', 2),
    mutation(variante, 2), sauver('Variante.galbescene', 3), lecture(lister, 3)
  ]);
  const applique = liaisonEtVariante[1], [variantes, , listeVariante] = liaisonEtVariante.slice(-3);
  assert.equal(applique.action, 'lierActif'); assert.equal(applique.applique, true); assert.equal(applique.actif, 2);
  assert.equal(essai.controles[0].objets[0].triangles, 12);
  assert.deepEqual(essai.controles, applique.controles);
  assert.equal(applique.empreinte, ancienne); assert(Object.hasOwn(applique, 'liens'));
  assert.equal(variantes.applique, true); assert.equal(listeVariante.actifs[0].modifie, false);
  assert.deepEqual(scene('Lie.galbescene'), scene('Avant-variante.galbescene'));

  const lie = scene('Lie.galbescene'), local = scene('Variante.galbescene');
  const liens = [{ origine: 1, objet: 2, propres: [] }, { origine: 2, objet: 3, propres: [] }];
  assert.equal(lie.actifs.length, 1);
  const manifeste = lie.actifs[0];
  assert.match(manifeste.etat, /^[a-f0-9]{64}$/);
  assert.deepEqual(manifeste, { id: 2, source, empreinte: ancienne, etat: manifeste.etat, version, liens });
  assert.equal(lie.objets.find(o => o.id === 3).parent, 2);
  assert.deepEqual([...local.actifs[0].liens[1].propres].sort(), ['nom', 'rgb']);
  for (const [champ, valeur] of Object.entries(variante.reglages)) assert.deepEqual(local.objets.find(o => o.id === 3)[champ], valeur);

  // La source change entre deux sessions réelles, avec les mêmes identifiants d’origine.
  const sourceMAJ = 'Revision.galbescene';
  session([mutation(construire(regler(2, { nom: 'Patte révisée', rgb: [1, 2, 3], p: [17, 0, 0] })), 0),
    sauver(sourceMAJ, 1)], source);
  fs.copyFileSync(fichier(sourceMAJ), fichier(source));
  const nouvelle = empreinte(source);
  assert.notEqual(nouvelle, ancienne);
  const maj = { action: 'actualiserActif', actif: 2, precedente: ancienne, empreinte: nouvelle };
  const actualisation = session([
    refus({ ...maj, precedente: faux }, 0), refus({ ...maj, empreinte: ancienne }, 0),
    refus(maj, 0, 0, limite), lecture(simuler(maj)), sauver('Avant-maj.galbescene', 0),
    refus(lier('Lie.galbescene', empreinte('Lie.galbescene')), 0),
    mutation(maj, 0), sauver('Actualise.galbescene', 1),
    lecture(simuler(detacher), 1), sauver('Avant-detacher.galbescene', 1),
    mutation(detacher, 1), sauver('Detache.galbescene', 2), lecture(lister, 2)
  ], 'Variante.galbescene');
  const rapportMAJ = actualisation.find(r => r?.action === 'actualiserActif' && r.applique);
  const listeDetachee = actualisation.at(-1);
  assert(rapportMAJ); assert.equal(rapportMAJ.empreinte, nouvelle);
  assert.deepEqual(scene('Avant-maj.galbescene'), local);
  const actualise = scene('Actualise.galbescene');
  assert.deepEqual(actualise, scene('Avant-detacher.galbescene'));
  assert.equal(actualise.actifs[0].empreinte, nouvelle);
  assert.notEqual(actualise.actifs[0].etat, local.actifs[0].etat);
  assert.deepEqual(actualise.actifs[0].liens, local.actifs[0].liens);
  const patte = actualise.objets.find(o => o.id === 3);
  assert.deepEqual(patte.p, [17, 0, 0]);
  for (const [champ, valeur] of Object.entries(variante.reglages)) assert.deepEqual(patte[champ], valeur);
  assert.deepEqual(listeDetachee.actifs, []);
  const detache = scene('Detache.galbescene');
  assert.equal(detache.actifs?.length || 0, 0);
  assert.deepEqual(detache.objets, actualise.objets);
  const [ , , restaure, , retire] = session([
    mutation(detacher, 0), mutation({ action: 'annuler' }, 1), lecture(lister, 2),
    mutation({ action: 'retablir' }, 2), lecture(lister, 3)
  ], 'Actualise.galbescene');
  assert.equal(restaure.actifs[0].empreinte, nouvelle);
  assert.deepEqual(retire.actifs, []);

  const [, listeModifiee] = session([
    mutation(construire(regler(2, { nom: 'Corps retouché' })), 0), lecture(lister, 1),
    sauver('Retouche.galbescene', 1), refus(maj, 1), sauver('Retouche-apres.galbescene', 1)
  ], 'Lie.galbescene');
  assert.equal(listeModifiee.actifs[0].modifie, true);
  assert.deepEqual(scene('Retouche.galbescene'), scene('Retouche-apres.galbescene'));

  const [ , , vide, etatPlein] = session([
    mutation(construire(...Array.from({ length: 63 }, (_, i) => cube('Objet ' + i))), 0),
    refus(lier(source, nouvelle), 1), lecture(lister, 1), lecture({ action: 'etat' }, 1)
  ]);
  assert.deepEqual(vide.actifs, []); assert.equal(etatPlein.objets, 63);

  const [, , listeGLB] = session([
    mutation(lier(glb, digestGLB), 0),
    refus({ action: 'actualiserActif', actif: 1, precedente: digestGLB, empreinte: digestGLB }, 1), lecture(lister, 1),
    sauver('Lie-glb.galbescene', 1)
  ]);
  const manifesteGLB = scene('Lie-glb.galbescene').actifs[0];
  assert.equal(manifesteGLB.version, 0); assert.equal(manifesteGLB.source, glb);
  assert.equal(manifesteGLB.liens.length, 2); assert.equal(manifesteGLB.empreinte, digestGLB);
  assert.equal(listeGLB.actifs[0].modifie, false);
  assert.equal(empreinte(source), nouvelle); assert.equal(empreinte(glb), digestGLB);
  console.log('Actifs locaux JSONL OK : empreintes, manifeste, variantes, actualisation, détachement, simulations, contrôles et refus atomiques.');
} finally {
  fs.rmSync(dossier, { recursive: true, force: true });
}
