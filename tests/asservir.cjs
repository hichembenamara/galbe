const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const moteur = process.env.GALBE_AGENT || path.resolve(__dirname, '../dist/galbe-agent.cjs');
const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'galbe-asservir-'));
const lire = nom => fs.readFileSync(path.join(dossier, nom));
const lot = (...etapes) => ({action:'construire', etapes});
const regler = (objet, delta) => ({action:'regler', objet, ...delta});
const asservir = (objet, ...pilotes) => ({action:'asservir', objet, pilotes});
const mesurer = (objet, temps) => ({action:'mesurerMouvement', objet, temps, sommets:[4]});
const exporter = nom => ({action:'exporter', nom});
const chariot = {source:3, entree:'p.x', canal:'p.y', facteur:2, decalage:1, min:-3, max:5};
const mors = {source:2, entree:'p.y', canal:'p.x'};
const nom = ['Mors', 'Chariot', 'Commande', 'Support'];
const montage = lot(
  ...nom.map(nom => ({action:'ajouter', forme:'cube', nom})),
  regler(1, {parent:2, p:[17,0,7]}), regler(2, {parent:4, p:[3,19,2]}),
  regler(3, {parent:4, p:[0,0,0]}), regler(4, {p:[30,-10,5]}),
  {action:'mixer', objet:3, actions:[{nom:'Course', duree:4, pistes:[
    {canal:'p.x', cles:[{t:0,v:-4,mode:'lineaire'}, {t:2,v:4,mode:'lineaire'}, {t:4,v:0}]}
  ]}], bandes:[{action:'Course', debut:0, duree:4}], pilotes:[]},
  asservir(1, mors), asservir(2, chariot)
);

// t, course de commande (locale), déplacement après les deux butées.
const poses = [[0,-4,-3], [.25,-3,-3], [.5,-2,-3], [.83,-.68,-.36], [1,0,1],
  [1.5,2,5], [2,4,5], [2.5,3,5], [3,2,5], [3.75,.5,2], [4,0,1]];
const proche = (obtenu, attendu, nom) => {
  assert.equal(obtenu.length, attendu.length, nom);
  const erreur = Math.hypot(...obtenu.map((v,i) => v-attendu[i]));
  assert.ok(erreur <= .01, nom+' : '+obtenu+' au lieu de '+attendu+' (mm)');
};

function session(lignes, source) {
  const input = lignes.map(([revision, requete, , controles], id) =>
    JSON.stringify({id, revision, requete, controles})).join('\n')+'\n';
  const args = [moteur, '--session', ...(source?[path.join(dossier,source)]:[]), '--dossier', dossier];
  const r = spawnSync(process.execPath, args, {input, encoding:'utf8', timeout:60000});
  assert.ifError(r.error);
  assert.equal(r.status, 0, r.stderr || r.stdout);
  const reponses = r.stdout.trim().split('\n').map(l => JSON.parse(l));
  assert.equal(reponses.length, lignes.length);
  return reponses.map(({id, revision, ok, rapport, erreur}, i) => {
    const [ancienne, requete, attendu] = lignes[i];
    assert.equal(id, i);
    assert.equal(ok, attendu !== false, requete.action+' #'+i+' : '+(erreur || JSON.stringify(rapport)));
    assert.equal(revision, attendu === false ? ancienne : attendu);
    return rapport;
  });
}

// Lecture directe des deux chunks et des accessors glTF FLOAT, en tenant compte du pas.
function verifierGLB(b) {
  assert.deepEqual([b.toString('ascii',0,4), b.readUInt32LE(4), b.readUInt32LE(8)], ['glTF',2,b.length]);
  const fin = 20+b.readUInt32LE(12);
  assert.deepEqual([b.toString('ascii',16,20), b.toString('ascii',fin+4,fin+8), fin+8+b.readUInt32LE(fin)],
    ['JSON','BIN\0',b.length]);
  const g = JSON.parse(b.subarray(20,fin));
  function valeurs(id, largeur) {
    const a = g.accessors[id], v = g.bufferViews[a.bufferView];
    assert.deepEqual([a.type,a.componentType,v.buffer], [largeur === 1 ? 'SCALAR' : 'VEC3',5126,0]);
    const depart = a.byteOffset ?? 0, pas = v.byteStride ?? 4*largeur, offset = v.byteOffset ?? 0;
    assert.ok(a.count > 0 && depart+pas*(a.count-1)+4*largeur <= v.byteLength);
    assert.ok(offset+v.byteLength <= b.readUInt32LE(fin));
    return Array.from({length:a.count}, (_,i) => Array.from({length:largeur},
      (_,j) => b.readFloatLE(fin+8+offset+depart+i*pas+4*j)));
  }
  const ids = nom.map(n => g.nodes.findIndex(o => o.name === n));
  assert.ok(ids.every(i => i >= 0));
  const [m,c,s,r] = ids;
  assert.deepEqual(g.scenes[g.scene].nodes, [r]);
  assert.deepEqual(g.nodes[c].children, [m]);
  assert.deepEqual([...g.nodes[r].children].sort((a,b)=>a-b), [c,s].sort((a,b)=>a-b));
  for (const i of ids) {
    assert.equal(g.nodes[i].matrix, undefined);
    assert.deepEqual(g.nodes[i].scale ?? [1,1,1], [1,1,1]);
    assert.deepEqual(g.nodes[i].rotation ?? [0,0,0,1], [0,0,0,1]);
  }
  assert.equal(g.animations.length, 1);
  const {channels,samplers} = g.animations[0], pistes = new Map();
  for (const {target, sampler} of channels) {
    assert.equal(target.path, 'translation');
    assert.ok(!pistes.has(target.node));
    const {input, output, interpolation} = samplers[sampler];
    assert.equal(interpolation ?? 'LINEAR', 'LINEAR');
    const t = valeurs(input,1).flat(), p = valeurs(output,3);
    assert.equal(t.length,p.length);
    assert.ok(t.every((x,i) => Number.isFinite(x) && (!i || x > t[i-1])));
    assert.ok(p.every(v => v.every(Number.isFinite)));
    pistes.set(target.node, instant => {
      const i = t.findIndex(x => x >= instant);
      if (i <= 0) return p[i === 0 ? 0 : p.length-1];
      const u = (instant-t[i-1])/(t[i]-t[i-1]);
      return p[i-1].map((x,j) => x+u*(p[i][j]-x));
    });
  }
  assert.ok([m,c,s].every(i => pistes.has(i)));
  function local(i,t) {
    const [x,y,z] = pistes.get(i)?.(t) ?? g.nodes[i].translation ?? [0,0,0];
    return [1000*x,-1000*z,1000*y];
  }
  for (const [t,x,y] of poses) {
    proche(local(s,t), [x,0,0], 'commande GLB à '+t);
    proche(local(c,t), [3,y,2], 'chariot GLB à '+t);
    proche(local(m,t), [y,0,7], 'mors GLB à '+t);
    const support = local(r,t), parent = local(c,t);
    proche(local(m,t).map((v,j) => v+parent[j]+support[j]), [33+y,-10+y,14], 'mors monde à '+t);
  }
}

try {
  const controles = [mesurer(1,1),mesurer(2,1)];
  const simuler = {...montage, action:'simuler', operation:'construire'};
  const invalide = geste => [1,lot(regler(4,{p:[999,0,0]}), geste),false];
  const [simulation,etat,construction] = session([
    [0,simuler,0,controles], [0,{action:'etat'},0], [0,montage,1,controles],
    [1,exporter('montage.galbescene'),1], [1,exporter('montage.glb'),1],
    invalide(asservir(3,{source:1,entree:'p.x',canal:'p.x'})),
    invalide(asservir(2,{...chariot,source:999})), invalide({action:'supprimer',objet:3}),
    invalide(asservir(2,chariot,chariot)), invalide(asservir(2,{...chariot,min:9})),
    [1,exporter('apres.galbescene'),1],
    [1,lot(asservir(1),asservir(2)),2], [2,exporter('libre.galbescene'),2]
  ]);
  assert.equal(etat.objets,0);
  assert.equal(simulation.applique,false);
  assert.deepEqual(simulation.controles,construction.controles);
  proche(simulation.controles[0].canaux.p,[1,0,7],'simulation du mors');
  assert.deepEqual(lire('apres.galbescene'),lire('montage.galbescene'));
  const scene = JSON.parse(lire('montage.galbescene')), libre = JSON.parse(lire('libre.galbescene'));
  assert.equal(scene.galbeScene,14);
  assert.equal(scene.objets.find(o => o.id === 1).pilotes[0].source,2);
  assert.equal(scene.objets.find(o => o.id === 2).pilotes[0].source,3);
  assert.equal(libre.galbeScene,10);
  assert.ok(libre.objets.every(o => o.pilotes === undefined));
  const mesures = session([...poses.flatMap(([t]) => [1,2,3].map(id => [0,mesurer(id,t),0])),
    [0,exporter('relu.glb'),0]], 'montage.galbescene');
  for (const [i,[t,x,y]] of poses.entries()) {
    const [m,c,s] = mesures.slice(3*i,3*i+3);
    proche(m.canaux.p,[y,0,7],'mors à '+t);
    proche(c.canaux.p,[3,y,2],'chariot à '+t);
    proche(s.canaux.p,[x,0,0],'commande à '+t);
    proche(m.sommets[0].p,[18+y,-25+y,29],'sommet du mors en coordonnées monde à '+t);
  }
  const [,pilote,,modifie] = session([
    [0,lot(regler(3,{r:[0,12,0],s:[1,1,1.5]}), asservir(2,chariot,
      {source:3,entree:'r.y',canal:'r.z',facteur:-2},
      {source:3,entree:'s.z',canal:'s.x'})),1],
    [1,mesurer(2,1),1], [1,lot(regler(3,{r:[0,-4,0],s:[1,1,2]})),2], [2,mesurer(2,1),2]
  ], 'montage.galbescene');
  assert.deepEqual(pilote.canaux.r,[0,0,-24]);
  assert.deepEqual(pilote.canaux.s,[1.5,1,1]);
  assert.deepEqual(modifie.canaux.r,[0,0,8]);
  assert.deepEqual(modifie.canaux.s,[2,1,1]);
  const [delie] = session([[0,mesurer(1,1),0]], 'libre.galbescene');
  assert.deepEqual(delie.canaux.p,[17,0,7]);
  assert.deepEqual(lire('relu.glb'),lire('montage.glb'));
  verifierGLB(lire('montage.glb'));
  console.log('Asservissements : simulation, chaîne de pilotes, butées, refus atomiques et '+poses.length+' poses GLB vérifiés.');
} finally {
  fs.rmSync(dossier,{recursive:true,force:true});
}
