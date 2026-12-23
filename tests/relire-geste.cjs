const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const agent = process.env.GALBE_AGENT || path.join(__dirname, '../dist/galbe-agent.cjs');
const exemple = path.join(__dirname, '../examples/Geste.json');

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

// Matrices glTF par colonnes.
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

function interpoler(a, b, u, rotation) {
  let gauche = 1-u, droite = u;
  if (rotation) {
    // Pour LINEAR glTF, deux quaternions suivent le plus court arc de la sphère.
    const produit = a.reduce((s,v,i) => s+v*b[i], 0);
    const angle = Math.acos(Math.min(1, Math.abs(produit)));
    if (angle > 1e-6) {
      gauche = Math.sin((1-u)*angle)/Math.sin(angle);
      droite = Math.sin(u*angle)/Math.sin(angle);
    }
    if (produit < 0) droite = -droite;
  }
  const p = a.map((v,i) => gauche*v+droite*b[i]);
  return rotation ? p.map(v => v/Math.hypot(...p)) : p;
}

function lireObj(texte) {
  const pos = [], coins = [];
  for (const ligne of texte.split(/\r?\n/)) {
    if (ligne.startsWith('v ')) {
      const [x,y,z] = ligne.slice(2).trim().split(/\s+/).map(Number);
      pos.push([x/1000,z/1000,-y/1000]);
    }
    if (ligne.startsWith('f ')) for (const coin of ligne.slice(2).trim().split(/\s+/))
      coins.push(Number(coin.split('/')[0])-1);
  }
  assert.equal(new Set(coins).size, pos.length);
  return coins.map(i => pos[i]);
}

function verifier(glb, objAuTemps) {
  const {doc,lire} = lireGlb(glb);
  assert.equal(doc.skins.length, 1);
  const skin = doc.skins[0], inverse = lire(skin.inverseBindMatrices);
  assert.equal(skin.joints.length, inverse.length);
  const porteur = doc.nodes.findIndex(n => n.skin === 0);
  const mesh = doc.meshes[doc.nodes[porteur].mesh];
  assert.equal(mesh.primitives.length, 1);
  const [primitive] = mesh.primitives, attr = primitive.attributes;
  const pos = lire(attr.POSITION), joints = lire(attr.JOINTS_0), influences = lire(attr.WEIGHTS_0);
  const formes = primitive.targets.map(cible => lire(cible.POSITION));
  const indices = lire(primitive.indices).flat();
  assert.equal(new Set(indices).size, pos.length);
  assert.ok(formes.length && formes.every(f => f.length === pos.length));
  assert.equal(doc.animations.length, 1);
  const [anim] = doc.animations;
  const pistes = anim.channels.map(({target,sampler}) => {
    const {input,output,interpolation='LINEAR'} = anim.samplers[sampler];
    assert.equal(interpolation, 'LINEAR');
    const temps = lire(input).flat();
    let valeurs = lire(output);
    if (target.path === 'weights') {
      assert.equal(target.node, porteur);
      assert.equal(doc.accessors[output].type, 'SCALAR');
      const poids = valeurs.flat(), n = formes.length;
      assert.equal(poids.length, temps.length*n);
      valeurs = temps.map((_,k) => poids.slice(k*n,(k+1)*n));
    } else {
      assert.equal(target.path, 'rotation');
      assert.ok(skin.joints.includes(target.node));
    }
    assert.equal(valeurs.length, temps.length);
    return {target,temps,valeurs};
  });
  assert.equal(pistes.filter(p => p.target.path === 'weights').length, 1);
  assert.ok(pistes.filter(p => p.target.path === 'rotation').length >= 2);

  let grille = 0, inter = 0, amplitudeForme = 0;
  let poidsRepos;
  for (const image of [0,7,19,30,37.5,47,63,72]) {
    const t = image/30, surGrille = Number.isInteger(image);
    const noeuds = doc.nodes.map(n => ({...n}));
    for (const {target,temps,valeurs} of pistes) {
      // Les dates des échantillons sont stockées en float32 dans le GLB.
      const k = temps.findIndex(v => v >= Math.fround(t));
      assert.ok(k >= 0);
      if (surGrille) {
        assert.equal(temps[k], Math.fround(t), 'Échantillon absent à '+t+' s');
        noeuds[target.node][target.path] = valeurs[k];
      } else {
        assert.ok(k > 0 && temps[k-1] < t && t < temps[k], 'La pose doit être entre deux clés');
        const u = (t-temps[k-1])/(temps[k]-temps[k-1]);
        noeuds[target.node][target.path] = interpoler(valeurs[k-1], valeurs[k], u, target.path === 'rotation');
      }
    }
    const poids = noeuds[porteur].weights;
    poidsRepos ??= poids;
    const monde = [];
    function visiter(i, parent) {
      monde[i] = composer(parent, matrice(noeuds[i]));
      for (const enfant of noeuds[i].children || []) visiter(enfant, monde[i]);
    }
    for (const i of doc.scenes[doc.scene ?? 0].nodes) visiter(i, matrice({}));
    const liaisons = skin.joints.map((j,k) => composer(monde[j],inverse[k]));
    const calcule = pos.map((base,i) => {
      const p = [...base,1], deltaAnime = [0,0,0];
      formes.forEach((f,j) => {
        for (let d=0; d<3; d++) {
          p[d] += poids[j]*f[i][d];
          deltaAnime[d] += (poids[j]-poidsRepos[j])*f[i][d];
        }
      });
      amplitudeForme = Math.max(amplitudeForme,Math.hypot(...deltaAnime));
      const sommet = [0,0,0];
      influences[i].forEach((w,k) => {
        if (!w) return;
        const q = transformer(liaisons[joints[i][k]],p);
        for (let d=0; d<3; d++) sommet[d] += w*q[d];
      });
      return sommet;
    });
    const attendu = lireObj(objAuTemps(t));
    assert.equal(attendu.length, indices.length);
    let erreur = 0;
    for (const [k,i] of indices.entries()) {
      const a = calcule[i], b = attendu[k];
      erreur = Math.max(erreur, 1000*Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]));
    }
    // À mi-image, le lecteur GLB interpole les échantillons des courbes Bézier de Galbe.
    assert.ok(erreur < (surGrille ? .0003 : .08), 'Image '+image+', écart maximal '+erreur+' mm');
    if (surGrille) grille = Math.max(grille, erreur);
    else inter = erreur;
  }
  assert.ok(amplitudeForme > .0001, 'Les poids animés doivent déplacer la forme de plus de 0,1 mm');
  return {grille,inter,coins:indices.length,amplitudeForme:amplitudeForme*1000};
}

module.exports = {lireGlb, transformer, composer, matrice, interpoler};

if (require.main === module) {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'galbe-geste-'));
  try {
    function lancer(...args) {
      const r = spawnSync(process.execPath,[agent,...args],{encoding:'utf8'});
      if (r.error) throw r.error;
      assert.equal(r.status, 0, r.stderr || r.stdout);
    }
    const requete = path.join(dossier,'geste.json'), scene = path.join(dossier,'geste.galbescene');
    const glb = path.join(dossier,'geste.glb');
    const lot = JSON.parse(fs.readFileSync(exemple,'utf8'));
    assert.ok(lot.etapes.some(e => e.action === 'mixer' && e.bandes.length >= 2));
    lot.etapes.push({action:'regler',objet:1,p:[33,-27,18],r:[11,-19,37],s:[1.2,.7,1.4]});
    fs.writeFileSync(requete, JSON.stringify(lot));
    lancer('--vide','--requete',requete,'--sortie',scene);
    lancer(scene,'--sortie',glb);
    const {grille,inter,coins,amplitudeForme} = verifier(glb, t => {
      const obj = path.join(dossier,'pose-'+t+'.obj');
      lancer(scene,'--temps',String(t),'--sortie',obj);
      return fs.readFileSync(obj,'utf8');
    });
    console.log('Geste GLB/OBJ, '+coins+' coins par pose, écart maximal sur grille '+grille+
      ' mm, entre deux images '+inter+' mm, amplitude de forme '+amplitudeForme+' mm.');
  } finally {
    fs.rmSync(dossier,{recursive:true,force:true});
  }
}
