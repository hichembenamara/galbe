'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {lireGlb, matrice, transformer} = require('./relire-geste.cjs');

const racine = path.resolve(__dirname, '..');
const agent = path.resolve(process.env.GALBE_AGENT || path.join(racine, 'dist/galbe-agent.cjs'));
const dossier = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'galbe-relire-ply-'));
const fichier = nom => path.join(dossier, nom);
const cli = (...args) => execFileSync(process.execPath, [agent,...args], {cwd:dossier,encoding:'utf8'});
const lineaire = n => n <= 0.04045 ? n/12.92 : ((n+0.055)/1.055)**2.4;
const octet = n => Math.round(255*(n <= 0.0031308 ? 12.92*n : 1.055*n**(1/2.4)-0.055));

// Une rotation cyclique conserve le sens du triangle, une permutation de deux coins l'inverse.
function triangle(a, b, c) {
  return [a+';'+b+';'+c, b+';'+c+';'+a, c+';'+a+';'+b].sort()[0];
}
function coin([x,y,z], rgb) {
  return [x/1000,z/1000,-y/1000].map(Math.fround).concat(rgb).join(',');
}
function comparer(a, b) {
  assert.equal(a.length, b.length);
  a.sort(); b.sort();
  for (let i=0; i<a.length; i++) assert.equal(a[i], b[i], 'triangle orienté ou couleur au rang '+i);
}
function lirePly(b) {
  const marque = 'end_header\n', fin = b.indexOf(marque);
  assert.ok(fin >= 0);
  const entete = b.toString('ascii', 0, fin).split('\n').filter(l => !l.startsWith('comment ')).join('\n');
  const profil = /^ply\nformat binary_little_endian 1\.0\nelement vertex (\d+)\nproperty double x\nproperty double y\nproperty double z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nelement face (\d+)\nproperty list uchar int vertex_indices\n$/;
  const nombres = profil.exec(entete);
  assert.ok(nombres, 'profil binaire PLY XYZ/RVB');
  const nv = +nombres[1], nf = +nombres[2], debut = fin+marque.length;
  const faces = debut+27*nv;
  assert.equal(b.length, faces+13*nf);
  const sommets = Array.from({length:nv}, (_,i) => {
    const p = debut+27*i, xyz = [0,8,16].map(k => b.readDoubleLE(p+k));
    assert.ok(xyz.every(Number.isFinite));
    return coin(xyz, Array.from(b.subarray(p+24,p+27)));
  });
  const triangles = Array.from({length:nf}, (_,i) => {
    const p = faces+13*i;
    assert.equal(b[p], 3);
    return triangle(...[1,5,9].map(k => {
      const index = b.readInt32LE(p+k);
      assert.ok(index >= 0 && index < nv);
      return sommets[index];
    }));
  });
  return {triangles, faces};
}
function chromie(scene) {
  const [o] = scene.objets, base = scene.bases[o.base];
  const couche = base.attributs.champs.find(c => c.nom === o.couleurActive);
  assert.equal(couche.nom, 'Contacts');
  assert.equal(couche.mode, 'sommets');
  assert.equal(base.faces.length, 84756);
  // À t=0 les pistes et la forme de Geste sont au repos, la transformation est l'identité.
  const triangles = [];
  for (let i=0; i<base.faces.length; i+=3) {
    const slot = o.affectation?.[i/3] || 0;
    const albedo = (slot ? o.matieres[slot-1].rgb : o.rgb).map(x => lineaire(x/255));
    triangles.push(triangle(...base.faces.slice(i,i+3).map(v => {
      const rgb = albedo.map((k,c) => octet(k*couche.valeurs[3*v+c]));
      return coin(base.pos.slice(3*v,3*v+3), rgb);
    })));
  }
  return triangles;
}
function retourGlb(nom) {
  const {doc,lire} = lireGlb(fichier(nom));
  const racines = doc.scenes[doc.scene ?? 0].nodes;
  assert.equal(racines.length, 1);
  const noeud = doc.nodes[racines[0]], monde = matrice(noeud);
  const triangles = [];
  for (const p of doc.meshes[noeud.mesh].primitives) {
    assert.equal(p.mode ?? 4, 4);
    const pbr = doc.materials[p.material].pbrMetallicRoughness;
    assert.deepEqual(pbr.baseColorFactor ?? [1,1,1,1], [1,1,1,1]);
    assert.equal(pbr.baseColorTexture, undefined);
    const couleurs = lire(p.attributes.COLOR_0), positions = lire(p.attributes.POSITION);
    const sommets = positions.map((xyz,i) => {
      const rgb = couleurs[i].slice(0,3).map(n => {
        const c = octet(n);
        assert.ok(Math.abs(n-lineaire(c/255)) < 1e-6, 'RGB linéaire issu du PLY');
        return c;
      });
      return transformer(monde, [...xyz,1]).slice(0,3).map(Math.fround).concat(rgb).join(',');
    });
    const indices = lire(p.indices).flat();
    for (let j=0; j<indices.length; j+=3) triangles.push(triangle(...indices.slice(j,j+3).map(i => sommets[i])));
  }
  return triangles;
}
try {
  const exemple = nom => path.join(racine, 'examples', nom+'.json');
  cli('--vide','--requete',exemple('Geste'),'--sortie','g.galbescene');
  cli('g.galbescene','--requete',exemple('Chromie'),'--sortie','a.galbescene');
  const scene = JSON.parse(fs.readFileSync(fichier('a.galbescene')));
  cli('a.galbescene','--sortie','a.ply','--temps','0');
  const b = fs.readFileSync(fichier('a.ply')), ply = lirePly(b);
  comparer(chromie(scene), ply.triangles);

  const copie = Buffer.from(b), p = ply.faces+1, premier = copie.readInt32LE(p);
  copie.writeInt32LE(copie.readInt32LE(p+4), p);
  copie.writeInt32LE(premier, p+4);
  assert.throws(() => comparer(ply.triangles, lirePly(copie).triangles), /triangle orienté/);

  // Deux faces voisines d'un même sommet reçoivent des albédos différents.
  const [o] = scene.objets;
  o.matieres = [{nom:'Terre', rgb:[102,174,49], metal:0, rough:.45}];
  o.affectation = Array.from({length:ply.triangles.length}, (_,i) => i%2);
  fs.writeFileSync(fichier('teinte.galbescene'), JSON.stringify(scene));
  cli('teinte.galbescene','--sortie','teinte.ply','--temps','0');
  comparer(chromie(scene), lirePly(fs.readFileSync(fichier('teinte.ply'))).triangles);
  cli('a.ply','--sortie','b.glb');
  comparer(ply.triangles, retourGlb('b.glb'));
  console.log('Chromie PLY/GLB · '+ply.triangles.length+' triangles orientés, RVB par coin, albédo alterné et mutation détectée.');
} finally {
  fs.rmSync(dossier,{recursive:true,force:true});
}
