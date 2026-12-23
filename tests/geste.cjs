const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const path = require('node:path');
const scene = require('../examples/Geste.json');
const main = require('../examples/Main.json');
const agent = process.env.GALBE_AGENT || path.resolve(__dirname, '../dist/galbe-agent.cjs');
const duree = 2.4, cadence = 30, images = Math.round(duree * cadence);
const os = scene.etapes.find(e => e.action === 'lier').os;
const mixage = scene.etapes.find(e => e.action === 'mixer');
const distance = (a, b) => Math.hypot(...a.map((x, i) => x - b[i]));
assert.deepEqual(os, main.etapes.find(e => e.action === 'lier').os);
assert.equal(mixage.actions.length, 2);
assert(mixage.actions.every(a => /^AN_/.test(a.nom)));

const requetes = [];
function demander(id, requete, revision = 1) { requetes.push({id, revision, requete}); }
demander('creation', scene, 0);
demander('cycle', {action:'mesurerMouvement', objet:1, temps:0, fin:duree, cadence, maxPasMm:7.5, maxRetourMm:0.001});
for (let i = 0; i <= images; i++) demander(i, {action:'mesurerPose', objet:1, temps:i/cadence});
// Sommet de l’avant-bras et sommet central de l’éminence thénar de la primitive main.
const temoin = {action:'mesurerMouvement', objet:1, temps:1.15, sommets:[19, 13099]};
demander('milieu', temoin);
demander('sans-pilote-de-forme', {action:'construire', etapes:[{...mixage,
  pilotes:mixage.pilotes.filter(p => p.canal !== 'forme.0')}]});
demander('meme-pose-sans-forme', temoin, 2);
const essai = spawnSync(process.execPath, [agent, '--session'], {
  input:requetes.map(r => JSON.stringify(r)).join('\n') + '\n',
  encoding:'utf8', maxBuffer:2 * 1024 * 1024, timeout:90000
});
assert.equal(essai.status, 0, essai.error?.message || essai.stderr);
const reponses = essai.stdout.trim().split('\n').map(l => JSON.parse(l));
assert.equal(reponses.length, requetes.length);
const rapports = new Map(reponses.map((r, i) => {
  assert.equal(r.id, requetes[i].id); assert(r.ok, r.erreur);
  return [r.id, r.rapport];
}));
const construction = rapports.get('creation');
const forme = construction.etapes.find(e => e.action === 'forme');
assert(forme.sommets > 0 && forme.sommets < 0.05 * construction.sommets);
const cycle = rapports.get('cycle');
assert.equal(cycle.echantillons, images + 1);
assert(cycle.pasMm > 1 && cycle.retourMm <= 0.001);

const doigts = [4, 8, 12, 16, 20], depart = rapports.get(0).os;
const pics = doigts.map(() => ({image:0, ecart:0}));
for (let i = 0; i <= images; i++) {
  const pose = rapports.get(i).os;
  assert.deepEqual(pose[0], depart[0]);
  for (const [j, bout] of doigts.entries()) {
    const ecart = distance(pose[bout].queue, os[bout].queue);
    if (ecart > pics[j].ecart) pics[j] = {image:i, ecart};
    if (j) assert(distance(pose[bout].queue, pose[doigts[j-1]].queue) > 25);
  }
  if (i === 0 || i === images) for (const [j, b] of pose.entries()) {
    assert(distance(b.tete, os[j].tete) < 1e-8 && distance(b.queue, os[j].queue) < 1e-8, b.nom);
  }
}
assert(pics.every(p => p.ecart > 45));
assert(pics.slice(2).every((p, i) => p.image < pics[i+1].image), 'Flexion de l’auriculaire vers l’index');
const active = rapports.get('milieu'), neutre = rapports.get('meme-pose-sans-forme');
assert.equal(cycle.canaux.formes[0], 0); assert(active.canaux.formes[0] > 0.95);
assert.equal(neutre.canaux.formes[0], 0); assert.deepEqual(active.canaux.os, neutre.canaux.os);
assert.deepEqual(active.sommets[0].p, neutre.sommets[0].p);
const relief = distance(active.sommets[1].p, neutre.sommets[1].p);
assert(relief > 2.8 && relief < 3.4, `Relief thénar de ${relief} mm`);
console.log(`Geste — ${cycle.echantillons} poses, pas maximal ${cycle.pasMm.toFixed(3)} mm, retour ${cycle.retourMm} mm, relief thénar ${relief.toFixed(2)} mm.`);
