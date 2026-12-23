const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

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

const cle = ids => [...ids].sort((a,b) => a-b).join(',');

// Grille cartésienne de chacune des six faces, indépendante du moteur de subdivision.
function reference(plie, divisions) {
  const points = [], indices = new Map(), cellules = [];
  function sommet(p) {
    const k = p.join(',');
    if (!indices.has(k)) {
      indices.set(k,points.length);
      const n = p.filter(v => v!==0).length;
      const facteur = plie ? 1 : [0,1,3/4,5/9][n];
      points.push(p.map(v => v*15*facteur/divisions));
    }
    return indices.get(k);
  }
  for (let axe=0; axe<3; axe++) for (const sens of [-1,1]) {
    function coin(u,v) {
      const p = [0,0,0];
      p[axe] = sens*divisions;
      p[(axe+1)%3] = u;
      p[(axe+2)%3] = sens*v;
      return sommet(p);
    }
    for (let u=-divisions; u<divisions; u+=2) for (let v=-divisions; v<divisions; v+=2) {
      cellules.push([coin(u,v),coin(u+2,v),coin(u+2,v+2),coin(u,v+2)]);
    }
  }
  return {points,cellules,plie};
}

function verifier(mesh, ref) {
  const {points,faces} = mesh, {cellules,plie} = ref;
  assert.equal(faces.length,2*cellules.length,'Nombre de triangles');
  const ids = points.map(p => {
    const i = ref.points.findIndex(q => p.every((v,k) => Math.abs(v-q[k])<=0.00001));
    assert.ok(i>=0,'Position hors du cube analytique');
    return i;
  });
  const proprietaire = new Map(), parCellule = cellules.map(() => []);
  cellules.forEach((quad,i) => quad.forEach((_,j) => {
    proprietaire.set(cle(quad.filter((_,k) => k!==j)),i);
  }));
  const utilises = new Set(), aretes = new Map();
  let volume = 0, trianglesCoinCentre = 0;
  for (const face of faces) {
    const t = face.map(i => {
      assert.ok(Number.isInteger(i) && i>=0 && i<points.length,'Indice hors limites');
      utilises.add(ids[i]);
      return ids[i];
    });
    const cellule = proprietaire.get(cle(t));
    assert.ok(cellule!==undefined,'Triangle hors de sa cellule');
    parCellule[cellule].push(cle(t));
    const [a,b,c] = face.map(i => points[i]);
    const det = a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]);
    assert.ok(det>0,'Triangle inversé ou dégénéré');
    volume += det/6;
    if (!plie) {
      const dimensions = t.map(i => ref.points[i].filter(v => v!==0).length);
      if (dimensions.includes(1) && dimensions.includes(3)) trianglesCoinCentre++;
    }
    for (let i=0; i<3; i++) {
      const x=t[i], y=t[(i+1)%3], k=cle([x,y]);
      const e=aretes.get(k) ?? {nombre:0,bilan:0};
      e.nombre++;
      e.bilan += x<y ? 1 : -1;
      aretes.set(k,e);
    }
  }
  assert.equal(utilises.size,ref.points.length,'Sommet analytique absent');
  for (const patch of parCellule) {
    assert.equal(patch.length,2,'Cellule incomplète');
    assert.notEqual(patch[0],patch[1],'Triangle dupliqué');
  }
  for (const e of aretes.values()) assert.deepEqual(e,{nombre:2,bilan:0},'Surface ouverte ou mal raccordée');
  // Sur une cellule lisse non plane, la diagonale coin-centre donne 1875/4 mm³,
  // et la diagonale entre points d'arête donne 7875/16 mm³ (deux tétraèdres d'apex O).
  const n=trianglesCoinCentre/2;
  const attendu=plie ? 30**3 : n*1875/4+(24-n)*7875/16;
  assert.ok(Math.abs(volume-attendu)<0.01,'Volume signé incohérent');
}

const lisse = reference(false,2), plie = reference(true,2), plieDeux = reference(true,4);
assert.deepEqual([lisse.points.length,lisse.cellules.length,plieDeux.points.length,plieDeux.cellules.length],[26,24,98,96]);

// Numérotation de première rencontre sur les triangles du cube de 30 mm.
// Les côtés des six quads sont les douze plis, les diagonales restent exclues.
const panneaux = [[3,2,1,0],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]];
const cotes=new Set(), toutes=new Set();
for (const q of panneaux) {
  q.forEach((a,i) => cotes.add(cle([a,q[(i+1)%4]])));
  for (const t of [[q[0],q[1],q[2]],[q[0],q[2],q[3]]]) {
    t.forEach((a,i) => toutes.add(cle([a,t[(i+1)%3]])));
  }
}
const plis = [...toutes].flatMap((a,i) => cotes.has(a) ? [i] : []);
assert.equal(toutes.size,18);
assert.equal(plis.length,12);

const dossier = fs.mkdtempSync(path.join(os.tmpdir(),'galbe-catmull-'));
const fichier = nom => path.join(dossier,nom);
function agent(...args) {
  const chemin = path.resolve(__dirname,'../dist/galbe-agent.cjs');
  const r = spawnSync(process.execPath,[chemin,...args],{cwd:dossier,input:'',encoding:'utf8'});
  assert.ifError(r.error);
  assert.equal(r.status,0,r.stderr || r.stdout);
  assert.equal(JSON.parse(r.stdout).ok,true);
}

function temoin(ref,inverser=false) {
  const faces = ref.cellules.flatMap(([a,b,c,d],i) =>
    i%2 ? [[a,b,c],[a,c,d]] : [[a,b,d],[b,c,d]]);
  if (inverser) faces[0].reverse();
  fs.writeFileSync(fichier('reference.obj'),[...ref.points.map(p => 'v '+p.join(' ')),
    ...faces.map(t => 'f '+t.map(i => i+1).join(' '))].join('\n')+'\n');
  fs.rmSync(fichier('reference.glb'),{force:true});
  agent('reference.obj','--sortie','reference.glb');
  verifier(lireGLB(fichier('reference.glb')),ref);
}

try {
  for (const ref of [lisse,plie,plieDeux]) temoin(ref);
  assert.throws(() => temoin(lisse,true),/Triangle inversé/);
  console.log('Trois références GLB validées. Un triangle inversé dans la référence lisse est détecté.');
  if (process.argv[2]!=='--analytique') {
    for (const [ref,niveaux] of [[lisse,1],[plie,1],[plieDeux,2]]) {
      const etapes = [{action:'ajouter',forme:'cube'},
        {action:'catmullClark',objet:1,niveaux,attendu:6,plis:ref.plie ? plis : []}];
      fs.writeFileSync(fichier('requete.json'),JSON.stringify({action:'construire',etapes}));
      fs.rmSync(fichier('piece.glb'),{force:true});
      agent('--vide','--requete','requete.json','--sortie','piece.glb');
      verifier(lireGLB(fichier('piece.glb')),ref);
      console.log('Cube '+(ref.plie ? 'à douze plis' : 'lisse')+' au niveau '+niveaux+' validé en GLB.');
    }
  }
} finally {
  fs.rmSync(dossier,{recursive:true,force:true});
}
