'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'galbe-aligner-'));
const cli = path.resolve(__dirname, '../dist/galbe-agent.cjs');
const cube = nom => ({action:'ajouter', forme:'cube', nom});
const objets = [cube('Cible'), cube('Source'),
  {action:'regler', objet:1, parent:0, p:[24,-9,12], r:[19,27,-43], s:[1.4,.7,1.8]},
  {action:'regler', objet:2, parent:0, p:[-17,11,8], r:[35,-22,13], s:[.8,1.7,1.1]}];
const support = [cube('Support'),
  {action:'regler', objet:3, parent:0, p:[-12,31,-7], r:[-17,33,28], s:[1.6,.65,1.2]},
  {action:'regler', objet:1, parent:3}];
const defaut = {action:'aligner', objet:2, face:0, cible:1, faceCible:2};
const explicite = {...defaut, poids:[.5,0,.5], poidsCible:[.2,.3,.5],
  coin:0, coinCible:1, jeuMm:.4, torsion:30, temps:0};

const plus = (a,b) => a.map((v,i) => v+b[i]);
const moins = (a,b) => a.map((v,i) => v-b[i]);
const fois = (v,k) => v.map(x => x*k);
const croix = ([x,y,z],[u,v,w]) => [y*w-z*v,z*u-x*w,x*v-y*u];
const unite = v => fois(v, 1/Math.hypot(...v));
function proche(a,b,epsilon,message) {
  const ecart = Math.hypot(...moins(a,b));
  assert.ok(ecart <= epsilon, message + ' : écart ' + ecart);
}

function construire(etapes, refus=false) {
  const requete = path.join(dir,'requete.json'), sortie = path.join(dir,'scene.glb');
  fs.rmSync(sortie,{force:true});
  fs.writeFileSync(requete,JSON.stringify({action:'construire',etapes}));
  const r = spawnSync(process.execPath,[cli,'--requete',requete,'--sortie',sortie],{encoding:'utf8'});
  if (r.error) throw r.error;
  if (refus) {
    assert.ok(r.status !== 0 || JSON.parse(r.stdout).ok === false,'Étape invalide acceptée');
    assert.equal(fs.existsSync(sortie),false);
    return;
  }
  assert.equal(r.status,0,r.stderr || r.stdout);
  assert.equal(JSON.parse(r.stdout).ok,true,r.stdout);
  const bytes = fs.readFileSync(sortie);
  assert.equal(bytes.toString('ascii',0,4),'glTF');
  assert.equal(bytes.readUInt32LE(4),2);
  assert.equal(bytes.readUInt32LE(8),bytes.length);
  const end = 20 + bytes.readUInt32LE(12);
  const doc = JSON.parse(bytes.toString('utf8',20,end));
  assert.equal(bytes.readUInt32LE(end+4),0x004e4942);
  function lire(id) {
    const a=doc.accessors[id], view=doc.bufferViews[a.bufferView];
    const [width,method] = {5121:[1,'readUInt8'],5123:[2,'readUInt16LE'],
      5125:[4,'readUInt32LE'],5126:[4,'readFloatLE']}[a.componentType];
    const n = {SCALAR:1,VEC3:3}[a.type];
    const start = end+8+(view.byteOffset || 0)+(a.byteOffset || 0);
    return Array.from({length:a.count},(_,i) => Array.from({length:n},(_,k) =>
      bytes[method](start+i*(view.byteStride || n*width)+k*width)));
  }
  function monde(node,p) {
    const q=node.rotation || [0,0,0,1], scale=node.scale || [1,1,1];
    const v=p.map((x,i) => x*scale[i]);
    const t=fois(croix(q,v),2);
    const point=plus(node.translation || [0,0,0],plus(v,plus(fois(t,q[3]),croix(q,t))));
    const parent=doc.nodes.find(n => n.children?.includes(doc.nodes.indexOf(node)));
    return parent ? monde(parent,point) : fois(point,1000);
  }
  return nom => {
    const node=doc.nodes.find(n => n.name === nom);
    const prim=doc.meshes[node.mesh].primitives[0];
    const points=lire(prim.attributes.POSITION).map(p => monde(node,p));
    return prim.indices === undefined ? points : lire(prim.indices).map(([i]) => points[i]);
  };
}

function repere(points,face,coin=0,poids=[1/3,1/3,1/3]) {
  const f=points.slice(3*face,3*face+3);
  return {
    ancre:f.reduce((a,p,i) => plus(a,fois(p,poids[i])),[0,0,0]),
    normale:unite(croix(moins(f[1],f[0]),moins(f[2],f[0]))),
    tangente:unite(moins(f[(coin+1)%3],f[coin]))
  };
}
function verifier(base,etape) {
  const avant=construire(base), apres=construire([...base,etape]);
  const source=apres('Source'), initial=avant('Source'), cible=avant('Cible');
  const fixe=apres('Cible');
  assert.equal(source.length,36);
  assert.equal(initial.length,source.length);
  assert.equal(fixe.length,cible.length);
  cible.forEach((p,i) => proche(p,fixe[i],.001,'cible immobile'));
  // Toutes les distances entre sommets survivent au déplacement rigide de la source.
  source.forEach((p,i) => {
    for (let j=0;j<i;j++)
      proche([Math.hypot(...moins(p,source[j]))],[Math.hypot(...moins(initial[i],initial[j]))],.001,'dimensions source');
  });
  const a=repere(source,etape.face,etape.coin,etape.poids);
  const b=repere(cible,etape.faceCible,etape.coinCible,etape.poidsCible);
  proche(a.ancre,plus(b.ancre,fois(b.normale,etape.jeuMm ?? 0)),.001,'ancre et jeu monde en mm');
  proche(a.normale,fois(b.normale,-1),1e-5,'normales opposées');
  const rad=(etape.torsion ?? 0)*Math.PI/180;
  proche(a.tangente,plus(fois(b.tangente,Math.cos(rad)),
    fois(croix(b.normale,b.tangente),Math.sin(rad))),1e-5,'tangente orientée et torsion');
}
try {
  const exemple = nom => construire(JSON.parse(fs.readFileSync(path.resolve(__dirname,'../examples/'+nom+'.json'))).etapes);
  const balise=exemple('Balise');
  const bride=repere(balise('Capteur · bride'),0,2,[1,0,0]);
  const carter=repere(balise('Carter · blindage'),2,1,[.5,.5,0]);
  proche(bride.ancre,plus(carter.ancre,fois(carter.normale,.12)),1e-4,'jeu de Balise');
  proche(bride.normale,fois(carter.normale,-1),1e-5,'orientation de la bride');
  // Y glTF porte la hauteur Z du ruban aux deux connecteurs.
  const hauteurs=exemple('Nappe')('Nappe · souple').filter(p=>Math.abs(p[0]+20)<1e-4).map(p=>p[1]);
  proche([Math.min(...hauteurs),Math.max(...hauteurs)],[-5,10],1e-4,'brins du ruban replié');
  verifier(objets,defaut);
  verifier([...objets,...support],explicite);
  verifier(objets,{...explicite,coin:2,jeuMm:-1.3,torsion:-47});
  for (const invalide of [{cible:2},{face:12},{coin:3}])
    construire([...objets,{...defaut,...invalide}],true);
  console.log('Alignement GLB vérifié sur racines et cible parentée, jeux signés, torsions, dimensions et trois refus.');
} finally {
  fs.rmSync(dir,{recursive:true,force:true});
}
