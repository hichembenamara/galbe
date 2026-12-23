const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const dist = path.resolve(__dirname, '../dist');
const agent = process.env.GALBE_AGENT || path.join(dist, 'galbe-agent.cjs');
const json = fichier => JSON.parse(fs.readFileSync(fichier, 'utf8'));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'galbe-retour-glb-'));

function lancer(entree, sortie, ok = true) {
  const r = spawnSync(process.execPath, [agent, entree, '--sortie', sortie], {encoding:'utf8'});
  assert.ifError(r.error);
  assert.equal(r.status, ok ? 0 : 1, r.stderr || r.stdout);
  const bilan = JSON.parse(r.stdout);
  assert.equal(bilan.ok, ok);
  if (!ok) {
    assert(bilan.erreur);
    assert(!fs.existsSync(sortie), 'Fichier produit malgré le refus');
  }
}

function lire(fichier) {
  const b = fs.readFileSync(fichier), fin = 20 + b.readUInt32LE(12);
  assert.deepEqual([b.toString('ascii', 0, 4), b.readUInt32LE(4), b.readUInt32LE(8),
    b.toString('ascii', 16, 20), b.toString('ascii', fin+4, fin+8), fin+8+b.readUInt32LE(fin)],
    ['glTF', 2, b.length, 'JSON', 'BIN\0', b.length]);
  const doc = JSON.parse(b.subarray(20, fin));
  function vue(i) {
    const v = doc.bufferViews[i], debut = fin + 8 + (v.byteOffset ?? 0);
    return b.subarray(debut, debut + v.byteLength);
  }
  function flottants(i, type, largeur) {
    const a = doc.accessors[i], v = doc.bufferViews[a.bufferView], octets = vue(a.bufferView);
    assert.deepEqual([a.type, a.componentType], [type, 5126]);
    return Array.from({length:a.count}, (_, k) => Array.from({length:largeur}, (_, j) =>
      octets.readFloatLE((a.byteOffset ?? 0) + k*(v.byteStride ?? 4*largeur) + 4*j)));
  }
  return {doc, vue, flottants};
}

function retour(nom) {
  const entree = path.join(dist, nom+'.glb'), scene = path.join(tmp, nom+'.galbescene');
  const sortie = path.join(tmp, nom+'-retour.glb');
  lancer(entree, scene);
  lancer(scene, sortie);
  return {source:lire(entree), scene:json(scene), glb:lire(sortie)};
}

// Orion tourne autour de l'axe Z du GLB. Dans ce plan, SLERP suit le plus court arc.
function angle([x,y,z,w]) {
  assert(Math.hypot(x,y) < 1e-6, 'Rotation hors du plan de travail');
  return 2*Math.atan2(z,w);
}
function mesurerOrion({doc, vue, flottants}) {
  assert.equal(doc.nodes.length, 23);
  const objets = new Map(), parents = new Map();
  function visiter(i, parent) {
    assert(!parents.has(i), 'Double parent ou cycle');
    parents.set(i, parent);
    for (const enfant of doc.nodes[i].children || []) visiter(enfant, i);
  }
  for (const i of doc.scenes[doc.scene ?? 0].nodes) visiter(i, null);
  assert.equal(parents.size, doc.nodes.length);
  for (const [i,n] of doc.nodes.entries()) {
    assert(!objets.has(n.name));
    assert.deepEqual(n.scale ?? [1,1,1], [1,1,1]);
    assert.equal(n.matrix, undefined);
    const primitives = doc.meshes[n.mesh].primitives;
    assert.equal(primitives.length, 1);
    const [p] = primitives, mat = doc.materials[p.material];
    const sommets = flottants(p.attributes.POSITION, 'VEC3', 3);
    const axes = [0,1,2].map(j => sommets.map(p => p[j]*1000));
    const min = axes.map(a => Math.min(...a)), max = axes.map(a => Math.max(...a));
    let normale;
    if (mat.normalTexture) {
      const image = doc.images[doc.textures[mat.normalTexture.index].source];
      assert.equal(image.mimeType, 'image/png');
      assert(p.attributes.TEXCOORD_0 !== undefined && p.attributes.TANGENT !== undefined);
      normale = vue(image.bufferView);
    }
    objets.set(n.name, {min, max, angle:() => angle(n.rotation ?? [0,0,0,1]),
      position:(n.translation ?? [0,0,0]).map(x => 1000*x),
      parent:doc.nodes[parents.get(i)]?.name ?? null, triangles:doc.accessors[p.indices].count/3,
      pbr:mat.pbrMetallicRoughness, normale});
  }
  assert.equal(doc.animations.length, 1);
  const [a] = doc.animations, animes = [];
  for (const {target,sampler} of a.channels) {
    assert.equal(target.path, 'rotation');
    const {input,output,interpolation='LINEAR'} = a.samplers[sampler];
    assert.equal(interpolation, 'LINEAR');
    const temps = flottants(input, 'SCALAR', 1).flat(), angles = flottants(output, 'VEC4', 4).map(angle);
    assert.equal(temps.length, angles.length);
    assert.deepEqual([temps[0],temps.at(-1)], [0,4]);
    assert(temps.every((t,k) => !k || t > temps[k-1]));
    const nom = doc.nodes[target.node].name;
    animes.push(nom);
    objets.get(nom).angle = t => {
      const k = temps.findIndex(v => v >= t);
      if (k === 0) return angles[0];
      const delta = angles[k] - angles[k-1], arc = Math.atan2(Math.sin(delta),Math.cos(delta));
      return angles[k-1] + arc*(t-temps[k-1])/(temps[k]-temps[k-1]);
    };
  }
  assert.deepEqual(animes.sort(), ['Orion · épaule','Avant-bras','Poignet','Traverse'].sort());
  return objets;
}

function monde(objets, nom, t, [x,y,z]) {
  while (nom !== null) {
    const o = objets.get(nom), a = o.angle(t), c = Math.cos(a), s = Math.sin(a);
    [x,y,z] = [o.position[0]+c*x-s*y, o.position[1]+s*x+c*y, o.position[2]+z];
    nom = o.parent;
  }
  return [x,y,z];
}
const distance = (a,b) => Math.hypot(...a.map((v,i) => v-b[i]));

function verifierOrion({source,scene,glb}) {
  const avant = mesurerOrion(source), apres = mesurerOrion(glb);
  const reference = json(path.join(dist, 'Orion.galbescene'));
  const parId = new Map(scene.objets.map(o => [o.id,o.nom]));
  assert.equal(parId.size, 23);
  const recette = json(path.resolve(__dirname, '../examples/Orion.json'));
  const carte = recette.etapes.find(e => e.canal === 'normale').image;
  const cibles = recette.etapes.find(e => e.action === 'cinematique').cibles;
  let trajectoire = 0, dimensions = 0, triangles = 0;
  // 121 instants aux clés de construction et 60 entre les clés du GLB source.
  const temps = [...Array.from({length:121}, (_,k) => k/30),
    ...Array.from({length:60}, (_,k) => (8*k+0.5)/120)];
  for (const o of reference.objets) {
    const a = avant.get(o.nom), b = apres.get(o.nom);
    const importe = scene.objets.find(n => n.nom === o.nom);
    assert(importe && b, o.nom);
    const parent = reference.objets.find(n => n.id === o.parent)?.nom ?? null;
    assert.equal(importe.parent ? parId.get(importe.parent) : null, parent);
    assert.equal(a.parent, parent); assert.equal(b.parent, parent);
    for (const k of ['rgb','metal','rough']) assert.deepEqual(importe[k], o[k], o.nom+' '+k);
    assert.deepEqual(b.pbr, a.pbr);
    assert.deepEqual(b.normale, a.normale);
    if (o.nom === 'Ouïe') {
      assert(a.normale);
      assert.deepEqual(scene.textures[importe.carteNormale], carte);
    } else assert.equal(a.normale, undefined);
    assert.equal(b.triangles, a.triangles);
    triangles += a.triangles;
    dimensions = Math.max(dimensions, distance(a.min,b.min), distance(a.max,b.max));
    for (const t of temps) {
      for (const p of [[0,0,0], a.min, a.max]) {
        trajectoire = Math.max(trajectoire, distance(monde(avant,o.nom,t,p), monde(apres,o.nom,t,p)));
      }
    }
  }
  assert.equal(triangles, 4496);
  assert(dimensions < .001, 'Bornes locales : '+dimensions+' mm');
  assert(trajectoire <= .15, 'Trajectoire : '+trajectoire+' mm');
  for (const {t,p:[x,y,z]} of cibles) {
    assert(distance(monde(apres,'Poignet',t,[0,0,0]), [x,z,-y]) <= .15, 'Cible du poignet à '+t+' s');
  }
  console.log('Orion, 23 objets, '+triangles+' triangles et '+temps.length+' instants. Écarts maximaux : '+
    dimensions.toPrecision(4)+' mm sur les bornes, '+trajectoire.toPrecision(4)+' mm sur les trajectoires.');
}

try {
  const tronque = path.join(tmp, 'tronque.glb');
  fs.writeFileSync(tronque, fs.readFileSync(path.join(dist, 'Orion.glb')).subarray(0,-4));
  lancer(tronque, path.join(tmp, 'interdit.galbescene'), false);
  verifierOrion(retour('Orion'));
  const {scene,glb:{doc}} = retour('Helice');
  const pales = scene.objets.filter(o => o.nom === 'Pale');
  assert.equal(pales.length, 12);
  assert.equal(scene.bases.length, 4);
  assert(Number.isInteger(pales[0].base));
  assert(pales.every(o => o.base === pales[0].base));
  const noeuds = doc.nodes.filter(n => n.name === 'Pale');
  assert.equal(noeuds.length, 12);
  assert.equal(doc.meshes.length, 4);
  assert(noeuds.every(n => n.mesh === noeuds[0].mesh));
  console.log('Hélice, les 12 pales conservent une base et un maillage partagés.');
} finally {
  fs.rmSync(tmp, {recursive:true, force:true});
}
