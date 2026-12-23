'use strict';
const assert=require('node:assert/strict');
const g=require(process.env.GALBE_AGENT||'../dist/galbe-agent.cjs');
const vide={galbeScene:1,actif:0,objets:[]},cache=new Map();
const construire=(s,...etapes)=>g.traiterOrdre(s,{action:'construire',etapes}).scene;
const regler=(...pile)=>({action:'regler',objet:1,pile});
const appliquer=s=>construire(s,{action:'appliquerPile',objet:1});
const relire=s=>g.lireScene(g.ecrireScene(s));
const cube=construire(vide,{action:'ajouter',forme:'cube'});
const vivant=(s,t)=>g.evaluerScene(s,t,0,cache)[0];
function ecart(a,b){
  assert.equal(a.length,b.length);
  let e=0;
  for(let i=0;i<a.length;i+=3)e=Math.max(e,Math.hypot(a[i]-b[i],a[i+1]-b[i+1],a[i+2]-b[i+2]));
  return e;
}
const torsion={type:'torsion',axe:'x',actif:true,valeur:-35,cles:[{t:.75,valeur:110},{t:2,valeur:15}]};
let pire=0;
for(const type of ['torsion','courber','effiler'])for(const axe of ['x','y','z']){
  const m={...torsion,type,axe};
  const source=relire(construire(cube,regler(m))),avant=g.ecrireScene(source);
  const cuite=relire(appliquer(source));
  assert.equal(source.galbeScene,20);
  assert.equal(cuite.objets[0].formes.length===1,type==='effiler');
  for(const t of [3,.375,0,2,.75,.125,1.875,3]){
    const valeur=t<.75?-35+145*t/.75:t<2?110-95*(t-.75)/1.25:15;
    const fixe=construire(cube,regler({type,axe,actif:true,valeur}));
    assert(ecart(vivant(source,t).pos,g.evaluerScene(fixe,t)[0].pos)<1e-10);
  }
  const autre=construire(source,regler({...m,cles:[{t:.75,valeur:10}]}));
  for(const s of [source,autre,source])assert.deepEqual(vivant(s,.75).pos,g.evaluerScene(s,.75)[0].pos);
  for(let i=0;i<=201;i++){
    const t=i/100,p=vivant(source,t).pos,q=g.evaluerScene(cuite,t)[0].pos;
    pire=Math.max(pire,ecart(p,q));
  }
  assert(pire<=.02,type+' : '+pire+' mm');
  assert.deepEqual(g.exporterSceneAnimee(source),g.exporterSceneAnimee(cuite));
  assert.equal(g.ecrireScene(source),avant);
}
const volute=g.traiterOrdre(vide,require('../examples/Volute.json')).scene;
const realisee=appliquer(volute);
assert(realisee.objets[0].base.uv&&realisee.objets[0].affectation.includes(1));
const lier={action:'lier',objet:1,os:[{nom:'Pivot',tete:[0,0,0],queue:[10,0,0],rayon:20,parent:-1,
  cles:[{t:0,r:[0,0,0]},{t:1,r:[0,0,45]}]}]};
const liee=construire(volute,lier),animee=appliquer(liee);
for(const temps of [.6,0,1.45]){
  const p=vivant(liee,temps).pos;
  assert(ecart(p,g.evaluerScene(animee,temps)[0].pos)<=.02);
  const {rapport}=g.traiterOrdre(liee,{action:'mesurerPose',objet:1,temps,sommets:[1,5,12]});
  for(const {i,p:q} of rapport.sommets)assert(ecart(q,Array.from(p.slice(3*i,3*i+3),(v,j)=>v-liee.objets[0].p[j]))<1e-10);
}
const glb=Buffer.from(g.exporterSceneAnimee(liee));
const doc=JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12)));
assert.equal(doc.meshes[0].primitives.length,2);
for(const p of doc.meshes[0].primitives)assert(p.targets.length>1&&p.attributes.JOINTS_0!==undefined);
assert(!appliquer(construire(cube,regler({...torsion,cles:[{t:1,valeur:-35}]}))).objets[0].formes);
const original=g.ecrireScene(cube);
for(const pile of [[torsion,{type:'subdiviser',actif:true,axe:'x',valeur:1}],
  ...[[],[{t:0,valeur:1}],[{t:1,valeur:361}],[{t:1,valeur:1,mode:'constant'}]].map(cles=>[{...torsion,cles}]),
  [{...torsion,type:'effiler',valeur:-91}],[{...torsion,type:'lisser'}]]){
  assert.throws(()=>g.traiterOrdre(cube,{action:'simuler',operation:'construire',etapes:[regler(...pile)]}));
}
assert.equal(g.ecrireScene(cube),original);
for(const [m,motif] of [[{valeur:-360,cles:[{t:1,valeur:360}]},/huit formes/],
  [{cles:Array.from({length:20},(_,i)=>({t:(i+1)/2,valeur:i%2?0:100}))},/301 clés/]]){
  const s=construire(cube,regler({...torsion,...m})),texte=g.ecrireScene(s);
  assert.throws(()=>appliquer(s),motif);
  assert.throws(()=>g.exporterSceneAnimee(s),motif);
  assert.equal(g.ecrireScene(s),texte);
}
console.log('Trois déformations, trois axes, cache, peau, matières, réalisation et GLB. Écart maximal',pire,'mm.');
