const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');

function lireGlb(fichier) {
  const b = fs.readFileSync(fichier), fin = 20 + b.readUInt32LE(12);
  assert.equal(b.toString('ascii', 0, 4), 'glTF');
  assert.equal(b.readUInt32LE(4), 2);
  assert.equal(b.readUInt32LE(8), b.length);
  assert.equal(b.toString('ascii', 16, 20), 'JSON');
  assert.equal(b.toString('ascii', fin+4, fin+8), 'BIN\0');
  assert.equal(b.readUInt32LE(fin), b.length-fin-8);
  const doc = JSON.parse(b.subarray(20, fin));
  function acces(id, type, composants) {
    const a = doc.accessors[id], v = doc.bufferViews[a.bufferView];
    assert.equal(a.type, type);
    assert.ok(composants.includes(a.componentType));
    assert.equal(v.buffer, 0);
    const [taille, lire] = {5121:[1,'readUInt8'], 5123:[2,'readUInt16LE'],
      5125:[4,'readUInt32LE'], 5126:[4,'readFloatLE']}[a.componentType];
    const n = type === 'VEC3' ? 3 : 1, pas = v.byteStride || taille*n;
    const debut = a.byteOffset || 0;
    assert.ok(a.count > 0 && debut + (a.count-1)*pas + n*taille <= v.byteLength);
    return Array.from({length:a.count}, (_,i) => Array.from({length:n}, (_,j) =>
      b[lire](fin+8 + (v.byteOffset||0) + debut + i*pas + j*taille)));
  }
  return {doc, acces};
}

function mesurer(points, indices) {
  assert.ok(indices.length && indices.length % 3 === 0);
  // Les normales et les UV peuvent dédoubler un sommet à l'export.
  const uniques = new Map(), aretes = new Map();
  const sommets = points.map(p => {
    assert.ok(p.every(Number.isFinite));
    const cle = p.join(',');
    if (!uniques.has(cle)) uniques.set(cle, uniques.size);
    return uniques.get(cle);
  });
  let somme = 0;
  for (let i=0; i<indices.length; i+=3) {
    const coins = indices.slice(i,i+3);
    for (const j of coins) assert.ok(Number.isInteger(j) && j>=0 && j<points.length);
    const [a,b,c] = coins.map(j => points[j]);
    const ux=b[0]-a[0], uy=b[1]-a[1], uz=b[2]-a[2];
    const vx=c[0]-a[0], vy=c[1]-a[1], vz=c[2]-a[2];
    const nx=uy*vz-uz*vy, ny=uz*vx-ux*vz, nz=ux*vy-uy*vx;
    assert.ok(nx || ny || nz, 'Triangle dégénéré');
    somme += a[0]*nx + a[1]*ny + a[2]*nz;
    for (let k=0; k<3; k++) {
      const x=sommets[coins[k]], y=sommets[coins[(k+1)%3]];
      const cle = Math.min(x,y)+','+Math.max(x,y);
      const arete = aretes.get(cle) || {nombre:0, bilan:0};
      arete.nombre++;
      arete.bilan += x<y ? 1 : -1;
      aretes.set(cle, arete);
    }
  }
  for (const [cle,e] of aretes) {
    assert.ok(e.nombre===2 && e.bilan===0, 'Arête ouverte, multiple ou mal orientée '+cle);
  }
  return somme/6;
}

function verifierCalcul() {
  const points = [[3,4,5],[5,4,5],[3,7,5],[3,4,9],[3,4,5]];
  const faces = [0,2,1, 4,1,3, 0,3,2, 1,2,3];
  assert.equal(mesurer(points,faces), 4);
  assert.equal(mesurer(points,faces.slice().reverse()), -4);
  assert.throws(() => mesurer(points,faces.slice(3)), /Arête/);
  assert.throws(() => mesurer(points,[...faces,...faces]), /Arête/);
}

function verifier(dossier, nom, action) {
  const exemple = path.join(__dirname,'../examples',nom+'.json');
  const etape = JSON.parse(fs.readFileSync(exemple)).etapes[0];
  assert.equal(etape.action, action);
  const fichier = path.join(dossier,nom+'.glb');
  const agent = process.env.GALBE_AGENT || path.join(__dirname,'../dist/galbe-agent.cjs');
  execFileSync(process.execPath,[agent,'--requete',exemple,'--sortie',fichier]);
  const {doc,acces} = lireGlb(fichier);
  const id = doc.nodes.findIndex(n => n.name===etape.nom && n.mesh!==undefined);
  assert.ok(doc.scenes[doc.scene??0].nodes.includes(id), 'Objet absent des racines');
  const noeud = doc.nodes[id], mesh = doc.meshes[noeud.mesh];
  assert.deepEqual(noeud.scale??[1,1,1], [1,1,1]);
  assert.deepEqual(noeud.translation??[0,0,0], [0,0,0]);
  assert.deepEqual(noeud.rotation??[0,0,0,1], [0,0,0,1]);
  if (noeud.matrix) assert.deepEqual(noeud.matrix,[1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]);
  assert.equal(mesh.primitives.length, 1);
  const [p] = mesh.primitives;
  assert.equal(p.mode??4, 4);
  const positions = acces(p.attributes.POSITION,'VEC3',[5126]);
  const indices = acces(p.indices,'SCALAR',[5121,5123,5125]).flat();
  if (action==='fumee') {
    assert.equal(doc.animations?.length??0, 0);
    assert.equal(p.targets?.length??0, 0);
    const volume = mesurer(positions,indices)*1e9;
    assert.ok(Number.isFinite(volume) && volume>0);
    console.log(nom+' : '+indices.length/3+' triangles fermés, volume signé '+volume.toFixed(3)+' mm³.');
    return;
  }
  assert.equal(etape.poses, 8);
  assert.equal(p.targets.length, 8);
  const formes = p.targets.map(c => acces(c.POSITION,'VEC3',[5126]));
  for (const f of formes) assert.equal(f.length, positions.length);
  assert.equal(doc.animations.length, 1);
  const [animation] = doc.animations;
  const pistes = animation.channels.filter(c => c.target.node===id && c.target.path==='weights');
  assert.equal(pistes.length, 1);
  const piste = animation.samplers[pistes[0].sampler];
  assert.equal(piste.interpolation??'LINEAR','LINEAR');
  const temps = acces(piste.input,'SCALAR',[5126]).flat();
  const valeurs = acces(piste.output,'SCALAR',[5126]).flat();
  assert.equal(valeurs.length, temps.length*8);
  assert.equal(temps[0], 0);
  assert.equal(temps.at(-1), Math.fround(etape.duree));
  assert.ok(temps.every((t,k) => Number.isFinite(t) && (!k || t>temps[k-1])));
  assert.deepEqual(noeud.weights??mesh.weights??Array(8).fill(0), Array(8).fill(0));
  let erreurMax = 0;
  for (let k=0; k<=8; k++) {
    const tempsPose = Math.fround(k*etape.duree/8), i = temps.indexOf(tempsPose);
    assert.ok(i>=0, 'Clé absente à '+tempsPose+' s');
    const poids = valeurs.slice(i*8,(i+1)*8);
    assert.ok(poids.every((v,j) => Math.abs(v-Number(j+1===k))<1e-6), 'Poids de la pose '+k);
    const points = positions.map((p,j) => p.map((v,d) =>
      formes.reduce((s,f,l) => s+poids[l]*f[j][d], v)));
    const volume = mesurer(points,indices)*1e9;
    const attendu = etape.taille**2*etape.hauteur + etape.apport*Math.min(k/4,1);
    const erreur = Math.abs(volume-attendu)/attendu;
    assert.ok(erreur<=1e-5, nom+' pose '+k+' : '+volume+' mm³, attendu '+attendu+' mm³');
    erreurMax = Math.max(erreurMax, erreur);
  }
  console.log(nom+' : repos et 8 poses, écart relatif maximal '+erreurMax.toExponential(3)+'.');
}

verifierCalcul();
if (process.argv[2] !== '--analytique') {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(),'galbe-volumes-'));
  try {
    verifier(dossier,'Bassin','liquide');
    verifier(dossier,'Panache','fumee');
  } finally {
    fs.rmSync(dossier,{recursive:true,force:true});
  }
}
