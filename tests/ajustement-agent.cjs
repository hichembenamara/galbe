'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const agent=path.resolve(process.env.GALBE_AGENT||path.join(__dirname,'../dist/galbe-agent.cjs'));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-ajustement-'));
const fichier=nom=>path.join(dir,nom+'.galbescene');
const construire=(...etapes)=>({action:'construire',etapes}),exporter=nom=>({action:'exporter',nom:nom+'.galbescene'});
const lire=nom=>JSON.parse(fs.readFileSync(fichier(nom),'utf8'));
function session(lignes,initial){
  const input=lignes.map(([revision,requete],id)=>JSON.stringify({id,revision,requete})).join('\n')+'\n';
  const out=execFileSync(process.execPath,[agent,'--session',...(initial?[fichier(initial)]:[]),'--dossier',dir],{input,encoding:'utf8',timeout:30000});
  const r=out.trim().split(/\r?\n/).map(JSON.parse);assert.equal(r.length,lignes.length);return r;
}
function base(nom,id){const s=lire(nom),o=s.objets.find(o=>o.id===id),b=o.base;return s.bases?s.bases[b]:b}
const proche=(a,b,tol=1e-6)=>assert(Math.abs(a-b)<tol,`${a} ≠ ${b}`);
const points=pos=>Array.from({length:pos.length/3},(_,i)=>pos.slice(3*i,3*i+3));
function aretes(base){
  const uniques=new Map();
  for(let i=0;i<base.faces.length;i+=3)for(const [a,b] of [[base.faces[i],base.faces[i+1]],[base.faces[i+1],base.faces[i+2]],[base.faces[i+2],base.faces[i]]]){
    const cle=a<b?`${a},${b}`:`${b},${a}`;if(!uniques.has(cle))uniques.set(cle,{a:Math.min(a,b),b:Math.max(a,b),n:0});uniques.get(cle).n++;
  }
  return [...uniques.values()];
}
try{
  const init=construire({action:'ajouter',forme:'plan'},
    {action:'ajouter',forme:'cube'},
    {action:'projeterUV',objet:2,mode:'boite'},
    {action:'attribuer',objet:2,mode:'sommets',nom:'Persistante',type:'selection',indices:Array.from({length:8},(_,i)=>i),valeur:true});
  const r=session([[0,init],[1,exporter('avant')]]);
  assert(r[0].ok&&r[0].revision===1);
  const cube=base('avant',2),xyz=points(cube.pos),zmax=Math.max(...xyz.map(p=>p[2]));
  const dessus=xyz.map((p,i)=>p[2]===zmax?i:-1).filter(i=>i>=0);
  assert.equal(dessus.length,4,'le cube doit avoir quatre sommets dans sa face supérieure');
  const aplatir={action:'aplatir',objet:2,mode:'sommets',indices:dessus,centre:[0,0,0],normale:[0,0,1],facteur:.5};
  const simuler={...aplatir,action:'simuler',operation:'aplatir'};
  const [simulation,avantSim,fait,apres,annule,apresAnnule,limite,apresLimite,invalide,apresInvalide]=session([
    [0,simuler],[0,exporter('simulation')],[0,aplatir],[1,exporter('apres')],
    [1,{action:'annuler'}],[2,exporter('annule')],
    [2,{...aplatir,limiteMm:.49}],[2,exporter('apres-limite')],
    [2,{...aplatir,indices:[999999]}],[2,exporter('apres-invalide')]],'avant');
  assert.deepEqual([simulation.revision,fait.revision,annule.revision,limite.revision,invalide.revision],[0,1,2,2,2]);
  assert(simulation.ok&&fait.ok&&annule.ok);assert(!limite.ok&&!invalide.ok);
  for(const key of ['centre','normale','deplacementMaxMm','ecartPlanAvantMm','ecartPlanApresMm'])assert(key in fait.rapport,key);
  assert.deepEqual(simulation.rapport,{...fait.rapport,action:'simuler',applique:false});
  proche(fait.rapport.deplacementMaxMm,zmax*.5);proche(fait.rapport.ecartPlanApresMm,zmax*.5);
  proche(fait.rapport.ecartPlanAvantMm,zmax);assert.deepEqual(fait.rapport.centre,[0,0,0]);assert.deepEqual(fait.rapport.normale,[0,0,1]);
  const cubeApres=base('apres',2);
  for(const i of dessus)proche(cubeApres.pos[3*i+2],zmax*(1-.5));
  assert.deepEqual(cubeApres.faces,cube.faces);assert.deepEqual(cubeApres.uv,cube.uv);
  assert.deepEqual(cubeApres.attributs,cube.attributs);
  assert.deepEqual(lire('simulation'),lire('avant'),'simulation sans mutation');
  assert.deepEqual(lire('annule'),lire('avant'),'annulation complète');
  assert.deepEqual(lire('apres-limite'),lire('annule'),'limite refusée sans mutation');
  assert.deepEqual(lire('apres-invalide'),lire('annule'),'sélection invalide refusée sans mutation');
  assert.match(limite.erreur,/limite/i);assert.match(invalide.erreur,/sélection|indice|sommet/i);
  const plan=base('avant',1),edges=aretes(plan),boucle=edges.map((e,i)=>e.n===1?i:-1).filter(i=>i>=0);
  const sommetsBoucle=[...new Set(boucle.flatMap(i=>[edges[i].a,edges[i].b]))];
  assert.equal(boucle.length,4,'le plan doit avoir une boucle de bord carrée');
  const circulariser={action:'circulariser',objet:1,mode:'aretes',indices:boucle,regulier:true,rayon:18};
  const [cercle,avantCercle,faitCercle,apresCercle]=session([
    [0,{...circulariser,action:'simuler',operation:'circulariser'}],[0,exporter('simulation-cercle')],
    [0,circulariser],[1,exporter('cercle')]],'avant');
  assert(cercle.ok&&faitCercle.ok);assert.equal(cercle.revision,0);assert.equal(faitCercle.revision,1);
  for(const key of ['centre','normale','deplacementMaxMm','ecartPlanAvantMm','ecartPlanApresMm','rayon','ecartRayonAvantMm','ecartRayonApresMm'])assert(key in faitCercle.rapport,key);
  assert.deepEqual(cercle.rapport,{...faitCercle.rapport,action:'simuler',applique:false});proche(faitCercle.rapport.ecartPlanApresMm,0);proche(faitCercle.rapport.ecartRayonApresMm,0);
  const planApres=base('cercle',1),coords=points(planApres.pos),centre=faitCercle.rapport.centre,radii=sommetsBoucle.map(i=>Math.hypot(...coords[i].map((v,k)=>v-centre[k])));
  proche(faitCercle.rapport.rayon,18);
  for(const radius of radii)proche(radius,faitCercle.rapport.rayon);
  assert.deepEqual(lire('simulation-cercle'),lire('avant'),'simulation du cercle sans mutation');
  console.log('Aplatissement et circularisation : rapports numériques, UV, sélection persistante, simulation, annulation et refus atomiques vérifiés.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
