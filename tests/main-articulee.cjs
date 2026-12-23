const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const scene = require('../examples/Main.json');
const solve = vm.runInNewContext(fs.readFileSync(__dirname + '/../studio/ossements.js', 'utf8') + '\nevaluerOs');
const distance = (a, b) => Math.hypot(...a.map((v, j) => v - b[j]));

assert.deepEqual(scene.etapes.filter(e => e.action === 'ajouter').map(e => e.forme), ['main']);
const rig = scene.etapes.find(e => e.action === 'lier');
assert.equal(rig.objet, 1);
assert.equal(rig.ik.length, 5);
const peaks = rig.ik.map(() => ({frame: 0, distance: 0}));
let worst = 0;
for (let frame = 0; frame <= 60; frame++) {
  const {poses, erreurs} = solve(rig, frame / 30);
  for (const [i, bone] of rig.os.entries()) {
    const {tete, queue} = poses[i];
    assert(Math.abs(distance(tete, queue) - distance(bone.tete, bone.queue)) < 1e-8, bone.nom);
    if (frame === 0 || frame === 60) {
      assert(distance(tete, bone.tete) < 1e-4 && distance(queue, bone.queue) < 1e-4, bone.nom);
    }
  }
  for (const [i, {chaine}] of rig.ik.entries()) {
    worst = Math.max(worst, erreurs[i].ecartMm);
    for (let k = 1; k < chaine.length; k++)
      assert(distance(poses[chaine[k - 1]].queue, poses[chaine[k]].tete) < 1e-8);
    const tip = chaine.at(-1), excursion = distance(poses[tip].queue, rig.os[tip].queue);
    if (excursion > peaks[i].distance) peaks[i] = {frame, distance: excursion};
    // La peau des doigts voisins doit conserver un interstice au-delà des jointures.
    if (i >= 2) {
      const voisin = rig.ik[i - 1].chaine;
      for (let k = 0; k < chaine.length; k++)
        assert(poses[chaine[k]].queue[0] - poses[voisin[k]].queue[0] > 15);
    }
  }
}
assert(worst < 1e-6, 'Écart IK maximal en mm : ' + worst);
assert(peaks.every(p => p.distance > 45), 'Chaque doigt doit se fléchir');
assert(new Set(peaks.map(p => p.frame)).size >= 4, 'Flexions décalées');
console.log('Main articulée : 61 poses, cinq doigts, écart IK maximal ' + worst.toExponential(2) + ' mm.');

// Contrôler aussi les triangles déformés, au-delà des points cibles du solveur.
const agent=process.env.GALBE_AGENT||require('node:path').join(__dirname,'../dist/galbe-agent.cjs');
const lignes=[{id:'main',revision:0,requete:scene}];
for(let id=0;id<=60;id++)lignes.push({id,requete:{action:'mesurer',temps:id/30,maxTriangles:28252,ferme:true}});
const essai=require('node:child_process').spawnSync(process.execPath,[agent,'--session'],{
  input:lignes.map(v=>JSON.stringify(v)).join('\n')+'\n',encoding:'utf8',timeout:90000
});
assert.equal(essai.status,0,essai.stderr);
const reponses=essai.stdout.trim().split('\n').map(l=>JSON.parse(l));
assert.equal(reponses.length,lignes.length);
const volumes=reponses.slice(1).map((r,i)=>{
  assert.ok(r.ok,r.erreur);assert.equal(r.id,i);assert.equal(r.revision,1);
  const m=r.rapport.objets[0];
  assert.equal(m.euler,2);assert.equal(m.triangles,28252);assert.ok(m.volumeSigneMm3>0);
  return m.volumeSigneMm3;
});
assert.equal(volumes[0],volumes.at(-1));
assert.ok(volumes.every(v=>Math.abs(v/volumes[0]-1)<.02));
console.log('Peau fermée sur 61 poses, variation de volume inférieure à 2 %.');
