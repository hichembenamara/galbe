'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const agent=path.resolve(process.env.GALBE_AGENT||__dirname+'/../dist/galbe-agent.cjs');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-catmull-'));
const coquille=require('../examples/Coquille.json');
const construire=(...etapes)=>({action:'construire',etapes});
const exporter=nom=>({action:'exporter',nom});
const fichier=nom=>fs.readFileSync(path.join(dir,nom));
const session=lignes=>{
  const input=lignes.map(([revision,requete,controles=[]],id)=>JSON.stringify({id,revision,requete,controles})).join('\n')+'\n';
  const sorties=execFileSync(process.execPath,[agent,'--session','--dossier',dir],{cwd:dir,input,encoding:'utf8'}).trim().split('\n').map(JSON.parse);
  assert.equal(sorties.length,lignes.length);
  sorties.forEach((v,i)=>assert.equal(v.id,i));
  return sorties;
};

try{
  const [cube,uv,lisser]=coquille.etapes,avant=construire(cube,uv,
    {action:'texturer',objet:1,image:{largeur:2,hauteur:1,pixels:'/wAAAP8A'}});
  const etape={...lisser,plis:[0,1,3,4],poidsPlis:[0,.25,.5,1],plisSommets:[{sommet:1,poids:.25},{sommet:6,poids:1}],ecartMaxMm:13};
  const action=construire(etape),simulation={...action,action:'simuler',operation:'construire'};
  const verifier={action:'mesurer',objet:2,ferme:true,maxTriangles:768};
  const erreurs=[{attendu:7},{attendu:null},{objet:2},{plis:[2]},{plis:[0,0]},{plis:[18]},{niveaux:4},{niveaux:0},
    {niveaux:1.5},{plis:null},{plis:['0']},{ecartMaxMm:-1},{ecartMaxMm:1},{masquerSource:1},{inconnu:true},
    ...[null,[null],[{}],[{sommet:8,poids:1}],[{sommet:0,poids:-1}],[{sommet:1,poids:.2,extra:true}],
       [{sommet:1,poids:0},{sommet:1,poids:.2}]].map(plisSommets=>({plisSommets})),
    ...[null,[],[1,2,3],[0,-.1,1,1],[0,1,1,1.1],[0,1,1,'1']].map(poidsPlis=>({poidsPlis}))];
  const avantRefus=[[0,avant],[1,exporter('avant.galbescene')]];
  const refus=[...erreurs.map(m=>[1,construire({...('plis' in m?lisser:etape),...m})]),
    [1,construire({action:'epingler',objet:1,mode:'coins',indices:[0],marquer:true},etape)],
    [1,construire({action:'regler',objet:1,pile:[{type:'reseau',axe:'x',valeur:2,actif:true}]},etape)],
    [1,action,[{...verifier,maxTriangles:767}]]];
  const r=session([...avantRefus,...refus,[1,simulation,[verifier]],[1,exporter('simulation.galbescene')],
    [1,action,[verifier]],[2,exporter('apres.galbescene')],[2,exporter('apres.glb')],
    [2,{action:'annuler'}],[3,exporter('annule.galbescene')],[3,{action:'retablir'}],[4,exporter('retabli.galbescene')]]);
  for(const x of r.slice(2,2+refus.length))assert(!x.ok&&x.revision===1&&x.erreur,JSON.stringify(x));
  const reste=r.slice(2+refus.length);
  for(const x of [...r.slice(0,2),...reste])assert(x.ok,JSON.stringify(x));
  const sim=reste[0],fait=reste[2];
  assert.equal(sim.revision,1);assert.equal(fait.revision,2);
  assert.deepEqual(sim.rapport.etapes,fait.rapport.etapes);
  assert.deepEqual(sim.rapport.controles,fait.rapport.controles);
  const a=fait.rapport.etapes[0],v=fait.rapport.controles[0].objets[0];
  assert.deepEqual([a.source,a.repere,a.quads,a.trianglesSeuls,a.plis,a.bords,a.ilotsAvant,a.ilotsApres],[1,'repos-local',6,0,4,0,6,6]);
  assert.deepEqual([a.sommets,a.triangles,v.euler],[386,768,2]);
  assert.equal(a.plisProgressifs,2);assert.equal(a.plisSommets,2);
  assert(a.ecart.maxMm>1&&a.ecart.maxMm<=13);
  assert.deepEqual(fichier('avant.galbescene'),fichier('simulation.galbescene'));
  assert.deepEqual(fichier('avant.galbescene'),fichier('annule.galbescene'));
  assert.deepEqual(fichier('apres.galbescene'),fichier('retabli.galbescene'));
  const scene=JSON.parse(fichier('apres.galbescene')),source=JSON.parse(fichier('avant.galbescene'));
  const base=(s,o)=>s.bases?s.bases[o.base]:o.base;
  assert.deepEqual(scene.objets.map(o=>o.visible),[false,true]);
  assert.deepEqual(base(scene,scene.objets[0]),base(source,source.objets[0]));
  const glb=fichier('apres.glb'),g=JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12)));
  assert.equal(g.meshes.length,1);assert.equal(g.images.length,1);
  const p=g.meshes[0].primitives[0];
  assert.equal(g.accessors[p.indices].count,3*768);
  assert.equal(g.accessors[p.attributes.TEXCOORD_0].count,g.accessors[p.attributes.POSITION].count);
  const [sceneReelle]=session([[0,coquille]]);
  assert(sceneReelle.ok,sceneReelle.erreur);
  const variantes=sceneReelle.rapport.etapes.filter(e=>e.action==='catmullClark');
  assert.deepEqual(variantes.map(e=>[e.plis,e.triangles,e.ilotsApres]),[[0,768,6],[4,768,6],[8,768,6]]);
  console.log('Coquille et Catmull-Clark en session, simulation, seuil, refus atomiques, UV, texture et GLB OK.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
