const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {lireGlb, matrice, composer, transformer, interpoler} = require('./relire-geste.cjs');

const agent = path.resolve(process.env.GALBE_AGENT || path.join(__dirname, '../dist/galbe-agent.cjs'));
const exemple = nom => path.join(__dirname, '../examples', nom+'.json');
const geste = JSON.parse(fs.readFileSync(exemple('Geste'),'utf8'));
const osGeste = geste.etapes.find(e => e.action === 'lier').os;
const nomSource = geste.etapes.find(e => e.action === 'ajouter').nom;
const bouts = Array.from(osGeste.keys()).filter(i => !osGeste.some(os => os.parent === i));
const grille = Array.from({length:73}, (_,i) => Math.fround(i/30));
assert.equal(osGeste.length,21);
assert.equal(bouts.length,5);

function lireMain({doc,lire}, skin) {
  const peau = doc.skins[skin];
  assert.equal(peau.joints.length,osGeste.length);
  const inverse = lire(peau.inverseBindMatrices);
  assert.equal(inverse.length,peau.joints.length);
  const porteur = doc.nodes.findIndex(n => n.skin === skin);
  assert.ok(porteur >= 0);
  const noeuds = peau.joints.map(i => doc.nodes[i]);
  const objet = doc.nodes.find(n => n.children?.includes(peau.joints[0]));
  assert.ok(objet && peau.skeleton === peau.joints[0]);
  const [animation] = doc.animations;
  const pistes = new Map(), rotations = [], poids = [];
  for (const {target,sampler} of animation.channels) {
    if (target.node !== porteur && !peau.joints.includes(target.node)) continue;
    const {input,output,interpolation='LINEAR'} = animation.samplers[sampler];
    assert.equal(interpolation,'LINEAR');
    const temps = lire(input).flat(), valeurs = lire(output);
    assert.ok(temps.every((t,i) => !i || t > temps[i-1]));
    assert.ok(grille.every(t => temps.includes(t)), 'Une clé manque sur la grille à 30 Hz');
    if (target.path === 'weights') {
      assert.equal(target.node,porteur);
      poids.push({temps,valeurs});
    } else {
      assert.equal(target.path,'rotation');
      assert.ok(peau.joints.includes(target.node) && !pistes.has(target.node));
      assert.equal(temps.length,valeurs.length);
      assert.ok(valeurs.every(q => q.length === 4 && Math.abs(Math.hypot(...q)-1) < 1e-6));
      pistes.set(target.node,{temps,valeurs});
    }
  }
  for (const [i,j] of peau.joints.entries()) {
    const parent = osGeste[i].parent;
    if (parent >= 0) assert.ok(noeuds[parent].children.includes(j), 'Hiérarchie os '+i);
    rotations.push(pistes.get(j) || {fixe:noeuds[i].rotation || [0,0,0,1]});
  }
  return {rotations,poids,inverse,noeuds,objet};
}

function pose(main,t) {
  const rotations = main.rotations.map(({fixe,temps,valeurs}) => {
    if (fixe) return fixe;
    const k = temps.findIndex(v => v >= t);
    if (temps[k] === t) return valeurs[k];
    assert.ok(k > 0);
    return interpoler(valeurs[k-1],valeurs[k],(t-temps[k-1])/(temps[k]-temps[k-1]),true);
  });
  const globales = [];
  for (const [i,os] of osGeste.entries()) {
    const locale = matrice({...main.noeuds[i], rotation:rotations[i]});
    globales.push(os.parent < 0 ? locale : composer(globales[os.parent],locale));
  }
  // Les queues de Geste sont en mm Z-haut au repos. Les joints ci-dessus sont en repère objet glTF.
  const extremites = bouts.map(i => {
    const [x,y,z] = osGeste[i].queue;
    const p = transformer(composer(globales[i],main.inverse[i]),[x/1000,z/1000,-y/1000,1]);
    return p.slice(0,3).map(v => 1000*v);
  });
  return {rotations,extremites};
}

const distance = (a,b) => Math.hypot(...a.map((v,i) => v-b[i]));

function comparer(source,cible) {
  const maxima = [0,0], angles = [0,0], mouvement = bouts.map(() => 0);
  const repos = pose(source,0).extremites;
  for (let demiImage=0; demiImage<=144; demiImage++) {
    const t = Math.fround(demiImage/60), entre = demiImage%2;
    const a = pose(source,t), b = pose(cible,t);
    for (const [i,q] of a.rotations.entries()) {
      // q et -q représentent la même rotation. La corde donne l'angle physique en degrés.
      const r = b.rotations[i];
      const corde = Math.min(distance(q,r),distance(q,r.map(v => -v)));
      const angle = 4*Math.asin(Math.min(1,corde/2))*180/Math.PI;
      assert.ok(angle < (entre ? 1 : .0002), 'Rotation os '+i+' à '+t+' s, écart '+angle+'°');
      angles[entre] = Math.max(angles[entre],angle);
    }
    for (const [k,p] of a.extremites.entries()) {
      const ecart = distance(p,b.extremites[k]);
      assert.ok(ecart < (entre ? .5 : .002), 'Bout de doigt '+k+' à '+t+' s, écart '+ecart+' mm');
      maxima[entre] = Math.max(maxima[entre],ecart);
      mouvement[k] = Math.max(mouvement[k],distance(p,repos[k]));
    }
  }
  assert.ok(mouvement.every(v => v > 1), 'Chaque doigt doit se déplacer de plus de 1 mm');
  return {maxima,angles};
}

const dossier = fs.mkdtempSync(path.join(os.tmpdir(),'galbe-prises-'));
try {
  function lancer(...args) {
    const r = spawnSync(process.execPath,[agent,...args],{encoding:'utf8'});
    if (r.error) throw r.error;
    assert.equal(r.status,0,r.stderr || r.stdout);
  }
  const scene = path.join(dossier,'Geste.galbescene'), temoin = path.join(dossier,'Geste.glb');
  const fichier = path.join(dossier,'Prise.glb');
  lancer('--vide','--requete',exemple('Geste'),'--sortie',scene);
  lancer(scene,'--sortie',temoin);
  lancer(scene,'--requete',exemple('Prise'),'--sortie',fichier);
  const origine = lireMain(lireGlb(temoin),0), glb = lireGlb(fichier);
  assert.equal(glb.doc.skins.length,2);
  assert.equal(glb.doc.animations.length,1);
  const id = glb.doc.nodes.find(n => n.name === nomSource && n.skin !== undefined).skin;
  const source = lireMain(glb,id), cible = lireMain(glb,1-id);
  assert.notDeepEqual(matrice(source.objet).slice(12,15),matrice(cible.objet).slice(12,15));
  assert.deepEqual(source.rotations,origine.rotations);
  assert.deepEqual(source.poids,origine.poids);
  assert.ok(source.poids.length === 1 && source.poids[0].valeurs.some(([v]) => v > .1));
  assert.equal(cible.poids.length,0,'La forme pilotée ne doit pas être transférée');
  const {maxima,angles} = comparer(source,cible);
  cible.inverse[bouts[0]][12] += .001;
  assert.throws(() => comparer(source,cible), /Bout de doigt/);
  console.log('21 rotations, 5 extrémités, 73 poses et 72 mi-intervalles. Écarts maximaux à 30 Hz et entre clés : '+
    maxima[0]+' et '+maxima[1]+' mm, '+angles[0]+' et '+angles[1]+'°. Décalage de liaison de 1 mm détecté.');
} finally {
  fs.rmSync(dossier,{recursive:true,force:true});
}
