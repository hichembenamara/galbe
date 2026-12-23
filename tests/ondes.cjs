const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');

const agent = process.env.GALBE_AGENT || path.join(__dirname, '../dist/galbe-agent.cjs');
const exemple = path.join(__dirname, '../examples/Ondes.json');
const champsPhases = ['Relief', 'Phase1', 'Phase2', 'Phase3'];
const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'galbe-ondes-'));
try {
  const scene = path.join(dossier, 'ondes.galbescene'), glb = path.join(dossier, 'ondes.glb');
  for (const args of [['--vide','--requete',exemple,'--sortie',scene], [scene,'--sortie',glb]])
    execFileSync(process.execPath, [agent,...args], {cwd:dossier,timeout:120000});
  const direct = path.join(dossier, 'direct.glb'), requete = JSON.parse(fs.readFileSync(exemple));
  const mouvement = {action:'mesurerMouvement',objet:1,temps:0,fin:2,cadence:24,maxRetourMm:0,maxPasMm:.35};
  const controles = [{action:'mesurer',maxTriangles:18000},mouvement,
    {action:'mesurerCadrage',largeur:560,temps:.66,margePx:30}];
  const commandes = [
    {revision:0,requete,controles:[{action:'mesurer',maxTriangles:17000}]},
    {revision:0,requete:{...requete,action:'simuler',operation:'construire'},controles},
    {revision:0,requete,controles},
    {revision:1,requete:{action:'exporter',nom:'direct.glb'}}
  ].map((q,id)=>JSON.stringify({id,...q})+'\n').join('');
  const lignes=execFileSync(process.execPath,[agent,'--session','--dossier','.'],
    {cwd:dossier,timeout:120000,input:commandes,encoding:'utf8'}).trim().split('\n').map(l=>JSON.parse(l));
  assert.deepEqual(lignes.map(r=>[r.ok,r.revision]),[[false,0],[true,0],[true,1],[true,1]]);
  assert.deepEqual(lignes[1].rapport.controles,lignes[2].rapport.controles);
  const mesure=lignes[2].rapport.controles[1];
  assert.equal(mesure.echantillons,49);
  assert.equal(mesure.retourMm,0);
  const retour=JSON.parse(execFileSync(process.execPath,[agent,glb],{input:JSON.stringify(mouvement),cwd:dossier,timeout:120000}));
  assert(Math.abs(retour.pasMm-mesure.pasMm)<1e-6);
  assert(fs.readFileSync(direct).equals(fs.readFileSync(glb)), 'Le passage par le projet a changé le GLB');
  const fichier = JSON.parse(fs.readFileSync(scene));
  const bassin = fichier.objets.find(o => o.id === 1);
  assert.equal(bassin.nom, 'Bassin');
  const base = fichier.bases ? fichier.bases[bassin.base] : bassin.base;
  const n = base.pos.length / 3;
  assert.equal(n, 7921);
  function valeurs(nom, type = 'nombre') {
    const champ = base.attributs.champs.find(c => c.nom === nom);
    assert.equal(champ.mode, 'sommets');
    assert.equal(champ.type, type);
    assert.equal(champ.valeurs.length, n);
    assert.ok(champ.valeurs.every(v => v >= 0 && v <= 1));
    return champ.valeurs;
  }
  const phases = champsPhases.map(nom => valeurs(nom));
  const cretes = valeurs('Cretes', 'selection');
  assert.ok(cretes.includes(0) && cretes.includes(1));
  for (let i=0; i<n; i++) {
    assert.ok(Math.abs(base.pos[3*i+2] - 4.2*phases[0][i]) < 1e-8);
    assert.equal(cretes[i], Number(phases[0][i] >= .6));
  }
  const formes = requete.etapes.filter(e => e.objet === 1 && e.action === 'forme');
  assert.deepEqual(formes.map(e => e.influence), champsPhases);
  assert.equal(bassin.formes.length, formes.length);
  formes.forEach(({nom,delta}, k) => {
    const f = bassin.formes.find(f => f.nom === nom);
    assert.equal(f.indices.length, n);
    assert.equal(new Set(f.indices).size, n);
    assert.equal(f.delta.length, 3*n);
    f.indices.forEach((s,j) => {
      for (let d=0; d<3; d++) assert.ok(Math.abs(f.delta[3*j+d] - delta[d]*phases[k][s]) < 1e-8);
    });
    assert.ok(phases[k].some((v,i) => 4.2*Math.abs(v-phases[(k+1)%4][i]) > 1), 'Deux phases trop proches');
  });

  const lecteur = {TextDecoder};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../studio/conteneur-glb.js'), 'utf8'), lecteur);
  const {doc,acces} = lecteur.lireConteneurGLB(fs.readFileSync(glb));
  const noeud = doc.nodes.findIndex(o => o.name === bassin.nom && o.mesh !== undefined);
  const maillage = doc.meshes[doc.nodes[noeud].mesh];
  assert.equal(maillage.primitives.length, 1);
  const [p] = maillage.primitives;
  const pos = acces(p.attributes.POSITION, 'VEC3', [5126]);
  const coins = acces(p.indices, 'SCALAR', [5121,5123,5125]);
  assert.equal(coins.length, base.faces.length);
  assert.equal(new Set(base.faces).size, n);
  assert.equal(p.targets.length, 4);
  const cibles = p.targets.map(c => acces(c.POSITION, 'VEC3', [5126]));
  assert.ok(cibles.every(c => c.length === pos.length));
  const [animation] = doc.animations;
  const pistes = animation.channels.filter(c => c.target.node === noeud && c.target.path === 'weights');
  assert.equal(pistes.length, 1);
  const {input,output,interpolation='LINEAR'} = animation.samplers[pistes[0].sampler];
  assert.equal(interpolation, 'LINEAR');
  const temps = acces(input, 'SCALAR', [5126]), poids = acces(output, 'SCALAR', [5126]);
  assert.equal(poids.length, 4*temps.length);
  assert.ok(temps.every((t,i) => !i || t > temps[i-1]));
  assert.equal(temps[0], 0);
  assert.equal(temps.at(-1), 2);
  assert.ok(poids.slice(0,4).every(v => v===0) && poids.slice(-4).every(v => v===0), 'Retour exact au repos');
  for (const [i,t] of temps.entries()) {
    // La première cible efface le relief initial pendant que les trois autres se relaient.
    const reference = [Math.min(1,2*t,4-2*t), ...[1,2,3].map(k => Math.max(0,1-Math.abs(2*t-k)))];
    for (let k=0; k<4; k++)
      assert.ok(Math.abs(poids[4*i+k]-reference[k]) < 4e-7, `Poids de la forme ${k} à ${t} s`);
  }
  const poses = [phases[0], phases[1], phases[2], phases[3], phases[0]];
  let erreurMax = 0;
  for (const t of [0,.25,.5,.75,1,1.25,1.5,1.75,2]) {
    const droite = temps.findIndex(v => v >= t), gauche = temps[droite] === t ? droite : droite-1;
    const u = gauche === droite ? 0 : (t-temps[gauche])/(temps[droite]-temps[gauche]);
    const w = cibles.map((_,k) => (1-u)*poids[4*gauche+k] + u*poids[4*droite+k]);
    const a = Math.floor(t*2), b = Math.ceil(t*2), f = t*2-a;
    for (let i=0; i<coins.length; i++) {
      const s = base.faces[i], j = 3*coins[i];
      const z = 4.2*((1-f)*poses[a][s]+f*poses[b][s]);
      // Les coins glTF sont en mètres, avec Y vertical et -Z vers l’avant de Galbe.
      const attendu = [base.pos[3*s], z, -base.pos[3*s+1]];
      for (let d=0; d<3; d++) {
        let v = pos[j+d];
        for (let k=0; k<4; k++) v += w[k]*cibles[k][j+d];
        erreurMax = Math.max(erreurMax, Math.abs(1000*v-attendu[d]));
      }
    }
    assert.ok(erreurMax < .00001, `À ${t} s, écart maximal ${erreurMax} mm`);
  }
  console.log(`Ondes : ${n} sommets, ${coins.length} coins vérifiés sur neuf poses, écart maximal ${erreurMax} mm.`);
} finally {
  fs.rmSync(dossier, {recursive:true,force:true});
}
