const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {lireGlb, matrice, composer, transformer, interpoler} = require('./relire-geste.cjs');

const agent = path.resolve(process.env.GALBE_AGENT || path.join(__dirname, '../dist/galbe-agent.cjs'));
const exemple = nom => path.join(__dirname, '../examples', nom+'.json');

function verifier({doc,lire}, racines) {
  assert.equal(racines.length, 29);
  assert.equal(doc.nodes.filter(n => /^Capteur \d+$/.test(n.name)).length, 29);
  const copies = racines.map((_,k) => doc.nodes.findIndex(n => n.name === 'Capteur '+(k+1)));
  assert.ok(copies.every(i => i >= 0));
  const modele = doc.nodes[copies[0]].mesh;
  assert.ok(doc.meshes[modele]?.primitives.length > 0);
  assert.ok(copies.every(i => doc.nodes[i].mesh === modele));

  assert.equal(doc.skins.length, 1);
  const [skin] = doc.skins;
  const porteur = doc.nodes.findIndex(n => n.skin === 0);
  const main = doc.meshes[doc.nodes[porteur].mesh];
  assert.notEqual(main, doc.meshes[modele]);
  assert.equal(main.primitives.length, 1);
  const [primitive] = main.primitives;
  assert.equal(primitive.mode ?? 4, 4);
  const indices = lire(primitive.indices).flat(), attributs = primitive.attributes;
  const positions = lire(attributs.POSITION), influences = lire(attributs.WEIGHTS_0);
  const joints = lire(attributs.JOINTS_0), inverses = lire(skin.inverseBindMatrices);
  const formes = primitive.targets.map(c => lire(c.POSITION));
  const triangles = racines.map(({face,poids}) => {
    assert.ok(Number.isInteger(face) && face >= 0 && 3*face+2 < indices.length);
    assert.ok(poids.length === 3 && poids.every(v => v >= 0 && v <= 1));
    assert.ok(Math.abs(poids.reduce((s,v) => s+v,0)-1) < 1e-6);
    return indices.slice(3*face,3*face+3);
  });

  assert.equal(doc.animations.length, 1);
  const [animation] = doc.animations;
  const pistes = animation.channels.map(({target,sampler}) => {
    const {input,output,interpolation='LINEAR'} = animation.samplers[sampler];
    assert.equal(interpolation, 'LINEAR');
    const temps = lire(input).flat();
    assert.ok(temps.length && temps.every((v,k) => !k || v > temps[k-1]));
    let valeurs = lire(output);
    if (target.path === 'weights') {
      assert.equal(target.node, porteur);
      const n = formes.length, poids = valeurs.flat();
      assert.equal(poids.length, temps.length*n);
      valeurs = temps.map((_,k) => poids.slice(n*k,n*(k+1)));
    } else assert.ok(['translation','rotation','scale'].includes(target.path));
    assert.equal(valeurs.length, temps.length);
    return {target,temps,valeurs};
  });
  const varie = p => p.valeurs.some(a => a.some((v,d) => Math.abs(v-p.valeurs[0][d]) > 1e-4));
  assert.ok(pistes.some(p => p.target.path === 'weights' && varie(p)), 'Poids de forme immobiles');
  assert.ok(pistes.some(p => p.target.path === 'rotation' && skin.joints.includes(p.target.node) && varie(p)),
    'Articulations immobiles');

  let grille = 0, inter = 0;
  for (let demiImage=0; demiImage<=144; demiImage++) {
    const t = Math.fround(demiImage/60);
    const noeuds = doc.nodes.map(n => ({...n}));
    for (const {target,temps,valeurs} of pistes) {
      const k = temps.findIndex(v => v >= t);
      let valeur;
      if (k < 0) valeur = valeurs.at(-1);
      else if (k === 0 || temps[k] === t) valeur = valeurs[k];
      else valeur = interpoler(valeurs[k-1], valeurs[k], (t-temps[k-1])/(temps[k]-temps[k-1]),
        target.path === 'rotation');
      noeuds[target.node][target.path] = valeur;
    }
    const monde = [];
    function visiter(i, parent) {
      monde[i] = composer(parent,matrice(noeuds[i]));
      for (const enfant of noeuds[i].children || []) visiter(enfant,monde[i]);
    }
    for (const i of doc.scenes[doc.scene ?? 0].nodes) visiter(i,matrice({}));
    const liaisons = skin.joints.map((j,k) => composer(monde[j],inverses[k]));
    function deformer(i) {
      const p = [...positions[i],1];
      formes.forEach((f,j) => {
        for (let d=0; d<3; d++) p[d] += noeuds[porteur].weights[j]*f[i][d];
      });
      const sommet = [0,0,0];
      influences[i].forEach((w,k) => {
        if (!w) return;
        const q = transformer(liaisons[joints[i][k]],p);
        for (let d=0; d<3; d++) sommet[d] += w*q[d];
      });
      return sommet;
    }
    for (const [k,triangle] of triangles.entries()) {
      const coins = triangle.map(deformer), poids = racines[k].poids;
      const origine = monde[copies[k]].slice(12,15);
      const ecart = 1000*Math.hypot(...origine.map((v,d) =>
        v-coins.reduce((s,p,j) => s+p[d]*poids[j],0)));
      const entre = demiImage%2 === 1;
      assert.ok(ecart < (entre ? .3 : .002), 'Décalage Capteur '+(k+1)+' à '+t+' s : '+ecart+' mm');
      if (entre) inter = Math.max(inter,ecart);
      else grille = Math.max(grille,ecart);
    }
  }
  return {grille,inter};
}

const dossier = fs.mkdtempSync(path.join(os.tmpdir(),'galbe-ancrages-'));
try {
  function lancer(...args) {
    return JSON.parse(execFileSync(process.execPath,[agent,...args],{encoding:'utf8'}));
  }
  const scene = path.join(dossier,'Geste.galbescene'), fichier = path.join(dossier,'Capteurs.glb');
  lancer('--vide','--requete',exemple('Geste'),'--sortie',scene);
  const rapport = lancer(scene,'--requete',exemple('Capteurs'),'--sortie',fichier);
  const {apercu} = rapport.etapes.find(e => e.action === 'garnir');
  const glb = lireGlb(fichier);
  const {grille,inter} = verifier(glb,apercu);
  const a = glb.doc.nodes.find(n => n.name === 'Capteur 1');
  const b = glb.doc.nodes.find(n => n.name === 'Capteur 2');
  [a.name,b.name] = [b.name,a.name];
  assert.throws(() => verifier(glb,apercu), /Décalage Capteur/);
  console.log('29 capteurs sur 1 maillage partagé. Maximum sur 73 poses : '+grille+
    ' mm, sur 72 mi-intervalles : '+inter+' mm. Permutation de deux capteurs détectée.');
} finally {
  fs.rmSync(dossier,{recursive:true,force:true});
}
