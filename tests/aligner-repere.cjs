'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');

const agent = path.resolve(process.env.GALBE_AGENT || path.join(__dirname, '../dist/galbe-agent.cjs'));
const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'galbe-repere-'));
const construire = (...etapes) => ({action:'construire', etapes});
const ajouter = forme => ({action:'ajouter', forme});
const regler = (objet, pose) => ({action:'regler', objet, ...pose});
const exporter = nom => ({action:'exporter', nom:nom + '.galbescene'});
const lire = nom => fs.readFileSync(path.join(dossier, nom + '.galbescene'));
const un = [1,1,1], zero = [0,0,0];
const cles = [{t:0, p:zero, r:zero, s:un}, {t:2, p:[17,-21,34], r:[23,90,30], s:un}];
const aligner = {action:'aligner', objet:2, face:2, cible:3, faceCible:0, temps:2,
  poids:[.2,.3,.5], poidsCible:[.4,.1,.5], jeuMm:2};
const preparer = construire(ajouter('cube'), regler(1,{p:[4,12,7],r:[0,0,30],s:[2,2,2]}),
  ajouter('cube'), regler(2,{parent:1,p:[2,-3,1],r:[21,-17,33],s:[.8,1.3,1.2]}),
  ajouter('plan'), regler(3,{cles}));

function transformer(v, pose) {
  const [x,y,z] = v.map((c,i) => c * pose.s[i]);
  const [a,b,c] = pose.r.map(deg => deg * Math.PI / 180);
  const yy = Math.cos(a)*y - Math.sin(a)*z, zz = Math.sin(a)*y + Math.cos(a)*z;
  const xx = Math.cos(b)*x + Math.sin(b)*zz;
  return [Math.cos(c)*xx - Math.sin(c)*yy, Math.sin(c)*xx + Math.cos(c)*yy,
    -Math.sin(b)*x + Math.cos(b)*zz].map((n,i) => n + pose.p[i]);
}
const difference = (a,b) => a.map((n,i) => n-b[i]);
const unite = v => v.map(n => n/Math.hypot(...v));
const proche = (a,b) => assert(Math.hypot(...difference(a,b)) < 1e-6, JSON.stringify({a,b}));
const ancre = (points,poids) => [0,1,2].map(k => points.reduce((v,p,i) => v+p[k]*poids[i],0));
function normale([a,b,c]) {
  const [x,y,z] = difference(b,a), [u,v,w] = difference(c,a);
  return unite([y*w-z*v,z*u-x*w,x*v-y*u]);
}
try {
  const demandes = [
    [0,preparer],[1,exporter('avant')],
    [1,{...construire(aligner),action:'simuler',operation:'construire'}],[1,exporter('simulation')],
    [1,construire(regler(1,{s:[2,3,4]}),aligner),/non rigide|cisaillement/i],
    [1,construire(regler(3,{parent:2}),aligner),/dépend de la source/],
    [1,construire(regler(2,{cles}),aligner),/pose de la source/],[1,exporter('refus')],
    [1,construire(aligner)],[2,exporter('apres')],[2,{action:'annuler'}],[3,exporter('annule')]
  ];
  const input = demandes.map(([revision,requete],id) => JSON.stringify({id,revision,requete})).join('\n')+'\n';
  const sorties = execFileSync('rtk',['bypass',process.execPath,agent,'--session','--dossier',dossier],
    {input,cwd:dossier,encoding:'utf8'}).trim().split('\n').map(JSON.parse);
  assert.equal(sorties.length,demandes.length);
  sorties.forEach((v,i) => {
    const [revision,,erreur] = demandes[i];
    assert.equal(v.id,i);
    assert.equal(v.ok,!erreur,v.erreur);
    if (erreur) assert.match(v.erreur,erreur);
    assert.equal(v.revision,revision+Number([0,8,10].includes(i)));
  });
  assert.deepEqual(sorties[2].rapport.etapes,sorties[8].rapport.etapes);
  for (const nom of ['simulation','refus','annule']) assert.deepEqual(lire(nom),lire('avant'));
  const [parent,source,cible] = JSON.parse(lire('apres')).objets;
  const avant = JSON.parse(lire('avant')).objets;
  assert.deepEqual(parent,avant[0]);
  assert.deepEqual(cible,avant[2]);
  assert.deepEqual({...source,p:avant[1].p,r:avant[1].r},avant[1]);
  const face = [[-15,-15],[15,-15],[15,15]];
  const a = face.map(([x,y]) => transformer(transformer([x,y,15],source),parent));
  const b = face.map(([x,y]) => transformer([x,y,0],cles[1]));
  const n = normale(b);
  proche(normale(a),n.map(v => -v));
  proche(unite(difference(a[1],a[0])),unite(difference(b[1],b[0])));
  proche(ancre(a,aligner.poids),ancre(b,aligner.poidsCible).map((v,i) => v+n[i]*aligner.jeuMm));
  console.log('Alignement en monde, cible animée, singularité Euler, refus atomiques, simulation et annulation OK.');
} finally {
  fs.rmSync(dossier,{recursive:true,force:true});
}
