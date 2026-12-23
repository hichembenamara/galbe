'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const outil=process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-limites-'));
const source=path.join(tmp,'scene.galbescene'),dossier=path.join(tmp,'sorties');fs.mkdirSync(dossier);
const scene=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../examples/Aster.galbescene'),'utf8'));
const cube=(r)=>({pos:[-r,-r,-r,r,-r,-r,r,r,-r,-r,r,-r,-r,-r,r,r,-r,r,r,r,r,-r,r,r],
  faces:[3,2,1,3,1,0,4,5,6,4,6,7,0,1,5,0,5,4,1,2,6,1,6,5,2,3,7,2,7,6,3,0,4,3,4,7]});
scene.objets.find(o=>o.id===1).base=cube(1);
scene.objets.find(o=>o.id===2).base=cube(.5);
scene.plateau={camera:{nom:'Dessus',position:[-24,0,80],cible:[-24,0,2],focale:32,capteur:32,roulis:0}};
scene.objets.find(o=>o.id===1).cles=[
  {t:0,p:[-24,0,2],r:[0,0,0],s:[1,1,1]},
  {t:1,p:[-24,0,2],r:[0,0,0],s:[2,2,2]}
];
scene.objets.find(o=>o.id===2).visible=false;
function ecrireFixture(s,f){
  const bases=[...new Set(s.objets.map(o=>o.base))];
  fs.writeFileSync(f,JSON.stringify({...s,galbeScene:11,prochainObjet:54,bases,objets:s.objets.map(o=>({...o,base:bases.indexOf(o.base)}))}));
}
ecrireFixture(scene,source);
function session(lines,args=[]){
  const r=spawnSync(process.execPath,[outil,'--session',source,'--dossier',dossier,...args],{
    cwd:tmp,input:lines.map(x=>typeof x==='string'?x:JSON.stringify(x)).join('\n')+'\n',encoding:'utf8'
  });
  assert.equal(r.status,0,r.stderr||r.stdout);
  return r.stdout.trim().split(/\r?\n/).map(x=>JSON.parse(x));
}
const vis=(objet=1,extra={})=>({action:'mesurerVisibilite',objet,largeur:32,temps:0,...extra});
const contact=(entre=[1,2],extra={})=>({action:'mesurerContact',entre,...extra});
try{
  let rep=session([
    {id:'vis-limite',requete:vis(1,{largeur:1600,temps:10,minVisible:0,minPixels:0})},
    {id:'vis-basique',requete:vis(1,{largeur:32})},
    {id:'contact-limite',requete:contact([1,2],{temps:[0,1],margeMm:1000,minEcartMm:0,inclusion:true,sansPenetration:false})},
    {id:'contact-etat',requete:{action:'etat'}},
    {id:'lecture-epinglee',revision:0,requete:{action:'etat'}},
    {id:'lecture-perimee',revision:1,requete:{action:'etat'}}
  ]);
  assert(rep.slice(0,5).every(x=>x.ok),JSON.stringify(rep));
  assert.equal(rep[0].rapport.poses.length,1);assert.equal(rep[1].rapport.largeur,32);
  assert.deepEqual(rep[2].rapport.poses.map(x=>x.temps),[0,1]);
  assert.deepEqual(rep[2].rapport.entre,[1,2]);assert.equal(rep[3].revision,0);assert.equal(rep[4].revision,0);
  assert.equal(rep[5].ok,false);assert.equal(rep[5].revision,0);

  const tooMany=Array.from({length:5},(_,i)=>i*2.5);
  const invalid=[
    vis(1,{inconnu:true}),vis('1'),vis(999),vis(1,{largeur:31}),vis(1,{largeur:1601}),
    vis(1,{temps:[0,0]}),vis(1,{temps:10.01}),vis(1,{temps:tooMany,largeur:1600}),
    vis(1,{minVisible:-.01}),vis(1,{minVisible:1.01}),vis(1,{minPixels:1.5}),vis(1,{minIoU:.5}),
    vis(1,{minPixels:1000000000}),
    contact([1,2],{inconnu:true}),contact('1,2'),contact([1,1]),contact([1,999]),contact([1,2],{temps:[0,0]}),
    contact([1,2],{temps:10.01}),contact([1,2],{margeMm:-.01}),contact([1,2],{margeMm:1000.01}),
    contact([1,2],{inclusion:1}),contact([1,2],{sansPenetration:true,inclusion:false}),
    contact([1,2],{minEcartMm:-1}),contact([1,2],{minEcartMm:100000000})
  ];
  rep=session(invalid.map((requete,id)=>({id,requete})).concat([{id:'apres-invalides',requete:{action:'etat'}}]));
  assert(rep.slice(0,-1).every(x=>!x.ok),JSON.stringify(rep));assert.equal(rep.at(-1).revision,0);

  const giant=JSON.parse(JSON.stringify(scene));
  const mesh=giant.objets.find(o=>o.id===1).base,face=mesh.faces.slice(0,3);
  while(mesh.faces.length/3<=132000)mesh.faces.push(...face);
  const huge=path.join(tmp,'grande.galbescene');ecrireFixture(giant,huge);
  const budget=spawnSync(process.execPath,[outil,'--session',huge],{cwd:tmp,
    input:JSON.stringify({id:'budget-contact',requete:contact([1,2],{temps:Array.from({length:61},(_,i)=>i/6)})})+'\n',encoding:'utf8'});
  assert.equal(budget.status,0,budget.stderr||budget.stdout);assert.match(JSON.parse(budget.stdout).erreur,/Budget de contact/);

  let [saved]=session([{id:'save',revision:0,requete:{action:'exporter',nom:'piece.galbescene'}}]);
  assert.equal(saved.ok,true);const avant=fs.readFileSync(path.join(dossier,'piece.galbescene'));
  const move={action:'deplacer',objet:1,mode:'aretes',indices:[0],attendu:1,delta:[0,0,.2]};
  rep=session([
    {id:'refus-visibilite',revision:0,requete:move,controles:[vis(1,{minPixels:1000000000})]},
    {id:'refus-contact',revision:0,requete:move,controles:[contact([1,2],{minEcartMm:100000000})]},
    {id:'etat-apres-refus',requete:{action:'etat'}},
    {id:'undo-sans-historique',revision:0,requete:{action:'annuler'}}
  ]);
  assert(rep.slice(0,2).every(x=>!x.ok&&x.revision===0),JSON.stringify(rep));assert.equal(rep[2].ok,true);
  assert.equal(rep[2].rapport.annuler,false);assert.equal(rep[3].ok,false);
  assert.deepEqual(fs.readFileSync(path.join(dossier,'piece.galbescene')),avant);

  rep=session([
    {id:'mesure-contact-lecture',revision:0,requete:contact([1,2],{temps:[0,1]})},
    {id:'modification',revision:0,requete:move},
    {id:'undo',revision:1,requete:{action:'annuler'}},
    {id:'etat-final',requete:{action:'etat'}}
  ]);
  assert(rep.every(x=>x.ok),JSON.stringify(rep));assert.equal(rep[0].revision,0);
  assert.equal(rep[1].revision,1);assert.equal(rep[2].revision,2);assert.equal(rep[3].rapport.annuler,false);
  console.log('Session : mesures visibilité/contact, validation, limites, budget, lecture épinglée et refus atomique OK.');
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
