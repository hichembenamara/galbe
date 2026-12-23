const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const lire = nom => fs.readFileSync(path.join(__dirname, '..', nom));
vm.runInThisContext(lire('portable/moteur.js').toString().replace('/*WASM*/', lire('dist/galbe.wasm').toString('base64')));
for (const nom of ['plateau','camera','rendu','animation','uv','modificateurs','scene','elements','attributs',
                   'mouvement','formes','squelette','tissu','construction'])
  vm.runInThisContext(lire('studio/'+nom+'.js').toString(), {filename:nom+'.js'});

const soustraire = (a,b) => a.map((v,i) => v-b[i]);
const produit = (a,b) => a.reduce((s,v,i) => s+v*b[i], 0);
function distanceSegment(p, a, b) {
  const ab = soustraire(b,a), ap = soustraire(p,a);
  const u = Math.max(0, Math.min(1, produit(ap,ab)/produit(ab,ab) || 0));
  return Math.hypot(...ap.map((v,i) => v-u*ab[i]));
}
function distanceTriangle(p, a, b, c) {
  const ab = soustraire(b,a), ac = soustraire(c,a), ap = soustraire(p,a);
  const aa = produit(ab,ab), cc = produit(ac,ac), mixte = produit(ab,ac);
  const pa = produit(ap,ab), pc = produit(ap,ac), det = aa*cc-mixte*mixte;
  const u = (cc*pa-mixte*pc)/det, v = (aa*pc-mixte*pa)/det;
  if (det>0 && u>=0 && v>=0 && u+v<=1)
    return Math.hypot(...ap.map((x,i) => x-u*ab[i]-v*ac[i]));
  return Math.min(distanceSegment(p,a,b), distanceSegment(p,b,c), distanceSegment(p,c,a));
}
const abc = [[0,0,0],[4,0,0],[0,4,0]];
assert.equal(distanceTriangle([1,1,2], ...abc), 2);
assert.equal(distanceTriangle([2,-1,0], ...abc), 1);
assert.equal(distanceTriangle([-3,-4,0], ...abc), 5);

const exemple = JSON.parse(lire('examples/Voile.json'));
const {scene} = construireScene({galbeScene:1,actif:0,objets:[]}, exemple);
const tissu = exemple.etapes.find(e => e.action==='tissu');
const support = scene.objets.find(o => o.nom==='Support sphérique');
const recette = exemple.etapes.find(e => e.action==='fabriquer' && e.nom===support.nom).recette;
const rayon = Number(/^@ ico ([\d.]+) \d+$/.exec(recette)[1]);
assert.equal(tissu.duree, 1.2);
assert.equal(support.parent, 0);
const cache = new Map();
let minimum = Infinity, instant, triangle;
for (let k=0; k<=120; k++) {
  const t = k/100, monde = evaluerScene(scene,t,0,cache);
  const drap = monde.find(o => o.id===tissu.objet), sphere = monde.find(o => o.id===support.id);
  const centre = poseScene(support,t).p;
  for (let i=0; i<sphere.pos.length; i+=3)
    assert(Math.abs(Math.hypot(...soustraire(sphere.pos.subarray(i,i+3),centre))-rayon)<1e-4,
      'Référence sphérique incohérente en coordonnées monde');
  const points = Array.from({length:drap.pos.length/3}, (_,i) => drap.pos.subarray(3*i,3*i+3));
  for (let i=0; i<drap.faces.length; i+=3) {
    const [a,b,c] = drap.faces.subarray(i,i+3);
    const jeu = distanceTriangle(centre, points[a], points[b], points[c])-rayon;
    assert(Number.isFinite(jeu), 'Distance de triangle invalide');
    if (jeu<minimum) { minimum=jeu; instant=t; triangle=i/3; }
  }
}
const mesure = 'Jeu minimal '+minimum.toFixed(5)+' mm à '+instant+' s, triangle '+triangle+' (121 instants).';
console.log(mesure);
assert(minimum>=0, 'Le drap perce le support. '+mesure);
assert(minimum<1.5, 'Le drap reste à distance du support. '+mesure);
