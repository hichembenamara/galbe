const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const racine = path.resolve(__dirname, '..');
const agent = process.env.GALBE_AGENT || path.join(racine, 'dist/galbe-agent.cjs');
const cas = {Main:[21,0], Geste:[21,1], Voile:[0,8], Bassin:[0,8]};

function matrice(n) {
  if (n.matrix) return n.matrix;
  const [x,y,z,w] = n.rotation || [0,0,0,1];
  const [a,b,c] = n.scale || [1,1,1];
  return [a*(1-2*(y*y+z*z)), a*2*(x*y+z*w), a*2*(x*z-y*w), 0,
    b*2*(x*y-z*w), b*(1-2*(x*x+z*z)), b*2*(y*z+x*w), 0,
    c*2*(x*z+y*w), c*2*(y*z-x*w), c*(1-2*(x*x+y*y)), 0,
    ...(n.translation || [0,0,0]), 1];
}

function composer(a,b) {
  return b.map((_,i) => {
    const ligne = i % 4, col = i-ligne;
    return a[ligne]*b[col] + a[ligne+4]*b[col+1] + a[ligne+8]*b[col+2] + a[ligne+12]*b[col+3];
  });
}

function interpoler(a,b,u,rotation) {
  let gauche = 1-u, droite = u;
  if (rotation) {
    const produit = a.reduce((s,v,i) => s+v*b[i], 0);
    const angle = Math.acos(Math.min(1,Math.abs(produit)));
    if (angle > 1e-6) {
      gauche = Math.sin(gauche*angle)/Math.sin(angle);
      droite = Math.sin(droite*angle)/Math.sin(angle);
    }
    if (produit < 0) droite = -droite;
  }
  const p = a.map((v,i) => gauche*v+droite*b[i]);
  if (!rotation) return p;
  const norme = Math.hypot(...p);
  return p.map(v => v/norme);
}

function lire(fichier,nom) {
  const b = fs.readFileSync(fichier), fin = 20+b.readUInt32LE(12);
  assert.deepEqual([b.toString('ascii',0,4),b.readUInt32LE(4),b.readUInt32LE(8),b.toString('ascii',16,20),
    b.toString('ascii',fin+4,fin+8),fin+8+b.readUInt32LE(fin)], ['glTF',2,b.length,'JSON','BIN\0',b.length]);
  const d = JSON.parse(b.subarray(20,fin));
  function acces(id) {
    const a = d.accessors[id], v = d.bufferViews[a.bufferView];
    const [octets,methode] = {5121:[1,'readUInt8'],5123:[2,'readUInt16LE'],5125:[4,'readUInt32LE'],
      5126:[4,'readFloatLE']}[a.componentType];
    const n = {SCALAR:1,VEC3:3,VEC4:4,MAT4:16}[a.type];
    assert(n && !a.sparse && !a.normalized, 'Format de fixture inattendu');
    const debut = fin+8+(v.byteOffset || 0)+(a.byteOffset || 0);
    return Array.from({length:a.count}, (_,i) => Array.from({length:n}, (_,j) =>
      b[methode](debut+i*(v.byteStride || n*octets)+j*octets)));
  }
  const [os,formes] = cas[nom], objets = new Map();
  const peaux = (d.skins || []).map(s => ({joints:s.joints,inverses:acces(s.inverseBindMatrices)}));
  assert.deepEqual(peaux.map(s => s.joints.length), os ? [os] : []);
  for (const [i,n] of d.nodes.entries()) {
    if (n.mesh === undefined) continue;
    const mesh = d.meshes[n.mesh];
    assert.equal(mesh.primitives.length,1);
    const [p] = mesh.primitives, attr = p.attributes;
    assert.equal(p.mode ?? 4,4);
    assert(!objets.has(n.name));
    const cibles = (p.targets || []).map(f => acces(f.POSITION));
    const peau = peaux[n.skin];
    objets.set(n.name,{i,coins:acces(p.indices).flat(),pos:acces(attr.POSITION),cibles,
      poids:n.weights ?? mesh.weights ?? Array(cibles.length).fill(0),peau,
      joints:peau && acces(attr.JOINTS_0), influences:peau && acces(attr.WEIGHTS_0)});
  }
  assert.deepEqual([...objets.values()].filter(o => o.cibles.length).map(o => o.cibles.length), formes ? [formes] : []);
  if (os) assert.equal([...objets.values()].filter(o => o.peau).length,1);
  assert.equal(d.animations.length,1);
  const [anim] = d.animations;
  const instants = new Set([0]);
  const pistes = anim.channels.map(({target,sampler}) => {
    const {input,output,interpolation='LINEAR'} = anim.samplers[sampler];
    assert.equal(interpolation,'LINEAR');
    const temps = acces(input).flat(), valeurs = acces(output).flat();
    const largeur = target.path === 'weights' ? d.meshes[d.nodes[target.node].mesh].primitives[0].targets.length :
      {rotation:4,translation:3,scale:3}[target.path];
    assert.equal(valeurs.length,temps.length*largeur);
    for (const [k,t] of temps.entries()) {
      instants.add(t);
      if (k) {
        assert(t > temps[k-1]);
        instants.add((temps[k-1]+t)/2);
      }
    }
    const cles = temps.map((_,k) => valeurs.slice(k*largeur,(k+1)*largeur));
    return {...target,fin:temps.at(-1),valeur(t) {
      if (t <= temps[0]) return cles[0];
      if (t >= temps.at(-1)) return cles.at(-1);
      const k = temps.findIndex(v => v >= t);
      return interpoler(cles[k-1],cles[k],(t-temps[k-1])/(temps[k]-temps[k-1]),target.path === 'rotation');
    }};
  });
  if (os) assert(pistes.some(p => p.path === 'rotation' && peaux[0].joints.includes(p.node)));
  if (formes) assert(pistes.some(p => p.path === 'weights'));

  function pose(t) {
    const noeuds = d.nodes.map(n => ({...n}));
    for (const p of pistes) noeuds[p.node][p.path] = p.valeur(t);
    const mondes = [];
    function visiter(i,parent) {
      mondes[i] = composer(parent,matrice(noeuds[i]));
      for (const enfant of noeuds[i].children || []) visiter(enfant,mondes[i]);
    }
    for (const i of d.scenes[d.scene ?? 0].nodes) visiter(i,matrice({}));
    return new Map([...objets].map(([nom,o]) => {
      const monde = mondes[o.i], poids = noeuds[o.i].weights ?? o.poids;
      const liaisons = o.peau?.joints.map((j,k) => composer(mondes[j],o.peau.inverses[k]));
      return [nom,coin => {
        const i = o.coins[coin], p = [...o.pos[i]];
        for (const [j,f] of o.cibles.entries()) {
          for (let axe=0; axe<3; axe++) p[axe] += poids[j]*f[i][axe];
        }
        const point = [0,0,0];
        // En glTF, monde(joint) × inverseBind fournit déjà les positions monde de la peau.
        const influences = liaisons ? o.influences[i] : [1];
        for (let k=0; k<influences.length; k++) {
          const w = influences[k];
          if (!w) continue;
          const m = liaisons ? liaisons[o.joints[i][k]] : monde;
          for (let axe=0; axe<3; axe++)
            point[axe] += w*(m[axe]*p[0]+m[axe+4]*p[1]+m[axe+8]*p[2]+m[axe+12]);
        }
        return point;
      }];
    }));
  }
  return {objets,instants,pistes,pose};
}

function comparer(nom,source,retour) {
  const a = lire(source,nom), b = lire(retour,nom);
  assert.deepEqual([...a.objets.keys()].sort(), [...b.objets.keys()].sort());
  if (nom === 'Bassin') {
    const jet = a.pistes.find(p => p.node === a.objets.get('Jet').i && p.path === 'scale');
    assert(jet && jet.fin < Math.max(...a.instants), 'Le jet doit finir avant le liquide');
  }
  const temps = [...new Set([...a.instants,...b.instants])].sort((x,y) => x-y);
  const echantillons = new Map();
  for (const [objet,o] of a.objets) {
    const total = o.coins.length, n = Math.min(1537,total);
    assert.equal(b.objets.get(objet).coins.length,total,objet);
    assert(total >= 3 && total%3 === 0);
    echantillons.set(objet,Array.from({length:n}, (_,k) => Math.round(k*(total-1)/(n-1))));
  }
  let max = 0, lieu = '', mesures = 0;
  for (const t of temps) {
    const avant = a.pose(t), apres = b.pose(t);
    for (const [objet,coins] of echantillons) {
      const depart = avant.get(objet), arrivee = apres.get(objet);
      for (const coin of coins) {
        const p = depart(coin), q = arrivee(coin);
        const mm = 1000*Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2]);
        assert(Number.isFinite(mm),objet+' coin '+coin);
        if (mm > max) {
          max = mm;
          lieu = objet+' à '+t+' s, coin '+coin;
        }
        mesures++;
      }
    }
  }
  const bilan = nom+', '+temps.length+' instants, '+mesures+' positions monde, écart maximal '+max.toPrecision(5)+' mm';
  assert(max <= .15,bilan+' ('+lieu+')');
  console.log(bilan+'.');
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'galbe-retour-personnages-'));
try {
  function lancer(...args) {
    const r = spawnSync(process.execPath,[agent,...args],{cwd:tmp,encoding:'utf8'});
    assert.ifError(r.error);
    assert.equal(r.status,0,r.stderr || r.stdout);
  }
  for (const nom of Object.keys(cas)) {
    const source = path.join(tmp,nom+'.glb'), scene = path.join(tmp,nom+'.galbescene');
    const retour = path.join(tmp,nom+'-retour.glb');
    lancer('--vide','--requete',path.join(racine,'examples',nom+'.json'),'--sortie',source);
    lancer(source,'--sortie',scene);
    lancer(scene,'--sortie',retour);
    comparer(nom,source,retour);
  }
} finally {
  fs.rmSync(tmp,{recursive:true,force:true});
}
