const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const contour = [[0,0], [30,0], [30,8], [10,8], [10,24], [0,24]];
const sommets = [3,11].flatMap(z => contour.map(([x,y]) => [x-7,y-5,z]));
const flancs = contour.flatMap((_,i) => {
  const j = (i+1) % contour.length;
  return [[i,j,j+6], [i,j+6,i+6]];
});
const abimes = flancs.map((face,i) => [0,3,7,10].includes(i) ? [...face].reverse() : face);
const couvercle = [[0,1,2], [0,2,3], [0,3,5], [3,4,5]];
const reference = [...flancs, ...couvercle.map(t => [...t].reverse()), ...couvercle.map(t => t.map(i => i+6))];

function ecrireOBJ(fichier, faces) {
  fs.writeFileSync(fichier, [...sommets.map(p => 'v '+p.join(' ')),
    ...faces.map(t => 'f '+t.map(i => i+1).join(' '))].join('\n')+'\n');
}

function lireGLB(fichier) {
  const b = fs.readFileSync(fichier), fin = 20+b.readUInt32LE(12);
  assert.deepEqual([b.toString('ascii',0,4), b.readUInt32LE(4), b.readUInt32LE(8),
    b.toString('ascii',16,20), b.toString('ascii',fin+4,fin+8), fin+8+b.readUInt32LE(fin)],
  ['glTF', 2, b.length, 'JSON', 'BIN\0', b.length]);
  const g = JSON.parse(b.subarray(20,fin)), bin = b.subarray(fin+8);
  const racines = g.scenes[g.scene ?? 0].nodes;
  assert.equal(racines.length, 1, 'Une seule pièce doit être visible');
  const noeud = g.nodes[racines[0]];
  assert.deepEqual(noeud.children ?? [], []);
  assert.deepEqual(noeud.translation ?? [0,0,0], [0,0,0]);
  assert.deepEqual(noeud.rotation ?? [0,0,0,1], [0,0,0,1]);
  assert.deepEqual(noeud.scale ?? [1,1,1], [1,1,1]);
  if (noeud.matrix) assert.deepEqual(noeud.matrix, [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]);
  const primitives = g.meshes[noeud.mesh].primitives;
  assert.equal(primitives.length, 1);
  const [p] = primitives;
  assert.equal(p.mode ?? 4, 4);

  function acces(id, type, formats, dimensions) {
    const a = g.accessors[id], vue = g.bufferViews[a.bufferView];
    assert.equal(a.type, type);
    assert.ok(formats.includes(a.componentType));
    const [taille, lire] = {5121:[1,'readUInt8'], 5123:[2,'readUInt16LE'],
      5125:[4,'readUInt32LE'], 5126:[4,'readFloatLE']}[a.componentType];
    const depart = vue.byteOffset ?? 0, decalage = a.byteOffset ?? 0, pas = vue.byteStride ?? dimensions*taille;
    assert.equal(vue.buffer, 0);
    assert.ok(depart+vue.byteLength <= bin.length);
    assert.ok(a.count > 0 && decalage+(a.count-1)*pas+dimensions*taille <= vue.byteLength);
    return Array.from({length:a.count}, (_,i) => Array.from({length:dimensions}, (_,d) =>
      bin[lire](depart+decalage+i*pas+d*taille)));
  }
  const points = acces(p.attributes.POSITION, 'VEC3', [5126], 3)
    .map(([x,y,z]) => [1000*x,-1000*z,1000*y]);
  const indices = acces(p.indices, 'SCALAR', [5121,5123,5125], 1).flat();
  assert.equal(indices.length%3, 0);
  return {points, faces:Array.from({length:indices.length/3}, (_,i) => indices.slice(3*i,3*i+3))};
}

function verifier({points,faces}) {
  // Les normales peuvent dédoubler les sommets du GLB. Rattacher chaque position à l'OBJ en mm.
  const origine = points.map(p => {
    const id = sommets.findIndex(s => s.every((v,k) => Math.abs(v-p[k]) <= 0.00001));
    assert.ok(id >= 0, 'Sommet déplacé ou ajouté');
    return id;
  });
  const cleFace = face => [...face].sort((a,b) => a-b).join(',');
  const initiales = new Set(abimes.map(cleFace)), vues = new Set(), utilises = new Set(), aretes = new Map();
  const airesDoubles = [0,0];
  let volumeSextuple = 0;
  for (const face of faces) {
    const ids = face.map(i => {
      assert.ok(Number.isInteger(i) && i>=0 && i<points.length, 'Indice hors limites');
      return origine[i];
    });
    ids.forEach(i => utilises.add(i));
    assert.equal(new Set(ids).size, 3, 'Triangle dégénéré');
    const cle = cleFace(ids);
    assert.ok(!vues.has(cle), 'Triangle dupliqué');
    vues.add(cle);
    const [a,b,c] = face.map(i => points[i]);
    const [ux,uy,uz] = b.map((v,k) => v-a[k]), [vx,vy,vz] = c.map((v,k) => v-a[k]);
    const nx = uy*vz-uz*vy, ny = uz*vx-ux*vz, nz = ux*vy-uy*vx;
    volumeSextuple += a[0]*nx+a[1]*ny+a[2]*nz;
    if (!initiales.has(cle)) {
      const haut = Number(ids[0] >= 6);
      assert.ok(ids.every(i => Number(i>=6)===haut), 'Triangle ajouté hors des ouvertures');
      assert.ok((haut ? nz : -nz)>0, 'Bouchon dégénéré ou inversé');
      airesDoubles[haut] += Math.abs(nz);
    }
    for (let k=0; k<3; k++) {
      const x = ids[k], y = ids[(k+1)%3], cleArete = [Math.min(x,y),Math.max(x,y)].join(',');
      const voisins = aretes.get(cleArete) ?? [];
      voisins.push(x<y ? 1 : -1);
      aretes.set(cleArete,voisins);
    }
  }
  assert.equal(utilises.size, sommets.length, 'Sommet source absent');
  assert.ok([...initiales].every(c => vues.has(c)), 'Face source perdue');
  for (const voisins of aretes.values()) {
    assert.equal(voisins.length, 2, 'Arête ouverte ou multiple');
    assert.equal(voisins[0]+voisins[1], 0, 'Faces voisines mal orientées');
  }
  const aire = 30*24-20*16;
  for (const double of airesDoubles) assert.ok(Math.abs(double/2-aire)<0.0001, 'Aire du bouchon');
  assert.ok(Math.abs(volumeSextuple/6-aire*8)<0.001, 'Volume signé de la pièce');
  assert.equal(faces.length, 20);
}

const dossier = fs.mkdtempSync(path.join(os.tmpdir(),'galbe-reparation-'));
const fichier = nom => path.join(dossier,nom);
function agent(...args) {
  const chemin = path.resolve(__dirname,'../dist/galbe-agent.cjs');
  const r = spawnSync(process.execPath,[chemin,...args],{cwd:dossier,input:'',encoding:'utf8'});
  assert.ifError(r.error);
  assert.equal(r.status, 0, r.stderr || r.stdout);
  assert.equal(JSON.parse(r.stdout).ok, true);
}

try {
  ecrireOBJ(fichier('reference.obj'),reference);
  agent('reference.obj','--sortie','reference.glb');
  verifier(lireGLB(fichier('reference.glb')));

  // L'orientation erronée conserve tous les sommets, triangles et incidences.
  const corrompue = reference.map((t,i) => i===1 ? [...t].reverse() : t);
  ecrireOBJ(fichier('corrompue.obj'),corrompue);
  agent('corrompue.obj','--sortie','corrompue.glb');
  assert.throws(() => verifier(lireGLB(fichier('corrompue.glb'))), /Faces voisines mal orientées/);
  console.log('Référence GLB fermée de 3 200 mm³ validée et GLB à un flanc inversé rejeté.');

  if (process.argv[2] !== '--analytique') {
    ecrireOBJ(fichier('equerre.obj'),abimes);
    const etape = {action:'reparer',objet:1,maxCotes:16,diametreMaxMm:100,erreurPlanMm:0.0001};
    fs.writeFileSync(fichier('requete.json'),JSON.stringify({action:'construire',etapes:[etape]}));
    agent('equerre.obj','--requete','requete.json','--sortie','piece.glb');
    verifier(lireGLB(fichier('piece.glb')));
    console.log('Équerre réparée : 12 sommets conservés, deux ouvertures concaves fermées, 20 triangles orientés, 3 200 mm³.');
  }
} finally {
  fs.rmSync(dossier,{recursive:true,force:true});
}
