const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {lireGlb, transformer, composer, matrice, interpoler} = require('./relire-geste.cjs');

const main = path.join(__dirname, '../examples/Main.json');
const agent = process.env.GALBE_AGENT || path.join(__dirname, '../dist/galbe-agent.cjs');
const pixel = .0005; // 0,5 mm par pixel dans les deux exports et à tous les instants.
const seuil = .97;

function lireMain(fichier) {
  const {doc,lire} = lireGlb(fichier);
  assert.equal(doc.meshes.length,1);
  assert.equal(doc.skins.length,1);
  assert.equal(doc.animations.length,1);
  const [skin] = doc.skins, [animation] = doc.animations;
  const porteurs = doc.nodes.filter(n => n.mesh !== undefined);
  assert.equal(porteurs.length,1);
  assert.equal(porteurs[0].skin,0);
  assert.equal(doc.meshes[porteurs[0].mesh].primitives.length,1);
  const [p] = doc.meshes[porteurs[0].mesh].primitives;
  assert.equal(p.mode ?? 4,4);
  assert.equal(p.targets,undefined);
  const indices = lire(p.indices).flat(), pos = lire(p.attributes.POSITION);
  const poids = lire(p.attributes.WEIGHTS_0), joints = lire(p.attributes.JOINTS_0);
  const inverse = lire(skin.inverseBindMatrices);
  assert.equal(pos.length,poids.length);
  assert.equal(pos.length,joints.length);
  assert.equal(inverse.length,21);
  const pistes = animation.channels.map(({target,sampler}) => {
    const {input,output,interpolation} = animation.samplers[sampler];
    assert.equal(target.path,'rotation');
    assert.ok(skin.joints.includes(target.node));
    assert.equal(interpolation ?? 'LINEAR','LINEAR');
    const temps = lire(input).flat(), valeurs = lire(output);
    assert.equal(temps.length,valeurs.length);
    return {os:skin.joints.indexOf(target.node), temps, valeurs};
  });
  assert.ok(pistes.length >= 5);
  const os = skin.joints.map(j => {
    const n = doc.nodes[j];
    return {nom:n.name, local:matrice(n), enfants:(n.children || []).map(k => skin.joints.indexOf(k))};
  });
  function poser(t,cle) {
    const noeuds = doc.nodes.map(n => ({...n}));
    for (const piste of pistes) {
      const k = piste.temps.findIndex(v => v >= Math.fround(t));
      assert.ok(k >= 0);
      assert.equal(piste.temps[k] === Math.fround(t),cle,'Classification de la pose '+t);
      const q = piste.valeurs;
      if (cle) noeuds[skin.joints[piste.os]].rotation = q[k];
      else {
        assert.ok(k > 0);
        const u = (t-piste.temps[k-1])/(piste.temps[k]-piste.temps[k-1]);
        noeuds[skin.joints[piste.os]].rotation = interpoler(q[k-1],q[k],u,true);
      }
    }
    const monde = [];
    function visiter(i,parent) {
      monde[i] = composer(parent,matrice(noeuds[i]));
      for (const enfant of noeuds[i].children || []) visiter(enfant,monde[i]);
    }
    for (const i of doc.scenes[doc.scene ?? 0].nodes) visiter(i,matrice({}));
    const liaisons = skin.joints.map((j,k) => composer(monde[j],inverse[k]));
    return pos.map((p,i) => {
      const somme = [0,0,0];
      for (let k=0;k<4;k++) {
        const w = poids[i][k];
        if (!w) continue;
        const q = transformer(liaisons[joints[i][k]],[...p,1]);
        for (let d=0;d<3;d++) somme[d] += w*q[d];
      }
      return somme;
    });
  }
  return {indices, os, pistes, inverse, poser};
}

// Dans le repère monde, chaque pixel est couvert si son centre est dans un triangle.
function rasteriser(points,indices,largeur,hauteur) {
  const masque = new Uint8Array(largeur*hauteur);
  for (let i=0;i<indices.length;i+=3) {
    const triangle = [points[indices[i]],points[indices[i+1]],points[indices[i+2]]];
    const ys = triangle.map(p => p[1]);
    for (let y=Math.ceil(Math.min(...ys)-.5); y<Math.max(...ys)-.5; y++) {
      const coupe = [];
      for (let j=0;j<3;j++) {
        const [ax,ay] = triangle[j], [bx,by] = triangle[(j+1)%3];
        if ((ay <= y+.5) !== (by <= y+.5))
          coupe.push(ax + (y+.5-ay)*(bx-ax)/(by-ay));
      }
      assert.equal(coupe.length,2);
      const debut = Math.ceil(Math.min(...coupe)-.5), fin = Math.ceil(Math.max(...coupe)-.5);
      masque.fill(1,y*largeur+debut,y*largeur+fin);
    }
  }
  return masque;
}

function iou(a,b) {
  let commun = 0, union = 0;
  for (let i=0;i<a.length;i++) {
    commun += a[i]&b[i];
    union += a[i]|b[i];
  }
  assert.ok(union > 0,'Masques vides');
  return commun/union;
}

function comparer(a,b,indicesA,indicesB,axe) {
  const ensembles = [a,b].map(points => points.map(p => [p[axe]/pixel,p[2]/pixel]));
  let xMin=Infinity, xMax=-Infinity, yMin=Infinity, yMax=-Infinity;
  for (const points of ensembles) for (const [x,y] of points) {
    xMin = Math.min(xMin,x); xMax = Math.max(xMax,x);
    yMin = Math.min(yMin,y); yMax = Math.max(yMax,y);
  }
  const gauche = Math.floor(xMin), haut = Math.floor(yMin);
  const largeur = Math.ceil(xMax)-gauche+1, hauteur = Math.ceil(yMax)-haut+1;
  assert.ok(largeur > 0 && hauteur > 0 && largeur*hauteur < 2e6);
  const masques = ensembles.map((points,i) => rasteriser(points.map(([x,y]) => [x-gauche,y-haut]),
    i === 0 ? indicesA : indicesB,largeur,hauteur));
  return iou(...masques);
}

const carre = [[0,0],[2,0],[2,2],[0,2]], triangles = [0,1,2,2,3,0];
const connu = rasteriser(carre,triangles,3,2);
assert.deepEqual([...connu],[1,1,0,1,1,0]);
assert.equal(iou(connu,rasteriser(carre.map(([x,y]) => [x+1,y]),triangles,3,2)),1/3);

const dossier = fs.mkdtempSync(path.join(os.tmpdir(),'galbe-silhouette-'));
try {
  function cli(...args) {
    execFileSync(process.execPath,[agent,...args],{cwd:dossier,timeout:180000});
  }
  cli('--vide','--requete',main,'--sortie','original.galbescene');
  const requete = {action:'construire',etapes:[{action:'retopologiser',objet:1,cible:6000,angle:70,ecartMaxMm:.7}]};
  fs.writeFileSync(path.join(dossier,'lot.json'),JSON.stringify(requete));
  cli('original.galbescene','--requete','lot.json','--sortie','derive.galbescene');
  const derive = JSON.parse(fs.readFileSync(path.join(dossier,'derive.galbescene')));
  assert.equal(derive.objets.length,2);
  assert.equal(derive.objets.find(o => o.id === 1).visible,false);
  assert.notEqual(derive.actif,1);
  assert.equal(derive.objets.find(o => o.id === derive.actif).visible,true);
  const [a,b] = ['original','derive'].map(nom => {
    cli(nom+'.galbescene','--sortie',nom+'.glb');
    return lireMain(path.join(dossier,nom+'.glb'));
  });
  assert.equal(a.indices.length/3,28252);
  assert.equal(b.indices.length/3,6000);
  for (const champ of ['os','pistes','inverse']) assert.deepEqual(b[champ],a[champ],champ);
  const poses = [[0,true],[.34,true],[.515,false],[.7,true],[1.04,true],[1.075,false],
    [1.2,true],[1.675,false],[2,true]];
  const minima = [1,1];
  let repos, excursion = 0;
  for (const [t,cle] of poses) {
    const avant = a.poser(t,cle), apres = b.poser(t,cle);
    repos ??= apres;
    for (const [i,p] of apres.entries()) {
      excursion = Math.max(excursion,Math.hypot(...p.map((v,d) => v-repos[i][d])));
    }
    for (const axe of [0,1]) {
      const score = comparer(avant,apres,a.indices,b.indices,axe);
      assert.ok(score >= seuil,'IoU '+score+' sur '+['XZ','YZ'][axe]+' à '+t+' s');
      minima[axe] = Math.min(minima[axe],score);
    }
  }
  assert.ok(excursion > .04,'La peau exportée doit fléchir de plus de 40 mm');
  console.log('Main, 28252 → 6000 triangles, 21 os, '+poses.length+' poses dont 3 entre clés. '+
    'IoU mini XZ '+minima[0].toFixed(5)+', YZ '+minima[1].toFixed(5)+
    ' (0,5 mm/pixel), excursion '+(excursion*1000).toFixed(2)+' mm.');
} finally {
  fs.rmSync(dossier,{recursive:true,force:true});
}
