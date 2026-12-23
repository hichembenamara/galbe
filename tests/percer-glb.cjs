'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');

const agent = path.resolve(__dirname, '../dist/galbe-agent.cjs');
const construire = (...etapes) => ({action:'construire', etapes});
const exporter = nom => ({action:'exporter', nom});
const cube = {action:'ajouter', forme:'cube'};
const contour = (x,y) => [[-6,0],[0,6],[6,0],[0,-6],[-6,0]].map(([u,v]) => [x+u,y+v]);
const coupe = {action:'decouper', objet:1, mode:'aretes', plan:'xy', pasAngle:45,
  traverser:true, percer:true, points:contour(0,0)};

function session(dossier, commandes) {
  const input = commandes.map(([revision,requete],id) => JSON.stringify({id,revision,requete})).join('\n')+'\n';
  const lignes = execFileSync(process.execPath,[agent,'--session','--dossier',dossier],
    {cwd:dossier,input,encoding:'utf8'}).trim().split('\n').map(JSON.parse);
  assert.equal(lignes.length,commandes.length);
  lignes.forEach((v,i) => assert.equal(v.id,i));
  return lignes;
}

function triangles(fichier) {
  const b = fs.readFileSync(fichier), fin = 20+b.readUInt32LE(12);
  assert.deepEqual([b.toString('ascii',0,4),b.readUInt32LE(4),b.readUInt32LE(8),b.toString('ascii',16,20),
    b.toString('ascii',fin+4,fin+8),fin+8+b.readUInt32LE(fin)],['glTF',2,b.length,'JSON','BIN\0',b.length]);
  const g = JSON.parse(b.subarray(20,fin)), bin = b.subarray(fin+8);
  const racines = g.scenes[g.scene ?? 0].nodes;
  assert.equal(racines.length,1);
  const n = g.nodes[racines[0]];
  assert.deepEqual(n.children ?? [],[]);
  assert.deepEqual(n.translation ?? [0,0,0],[0,0,0]);
  assert.deepEqual(n.rotation ?? [0,0,0,1],[0,0,0,1]);
  assert.deepEqual(n.scale ?? [1,1,1],[1,1,1]);
  if (n.matrix) assert.deepEqual(n.matrix,[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
  function valeurs(id,type,formats,dimensions) {
    const a = g.accessors[id], v = g.bufferViews[a.bufferView];
    assert.equal(a.type,type);
    assert.ok(formats.includes(a.componentType));
    const [taille,lire] = {5121:[1,'readUInt8'],5123:[2,'readUInt16LE'],5125:[4,'readUInt32LE'],
      5126:[4,'readFloatLE']}[a.componentType];
    const depart=v.byteOffset ?? 0, offset=a.byteOffset ?? 0, pas=v.byteStride ?? dimensions*taille;
    assert.equal(v.buffer,0);
    assert.ok(a.count>0 && depart+v.byteLength<=bin.length && offset+(a.count-1)*pas+dimensions*taille<=v.byteLength);
    return Array.from({length:a.count},(_,i) => Array.from({length:dimensions},(_,d) =>
      bin[lire](depart+offset+i*pas+d*taille)));
  }
  return g.meshes[n.mesh].primitives.flatMap(p => {
    assert.equal(p.mode ?? 4,4);
    const points = valeurs(p.attributes.POSITION,'VEC3',[5126],3).map(([x,y,z]) => [1000*x,-1000*z,1000*y]);
    const indices = p.indices === undefined ? points.map((_,i) => i) : valeurs(p.indices,'SCALAR',[5121,5123,5125],1).flat();
    assert.equal(indices.length%3,0);
    assert.ok(indices.every(i => i<points.length));
    return Array.from({length:indices.length/3},(_,i) => indices.slice(3*i,3*i+3).map(j => points[j]));
  });
}

const dot = (a,b) => a.reduce((s,x,i) => s+x*b[i],0);
const moins = (a,b) => a.map((v,i) => v-b[i]);
const croix = ([x,y,z],[a,b,c]) => [y*c-z*b,z*a-x*c,x*b-y*a];
const proche = (v,attendu) => assert.ok(Math.abs(v-attendu)<1e-5*Math.max(1,Math.abs(attendu)),v+' ≠ '+attendu);

function verifier(fichier,x,y) {
  const faces = triangles(fichier), sommets = new Map(), aretes = new Map();
  const plans = [];
  for (let axe=0;axe<3;axe++) for (const sens of [-1,1]) {
    const normale = [0,0,0];
    normale[axe] = sens;
    plans.push({normale,d:15,aire:0,attendu:axe===2 ? 900-72 : 900});
  }
  // Les normales des quatre parois pointent vers le vide du losange.
  for (const u of [-1,1]) for (const v of [-1,1]) {
    plans.push({normale:[-u,-v,0],d:-6-u*x-v*y,aire:0,attendu:6*Math.SQRT2*30});
  }
  let volume=0, aire=0;
  for (const face of faces) {
    assert.ok(face.every(p => p.every(v => Number.isFinite(v) && Math.abs(v)<=15.00001)));
    const [a,b,c] = face, produit = croix(moins(b,a),moins(c,a));
    const double = Math.hypot(...produit);
    assert.ok(double>1e-8,'Triangle dégénéré');
    const plan = plans.find(({normale,d}) => face.every(p => Math.abs(dot(normale,p)-d)<1e-5));
    assert.ok(plan,'Triangle hors de la surface attendue');
    assert.ok(dot(produit,plan.normale)>0,'Triangle inversé');
    plan.aire += double/2;
    aire += double/2;
    volume += dot(a,produit)/6;
    const ids = face.map(p => {
      const k = p.map(v => Math.round(v*1e6)).join(',');
      if (!sommets.has(k)) sommets.set(k,sommets.size);
      return sommets.get(k);
    });
    for (let i=0;i<3;i++) {
      const p=ids[i], q=ids[(i+1)%3], k=[Math.min(p,q),Math.max(p,q)].join(',');
      const e=aretes.get(k) ?? {n:0,sens:0};
      e.n++;
      e.sens += p<q ? 1 : -1;
      aretes.set(k,e);
    }
  }
  for (const plan of plans) proche(plan.aire,plan.attendu);
  for (const e of aretes.values()) assert.deepEqual(e,{n:2,sens:0},'Arête ouverte ou orientation incohérente');
  assert.equal(sommets.size-aretes.size+faces.length,0,'Caractéristique d’Euler');
  proche(volume,27000-72*30);
  proche(aire,5400-2*72+24*Math.SQRT2*30);
}

const dossier = fs.mkdtempSync(path.join(os.tmpdir(),'galbe-percer-'));
try {
  const refus = [{points:coupe.points.slice(0,-1)}, {pasAngle:7}, {traverser:false}, {points:contour(20,0)}];
  const commandes = [[0,construire(cube)],[1,exporter('avant.galbescene')]];
  for (const [i,r] of refus.entries()) commandes.push([1,construire({...coupe,...r})],[1,exporter('refus'+i+'.galbescene')]);
  commandes.push([1,construire(coupe)],[2,exporter('centre.glb')]);
  const resultats=session(dossier,commandes);
  const invalide=new Set(refus.map((_,i) => 2+2*i));
  resultats.forEach((v,i) => {
    assert.equal(v.ok,!invalide.has(i),JSON.stringify(v));
    assert.equal(v.revision,i<commandes.length-2 ? 1 : 2);
    if (invalide.has(i)) assert.ok(v.erreur);
  });
  const avant=fs.readFileSync(path.join(dossier,'avant.galbescene'));
  refus.forEach((_,i) => assert.deepEqual(fs.readFileSync(path.join(dossier,'refus'+i+'.galbescene')),avant));
  verifier(path.join(dossier,'centre.glb'),0,0);
  const [x,y]=[3,-2];
  for (const v of session(dossier,[[0,construire(cube,{...coupe,points:contour(x,y)})],[1,exporter('decale.glb')]]))
    assert.ok(v.ok,JSON.stringify(v));
  verifier(path.join(dossier,'decale.glb'),x,y);
  console.log('GLB centré et décalé : volume 24 840 mm³, aire et quatre parois à 45°, fermeture orientée, Euler 0, quatre refus atomiques.');
} finally {
  fs.rmSync(dossier,{recursive:true,force:true});
}
