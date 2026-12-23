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
  return racines.map(id => {
    const noeud = g.nodes[id];
    assert.deepEqual(noeud.children ?? [], []);
    assert.deepEqual(noeud.translation ?? [0,0,0], [0,0,0]);
    assert.deepEqual(noeud.rotation ?? [0,0,0,1], [0,0,0,1]);
    assert.deepEqual(noeud.scale ?? [1,1,1], [1,1,1]);
    if (noeud.matrix) assert.deepEqual(noeud.matrix, [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]);
    const primitives = g.meshes[noeud.mesh].primitives;
    assert.equal(primitives.length, 1);
    const [p] = primitives;
    assert.equal(p.mode ?? 4, 4);
    const points = acces(p.attributes.POSITION, 'VEC3', [5126], 3)
      .map(([x,y,z]) => [1000*x,-1000*z,1000*y]);
    const indices = acces(p.indices, 'SCALAR', [5121,5123,5125], 1).flat();
    assert.equal(indices.length%3, 0);
    return {points, faces:Array.from({length:indices.length/3}, (_,i) => indices.slice(3*i,3*i+3))};
  });
}

const epsilon = 1e-5; // La géométrie GLB est stockée en mètres, en float32.
const dot = (a,b) => a.reduce((n,x,i) => n+x*b[i],0);
const minus = (a,b) => a.map((v,i) => v-b[i]);
const cross = ([x,y,z],[a,b,c]) => [y*c-z*b,z*a-x*c,x*b-y*a];
const cle = (a,b) => a<b ? a+','+b : b+','+a;

function proche(valeur, attendu, nom) {
  assert.ok(Number.isFinite(valeur) && Math.abs(valeur-attendu)<=Math.max(1,Math.abs(attendu))*1e-6,
    nom+' : '+valeur+' au lieu de '+attendu);
}

function compterContours(aretes) {
  const voisins = new Map();
  for (const [k,n] of aretes) if (n===1) {
    const [a,b] = k.split(',').map(Number);
    for (const [x,y] of [[a,b],[b,a]]) {
      if (!voisins.has(x)) voisins.set(x,[]);
      voisins.get(x).push(y);
    }
  }
  for (const v of voisins.values()) assert.equal(v.length,2,'Contour non fermé ou ramifié');
  let contours = 0;
  while (voisins.size) {
    contours++;
    const pile = [voisins.keys().next().value];
    while (pile.length) {
      const i = pile.pop();
      if (!voisins.has(i)) continue;
      pile.push(...voisins.get(i));
      voisins.delete(i);
    }
  }
  return contours;
}

function mesurer({points,faces}, normale, decalage) {
  const coordonnees = new Map(), aretes = new Map(), bord = new Map(), triangles = new Set();
  const ids = points.map(p => {
    assert.ok(p.every(Number.isFinite));
    const k = p.join(',');
    if (!coordonnees.has(k)) coordonnees.set(k,coordonnees.size);
    return coordonnees.get(k);
  });
  const n = normale.map(v => v/Math.hypot(...normale));
  let volume=0, aire=0, bouchon=0;
  for (const face of faces) {
    assert.ok(face.every(i => Number.isInteger(i) && i>=0 && i<points.length),'Indice hors limites');
    const t = face.map(i => ids[i]);
    const tri = [...t].sort((a,b) => a-b).join(',');
    assert.ok(!triangles.has(tri),'Triangle dupliqué');
    triangles.add(tri);
    const [a,b,c] = face.map(i => points[i]);
    const produit = cross(minus(b,a),minus(c,a));
    assert.ok(Math.hypot(...produit)>1e-8,'Triangle dégénéré');
    const distances = [a,b,c].map(p => dot(n,p)-decalage);
    assert.ok(distances.every(d => d>=-epsilon),'Sommet hors du demi-espace');
    const plan = distances.every(d => Math.abs(d)<epsilon);
    if (plan) {
      const double = -dot(n,produit);
      assert.ok(double>0,'Bouchon inversé');
      aire += double/2;
      bouchon++;
    }
    volume += dot(a,produit)/6;
    t.forEach((x,i) => {
      const y=t[(i+1)%3], k=cle(x,y);
      const e=aretes.get(k) ?? {nombre:0,bilan:0};
      e.nombre++;
      e.bilan += x<y ? 1 : -1;
      aretes.set(k,e);
      if (plan) bord.set(k,(bord.get(k)??0)+1);
    });
  }
  for (const e of aretes.values()) assert.deepEqual(e,{nombre:2,bilan:0},'Surface ouverte ou orientation incohérente');
  assert.ok(volume>0 && bouchon>0,'Section vide ou volume signé négatif');
  return {aire,volume,bouchon,contours:compterContours(bord)};
}

const dossier = fs.mkdtempSync(path.join(os.tmpdir(),'galbe-section-'));
const sortie = path.join(dossier,'piece.glb');
const agent = path.resolve(__dirname,'../dist/galbe-agent.cjs');
function construire(etapes, refus=false) {
  fs.rmSync(sortie,{force:true});
  const input = JSON.stringify({action:'construire',etapes});
  const r = spawnSync(process.execPath,[agent,'--vide','--sortie',sortie],{cwd:dossier,input,encoding:'utf8'});
  assert.ifError(r.error);
  const rapport = JSON.parse(r.stdout);
  if (refus) {
    assert.equal(r.status,1,r.stdout);
    assert.equal(rapport.ok,false);
    assert.ok(rapport.erreur);
    assert.ok(!fs.existsSync(sortie),'GLB écrit malgré le refus');
    return;
  }
  assert.equal(r.status,0,r.stderr || r.stdout);
  assert.equal(rapport.ok,true);
  return {etapes:rapport.etapes,pieces:lireGLB(sortie)};
}

const cube = [{action:'ajouter',forme:'cube'},{action:'regler',objet:1,p:[6,4,0]}];
const profil = h => ({action:'fabriquer',recette:'@ extrude '+h+' 0 0 30 0 30 24 20 24 20 8 10 8 10 24 0 24'});
const coupe = (normale,decalage) => ({action:'couperPlan',objet:1,normale,decalage});

function section(source, normale, decalage, aire, volumes, contours) {
  const coupes = [coupe(normale,decalage),coupe(normale.map(x => -x),-decalage)];
  const {etapes,pieces} = construire([...source,...coupes]);
  assert.equal(pieces.length,2,'Les deux morceaux doivent être visibles');
  const volumeInitial = volumes[0]+volumes[1];
  let total=0;
  coupes.forEach((c,i) => {
    const n=c.normale.map(v => v/Math.hypot(...c.normale));
    const candidats=pieces.filter(p => p.points.some(v => dot(v,n)-c.decalage>epsilon));
    assert.equal(candidats.length,1,'Identification du morceau par son demi-espace');
    const m=mesurer(candidats[0],c.normale,c.decalage);
    proche(m.volume,volumes[i],'Volume du GLB');
    proche(m.aire,aire,'Aire du bouchon GLB');
    assert.equal(m.contours,contours);
    const bilan=etapes[source.length+i].section;
    assert.equal(bilan.contours,m.contours);
    assert.equal(bilan.trianglesAjoutes,m.bouchon);
    proche(bilan.aireMm2,m.aire,'Aire annoncée');
    proche(bilan.volumeAvantMm3,volumeInitial,'Volume source annoncé');
    proche(bilan.volumeApresMm3,m.volume,'Volume final annoncé');
    total+=m.volume;
  });
  proche(total,volumeInitial,'Conservation du volume');
}

try {
  // Le dessus du U fabriqué directement est une référence de coupe horizontale.
  const {pieces:[temoin]}=construire([profil(2.5)]);
  const m=mesurer(temoin,[0,0,-1],-2.5);
  proche(m.aire,560,'Aire analytique du U');
  proche(m.volume,1400,'Volume analytique du U');
  assert.equal(m.contours,1);
  const face=temoin.faces.find(f => f.every(i => Math.abs(temoin.points[i][2]-2.5)<epsilon));
  assert.ok(face);
  face.reverse();
  assert.throws(() => mesurer(temoin,[0,0,-1],-2.5),/Bouchon inversé/);
  console.log('Référence GLB en U validée et triangle de bouchon inversé détecté.');
  if (process.argv[2]!=='--analytique') {
    // x+y=16 dans le monde, x+y=6 dans le cube local : triangle rectangle de côté 24.
    section(cube,[3,3,0],16/Math.sqrt(2),720*Math.sqrt(2),[8640,18360],1);
    section([profil(8)],[0,0,4],2.5,560,[3080,1400],1);
    section([profil(8)],[0,3,0],11,160,[2080,2400],2);
    for (const distance of [21,22]) construire([...cube,coupe([1,0,0],distance)],true);
    console.log('Sections complémentaires du cube et du U, aires, volumes, fermeture, tangence et plan extérieur validés.');
  }
} finally {
  fs.rmSync(dossier,{recursive:true,force:true});
}
