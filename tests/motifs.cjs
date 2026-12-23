const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const agent = path.resolve(process.env.GALBE_AGENT || path.join(__dirname, '../dist/galbe-agent.cjs'));
const rendu = path.resolve(process.env.GALBE_RENDU || path.join(__dirname, '../dist/galbe-rendu.cjs'));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'galbe-motifs-'));
const lire = nom => fs.readFileSync(path.join(tmp, nom));
const lot = (...etapes) => ({action:'construire', etapes});

function executer(outil, args, input = '', code = 0) {
  const r = spawnSync(process.execPath, [outil, ...args], {cwd:tmp, encoding:'utf8', input, timeout:30000});
  assert.ifError(r.error);
  assert.equal(r.status, code, r.stderr || r.stdout);
  return r.stdout;
}

function construire(entree, sortie, requete, ok = true) {
  const rep = JSON.parse(executer(agent, [entree, '--sortie', sortie], JSON.stringify(requete), ok ? 0 : 1));
  assert.equal(rep.ok, ok, JSON.stringify(rep));
  if (!ok) assert(!fs.existsSync(path.join(tmp, sortie)), 'Un refus a créé ' + sortie);
}

const constante = (id, valeur) => ({id, type:'constante', valeur});
const motif = {
  action:'cuireMatiere', objet:1, largeur:32, hauteur:32,
  noeuds:[
    constante('zero', 0), constante('quart', .25), constante('demi', .5), constante('fort', .875),
    {id:'huitieme', type:'produit', a:'quart', b:'demi'},
    {id:'un', type:'somme', a:'fort', b:'fort'},
    {id:'poids', type:'rampe', a:'huitieme', min:0, max:.25},
    {id:'gris', type:'melange', a:'zero', b:'un', facteur:'poids'},
    {id:'onde', type:'onde', cyclesU:2, cyclesV:-3, phase:.017, force:.2, modulation:'quart'}
  ],
  sortie:{couleur:'gris', rugosite:'onde', relief:'onde', force:2, couleurs:[[0,0,0],[255,255,255]]}
};

function cartes(nom) {
  const s = JSON.parse(lire(nom));
  assert.equal(s.objets.length, 1);
  assert.equal(s.textures.length, 3);
  return ['texture', 'carteRugosite', 'carteNormale'].map(canal => {
    const t = s.textures[s.objets[0][canal]];
    assert.deepEqual([t.largeur, t.hauteur], [32, 32], canal);
    const pixels = Buffer.from(t.pixels, 'base64');
    assert.equal(pixels.length, 32 * 32 * 3);
    return pixels;
  });
}

function verifierOnde([couleur, rugosite, normale]) {
  const onde = (x, y) => {
    const u = (x + .5) / 32, v = 1 - (y + .5) / 32;
    return .5 + .5 * Math.sin(2 * Math.PI * (2*u - 3*v + .017 + .25*.2));
  };
  assert(couleur.every(x => x === 188), 'Noir et blanc mélangés à parts égales en lumière linéaire');
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const i = 3 * (32*y + x);
    const dx = (onde(x+1,y) - onde(x-1,y)) / 2;
    const dy = (onde(x,y-1) - onde(x,y+1)) / 2;
    const vecteur = [-2*dx,-2*dy,1], norme = Math.hypot(...vecteur);
    const attendu = vecteur.map(c => Math.round(255 * (.5 + .5*c/norme)));
    assert.deepEqual([...normale.subarray(i,i+3)], attendu, 'Normale UV en '+[x,y]);
    assert.deepEqual([...rugosite.subarray(i,i+3)], [255,Math.round(255*onde(x,y)),255], 'Rugosité en '+[x,y]);
  }
}

function granule(graine) {
  return {...motif, noeuds:[
    {type:'bruit', id:'grain', frequence:5, graine},
    {type:'voronoi', id:'cellule', frequence:7, graine}
  ], sortie:{...motif.sortie, couleur:'grain', rugosite:'cellule', relief:'grain'}};
}

try {
  const grille = {action:'fabriquer', recette:'@ grille 9 9 40 40'};
  construire('--vide', 'grille.galbescene', lot(grille, {action:'projeterUV', objet:1, mode:'xy'}));
  construire('grille.galbescene', 'onde.galbescene', lot(motif));
  assert.equal(JSON.parse(lire('onde.galbescene')).galbeScene, 6);
  const cuites = cartes('onde.galbescene');
  verifierOnde(cuites);

  construire('onde.galbescene', 'onde.glb');
  const glb = lire('onde.glb');
  const doc = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)));
  const primitive = doc.meshes[0].primitives[0], mat = doc.materials[primitive.material];
  assert(Number.isInteger(primitive.attributes.TANGENT));
  const pbr = mat.pbrMetallicRoughness;
  const images = [pbr.baseColorTexture, pbr.metallicRoughnessTexture, mat.normalTexture]
    .map(t => doc.textures[t.index].source);
  assert.equal(new Set(images).size, 3);
  assert(images.every(i => doc.images[i].mimeType === 'image/png' && Number.isInteger(doc.images[i].bufferView)));
  construire('onde.glb', 'relue.galbescene');
  assert.deepEqual(cartes('relue.galbescene'), cuites, 'Relecture des trois cartes GLB octet par octet');

  for (const [nom, graine] of [['grain', 0], ['bis', 0], ['autre', 4294967295]]) {
    construire('onde.galbescene', nom+'.galbescene', lot({...granule(graine), remplacer:true}));
  }
  const grain = cartes('grain.galbescene'), autre = cartes('autre.galbescene');
  assert.deepEqual(grain, cartes('bis.galbescene'), 'Déterminisme du bruit et de Voronoï');
  for (const canal of [0,1]) {
    const valeurs = grain[canal].filter((_, i) => i % 3 === 1);
    assert(new Set(valeurs).size > 2, 'Champ scalaire constant ou binaire');
    assert(!grain[canal].equals(autre[canal]), 'La graine doit modifier le champ');
  }

  for (const nom of ['onde','grain']) {
    const r = JSON.parse(executer(rendu, [nom+'.galbescene','--sortie',nom+'.png','--vue','dessus','--largeur','96','--echantillons','1']));
    assert(r.ok && r.triangles > 0);
    const png = lire(nom+'.png');
    assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a');
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [96,72]);
  }
  assert(!lire('onde.png').equals(lire('grain.png')), 'Les deux matières ont le même rendu');

  construire('onde.galbescene', 'ecrasee.galbescene', lot(motif), false);
  const invalides = [
    {noeuds:[]}, {noeuds:Array.from({length:65}, (_,i) => constante('n'+i,0)), sortie:{...motif.sortie,couleur:'n0',rugosite:'n0',relief:'n0'}},
    {noeuds:[...motif.noeuds, constante('gris',1)]},
    {noeuds:motif.noeuds.map(n => n.id === 'quart' ? {...n,valeur:-.01} : n)},
    {noeuds:motif.noeuds.map(n => n.id === 'onde' ? {...n,cyclesV:.5} : n)},
    {noeuds:motif.noeuds.map(n => n.id === 'onde' ? {...n,modulation:'onde'} : n)},
    {noeuds:motif.noeuds.map(n => n.id === 'onde' ? {...n,modulation:undefined} : n)},
    {noeuds:motif.noeuds.map(n => n.id === 'gris' ? {...n,inconnu:true} : n)},
    {noeuds:motif.noeuds.map(n => n.id === 'poids' ? {...n,min:.25} : n)},
    granule(-1), granule(4294967296),
    {sortie:{...motif.sortie,relief:'absent'}}, {sortie:{...motif.sortie,couleurs:[[0,0,0],[0,256,0]]}},
    {largeur:0}, {hauteur:2049}, {remplacer:1}
  ];
  // Une étape valide précède chaque erreur. La révision et la scène sur disque doivent rester identiques.
  const requetes = invalides.map(v => lot({...granule(1), remplacer:true}, {...motif, remplacer:true, ...v}));
  requetes.push({action:'exporter',nom:'intacte.galbescene'});
  const lignes = requetes.map((requete,id) => JSON.stringify({id,revision:0,requete})).join('\n');
  const reponses = executer(agent, ['--session','onde.galbescene','--dossier','.'], lignes+'\n').trim().split('\n').map(l => JSON.parse(l));
  assert.equal(reponses.length, requetes.length);
  for (const [i, reponse] of reponses.entries()) {
    assert.equal(reponse.revision, 0, JSON.stringify(reponse));
    assert.equal(reponse.ok, i === invalides.length, JSON.stringify(invalides[i]));
    if (!reponse.ok) assert.match(reponse.erreur, /étape 2/i);
  }
  assert.deepEqual(lire('intacte.galbescene'), lire('onde.galbescene'));
  console.log('Motifs CLI, calcul des trois cartes, graines, GLB, rendu et refus atomiques vérifiés.');
} finally {
  fs.rmSync(tmp, {recursive:true, force:true});
}
