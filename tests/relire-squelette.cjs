const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const agent = process.env.GALBE_AGENT || path.join(__dirname, '../dist/galbe-agent.cjs');
const exemple = path.join(__dirname, '../examples/Main.json');

function lireGlb(fichier) {
  const b = fs.readFileSync(fichier);
  assert.equal(b.toString('ascii', 0, 4), 'glTF');
  assert.equal(b.readUInt32LE(4), 2);
  assert.equal(b.readUInt32LE(8), b.length);
  const fin = 20 + b.readUInt32LE(12);
  const doc = JSON.parse(b.subarray(20, fin));
  assert.equal(b.toString('ascii', fin+4, fin+7), 'BIN');
  function lire(id) {
    const a = doc.accessors[id], vue = doc.bufferViews[a.bufferView];
    const [taille, methode] = {5121:[1,'readUInt8'], 5123:[2,'readUInt16LE'],
      5125:[4,'readUInt32LE'], 5126:[4,'readFloatLE']}[a.componentType];
    const n = {SCALAR:1, VEC3:3, VEC4:4, MAT4:16}[a.type];
    const debut = fin + 8 + (vue.byteOffset || 0) + (a.byteOffset || 0);
    return Array.from({length:a.count}, (_, i) => Array.from({length:n}, (_, j) =>
      b[methode](debut + i*(vue.byteStride || taille*n) + j*taille)));
  }
  return {doc, lire};
}

// Matrices glTF par colonnes. Les clés choisies tombent sur les échantillons de 30 Hz.
function transformer(m, p) {
  return [0,1,2,3].map(i => m[i]*p[0] + m[4+i]*p[1] + m[8+i]*p[2] + m[12+i]*p[3]);
}
function composer(a, b) {
  return [0,4,8,12].flatMap(i => transformer(a, b.slice(i,i+4)));
}
function matrice(noeud) {
  if (noeud.matrix) return noeud.matrix;
  const [x,y,z,w] = noeud.rotation || [0,0,0,1];
  const [a,b,c] = noeud.scale || [1,1,1];
  return [a*(1-2*(y*y+z*z)), a*2*(x*y+z*w), a*2*(x*z-y*w), 0,
    b*2*(x*y-z*w), b*(1-2*(x*x+z*z)), b*2*(y*z+x*w), 0,
    c*2*(x*z+y*w), c*2*(y*z-x*w), c*(1-2*(x*x+y*y)), 0,
    ...(noeud.translation || [0,0,0]), 1];
}

function verifier(fichier, objAuTemps) {
  const {doc,lire} = lireGlb(fichier);
  assert.equal(doc.skins.length, 1);
  const skin = doc.skins[0], inverse = lire(skin.inverseBindMatrices);
  assert.equal(inverse.length, skin.joints.length);
  const mesh = doc.nodes.find(n => n.skin === 0);
  const [primitive] = doc.meshes[mesh.mesh].primitives, attr = primitive.attributes;
  const pos = lire(attr.POSITION), joints = lire(attr.JOINTS_0), poids = lire(attr.WEIGHTS_0);
  const indices = lire(primitive.indices).flat();
  assert.equal(new Set(indices).size, pos.length);
  assert.equal(joints.length, pos.length);
  assert.equal(poids.length, pos.length);
  assert.ok(poids.some(ligne => ligne.filter(w => w > 0).length > 1));
  poids.forEach((ligne,i) => {
    assert.ok(ligne.every(w => w >= 0 && w <= 1));
    assert.ok(Math.abs(ligne.reduce((a,b) => a+b, 0) - 1) < 2e-6);
    assert.ok(joints[i].every(j => Number.isInteger(j) && j >= 0 && j < inverse.length));
  });
  const [anim] = doc.animations;
  const pistes = anim.channels.map(({target,sampler}) => {
    const {input,output} = anim.samplers[sampler];
    assert.equal(target.path, 'rotation');
    return {noeud:target.node, temps:lire(input).flat(), valeurs:lire(output)};
  });
  assert.ok(pistes.length > 0);
  let repos, ecartMax = 0, mouvement = 0;
  for (const image of [0,7,19,30,43,53,60]) {
    const temps = image/30, noeuds = doc.nodes.map(n => ({...n}));
    for (const piste of pistes) {
      const k = piste.temps.findIndex(t => Math.abs(t-temps) < 1e-6);
      assert.ok(k >= 0, 'Clé manquante à '+temps+' s');
      noeuds[piste.noeud].rotation = piste.valeurs[k];
    }
    const monde = [];
    function visiter(i, parent) {
      monde[i] = composer(parent, matrice(noeuds[i]));
      for (const enfant of noeuds[i].children || []) visiter(enfant, monde[i]);
    }
    for (const racine of doc.scenes[doc.scene || 0].nodes) visiter(racine, matrice({}));
    const liaisons = skin.joints.map((j,k) => composer(monde[j],inverse[k]));
    const calcule = pos.map((p,i) => {
      const resultat = [0,0,0];
      poids[i].forEach((w,k) => {
        if (!w) return;
        const q = transformer(liaisons[joints[i][k]], [...p,1]);
        for (let d=0; d<3; d++) resultat[d] += w*q[d];
      });
      return resultat;
    });
    if (!repos) repos = calcule;
    const sommets = [], coins = [];
    for (const ligne of objAuTemps(temps).split(/\r?\n/)) {
      if (ligne.startsWith('v ')) {
        const [x,y,z] = ligne.slice(2).trim().split(/\s+/).map(Number);
        sommets.push([x/1000,z/1000,-y/1000]);
      }
      if (ligne.startsWith('f ')) for (const coin of ligne.slice(2).trim().split(/\s+/))
        coins.push(Number(coin.split('/')[0])-1);
    }
    assert.equal(coins.length, indices.length);
    indices.forEach((i,k) => {
      const attendu = sommets[coins[k]];
      const ecart = Math.hypot(...calcule[i].map((x,d) => x-attendu[d]));
      assert.ok(ecart < 3e-7, 'Image '+image+', coin '+k+', écart '+ecart+' m');
      ecartMax = Math.max(ecartMax, ecart);
      mouvement = Math.max(mouvement, Math.hypot(...calcule[i].map((x,d) => x-repos[i][d])));
    });
  }
  assert.ok(mouvement > .001, 'Le geste doit déplacer la peau de plus de 1 mm');
  return ecartMax;
}

const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'galbe-peau-'));
try {
  function lancer(...args) {
    const r = spawnSync(process.execPath,[agent,...args],{encoding:'utf8'});
    if (r.error) throw r.error;
    assert.equal(r.status, 0, r.stderr || r.stdout);
  }
  const requete = path.join(dossier,'lot.json');
  const lot = JSON.parse(fs.readFileSync(exemple,'utf8'));
  for (const variante of ['exemple','transformée']) {
    const scene = path.join(dossier,variante+'.galbescene'), glb = path.join(dossier,variante+'.glb');
    if (variante === 'transformée') lot.etapes.push({action:'regler',objet:1,
      p:[33,-27,18],r:[11,-19,37],s:[1.2,.7,1.4]});
    fs.writeFileSync(requete, JSON.stringify(lot));
    lancer('--vide','--requete',requete,'--sortie',scene);
    lancer(scene,'--sortie',glb);
    const ecart = verifier(glb, t => {
      const obj = path.join(dossier,variante+'-'+t+'.obj');
      lancer(scene,'--temps',String(t),'--sortie',obj);
      return fs.readFileSync(obj,'utf8');
    });
    console.log('Relecture GLB/OBJ, main '+variante+', écart maximal '+ecart+' m.');
  }
} finally {
  fs.rmSync(dossier,{recursive:true,force:true});
}
