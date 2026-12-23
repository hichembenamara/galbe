'use strict';
const assert=require('node:assert/strict');
const g=require(process.env.GALBE_AGENT||'../dist/galbe-agent.cjs');
const vide={galbeScene:1,actif:0,objets:[]},cache=new Map();
const construire=(s,...etapes)=>g.traiterOrdre(s,{action:'construire',etapes}).scene;
const regler=pile=>({action:'regler',objet:1,pile});
const appliquer=s=>construire(s,{action:'appliquerPile',objet:1});
const relire=s=>g.lireScene(g.ecrireScene(s));
const grille=construire(vide,{action:'fabriquer',recette:'@ grille 7 3 60 14'});
const coque={type:'solidifier',actif:true,axe:'z',decalage:0,valeur:1,cles:[{t:.75,valeur:4},{t:2,valeur:1}]};
const torsion={type:'torsion',actif:true,axe:'x',valeur:-20,cles:[{t:1.25,valeur:55},{t:2,valeur:-10}]};
const cone={type:'effiler',actif:true,axe:'x',valeur:30,limites:[.1,.8],origine:[3,0,1]};
const courbe={...torsion,type:'courber',axe:'y',valeur:-5,cles:[{t:1,valeur:20}]};
const lier={action:'lier',objet:1,os:[{nom:'Axe',tete:[0,0,0],queue:[10,0,0],rayon:20,parent:-1,
  cles:[{t:0,r:[0,0,0]},{t:1,r:[0,0,45]}]}]};
function figer({cles,...m},temps){
  let t=0,valeur=m.valeur;
  for(const c of cles||[]){
    if(temps<c.t)return {...m,valeur:valeur+(c.valeur-valeur)*(temps-t)/(c.t-t)};
    ({t,valeur}=c);
  }
  return {...m,valeur};
}
function ecart(a,b){
  assert.equal(a.length,b.length);
  let e=0;
  for(let i=0;i<a.length;i+=3)e=Math.max(e,Math.hypot(a[i]-b[i],a[i+1]-b[i+1],a[i+2]-b[i+2]));
  return e;
}
let pire=0;
for(const pile of [[coque,torsion],[torsion,coque],[torsion,cone],[torsion,courbe],[courbe,torsion]]){
  const etapes=pile.includes(coque)||pile.includes(cone)?[lier]:[];
  const source=relire(construire(grille,regler(pile),...etapes)),avant=g.ecrireScene(source);
  assert.equal(source.galbeScene,21);
  if(etapes.length){
    const t=.4,p=g.evaluerScene(source,t)[0].pos;
    const r=g.traiterOrdre(source,{action:'mesurerPose',objet:1,temps:t,sommets:[0,1,7]}).rapport;
    for(const v of r.sommets)assert(ecart(v.p,p.slice(v.i*3,v.i*3+3))<1e-10);
  }
  const cuite=relire(appliquer(source));
  assert(cuite.objets[0].formes.length<=8);
  for(const t of [3,.375,0,2,.75,1.25,.375,...Array.from({length:64},(_,i)=>(i+.5)/32)]){
    const pose=g.evaluerScene(source,t,0,cache)[0];
    const fixe=construire(grille,regler(pile.map(m=>figer(m,t))),...etapes);
    const temoin=g.evaluerScene(fixe,t,0,cache)[0];
    assert.deepEqual(pose.faces,temoin.faces);
    assert(ecart(pose.pos,temoin.pos)<1e-10);
    pire=Math.max(pire,ecart(pose.pos,g.evaluerScene(cuite,t,0,cache)[0].pos));
  }
  assert(pire<=.02,pire+' mm');
  assert.deepEqual(g.exporterSceneAnimee(source),g.exporterSceneAnimee(cuite));
  assert.equal(g.ecrireScene(source),avant);
}
assert.deepEqual(g.traiterOrdre(construire(grille,regler([cone])),{action:'inspecter'}).rapport.objets[0].pile,[cone]);
const plan=construire(vide,{action:'ajouter',forme:'plan'});
const coins={type:'catmullClark',actif:true,axe:'z',valeur:1,plisSommets:[{sommet:1,poids:.25}]};
const text=g.ecrireScene(construire(plan,regler([coins]))),projet=JSON.parse(text);
assert.equal(projet.galbeScene,21);
assert.equal(g.ecrireScene(g.lireScene(text)),text);
assert.throws(()=>g.lireScene(JSON.stringify({...projet,galbeScene:20})),/format/i);
projet.objets[0].pile[0].plisSommets[0].poids=1.1;
assert.throws(()=>g.lireScene(JSON.stringify(projet)),/poids/);
for(const pile of [[coque,torsion,coque],[torsion,coins],[{...torsion,limites:[.9,.2]},cone]]){
  const avant=g.ecrireScene(plan);
  assert.throws(()=>g.traiterOrdre(plan,{action:'simuler',operation:'construire',etapes:[regler(pile)]}));
  assert.equal(g.ecrireScene(plan),avant);
}
// Les tours entiers entre deux clés peuvent tromper les trois sondes de position.
const rapide={...torsion,axe:'z',valeur:0,origine:[0,0,-.016743183135986328],cles:[{t:1,valeur:360}]};
const neutre={type:'effiler',actif:true,axe:'z',valeur:0};
const tours=construire(plan,regler([rapide,neutre]));
assert(ecart(g.evaluerScene(tours,0)[0].pos,g.evaluerScene(tours,.125)[0].pos)>42);
const piste=k=>({...cone,cles:Array.from({length:151},(_,i)=>({t:(2*i+k)/100,valeur:i%2}))});
for(const s of [tours,construire(grille,regler([piste(1),piste(2)]))]){
  const original=g.ecrireScene(s);
  assert.throws(()=>appliquer(s),/301/);
  assert.throws(()=>g.exporterSceneAnimee(s),/301/);
  assert.throws(()=>g.traiterOrdre(s,{action:'simuler',operation:'construire',etapes:[{action:'appliquerPile',objet:1}]}),/301/);
  assert.equal(g.ecrireScene(s),original);
}
console.log('Piles composées, deux ordres, cache, peau, GLB et refus atomiques. Écart maximal',pire,'mm.');
