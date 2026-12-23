const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const ctx={TextDecoder};
for(const script of ['conteneur-glb','plateau','camera','plateau-glb'])
  vm.runInNewContext(fs.readFileSync(__dirname+'/../studio/'+script+'.js','utf8'),ctx);
function proche(a,b){
  assert(Number.isFinite(a)&&Math.abs(a-b)<1e-8,`${a} au lieu de ${b}`);
}
function proches(a,b){
  assert.equal(a.length,b.length);
  a.forEach((v,i)=>proche(v,b[i]));
}
function axe(source){
  const v=source.cible.map((x,i)=>x-source.position[i]);
  return v.map(x=>x/Math.hypot(...v));
}
const ext='KHR_lights_punctual';
const indices=doc=>doc.scenes[0].nodes.filter(i=>doc.nodes[i].camera!==undefined||doc.nodes[i].extensions?.[ext]);
for(const nom of ['Optique','Balancier','Etincelles','Orion']){
  const {doc}=ctx.lireConteneurGLB(fs.readFileSync(__dirname+'/../dist/'+nom+'.glb'));
  const plateau=ctx.lirePlateauGLB(doc,indices(doc));
  if(nom==='Orion'){assert.equal(plateau,undefined);continue}
  const recette=require('../examples/'+nom+'.json').etapes.find(e=>e.action==='plateau').plateau;
  assert.equal(plateau.environnement,undefined);
  const c=plateau.camera,r=recette.camera;
  assert.equal(c.nom,r.nom);
  proches(c.position,r.position);proches(axe(c),axe(r));
  proches([c.capteur,c.focale,c.roulis],[r.capteur,r.focale,r.roulis]);
  for(const p of [[0,0,0],[10,25,30],[-60,20,50]]){
    const projeter=c=>ctx.cameraPerspective(640,480,c).projeter(p);
    proches(projeter(c),projeter(r));
  }
  assert.equal(plateau.lumieres.length,recette.lumieres.length);
  plateau.lumieres.forEach((l,i)=>{
    const a=recette.lumieres[i];
    assert.equal(l.nom,a.nom);assert.equal(l.type,a.type);proches(l.position,a.position);
    proches(l.rgb,a.rgb);assert.equal(l.intensite,a.intensite);
    if(l.type!=='point')proches(axe(l),axe(a));
    if(l.type==='spot')proches([l.interieur,l.exterieur],[a.interieur,a.exterieur]);
  });
}
function camera(){
  return {nodes:[{camera:0}],cameras:[{type:'perspective',perspective:{yfov:Math.PI/3,znear:1e-6}}]};
}
function spot(){
  return {nodes:[{extensions:{[ext]:{light:0}}}],extensionsUsed:[ext],extensions:{[ext]:{lights:[{type:'spot'}]}}};
}
const lire=d=>ctx.lirePlateauGLB(d,[0]);
const d=camera(),n=d.nodes[0];
n.rotation=[Math.SQRT1_2,0,0,Math.SQRT1_2];n.translation=[.2,.3,-.4];
const pole=lire(d).camera;
proches(pole.position,[200,400,300]);proches(pole.cible,[200,400,400]);proche(pole.roulis,0);
n.rotation=[0,0,Math.SQRT1_2,Math.SQRT1_2];n.translation=[0,0,-999.995];
const tourne=lire(d).camera;
proches(tourne.cible,[0,1e6,0]);proche(tourne.roulis,90);
const implicite=lire(spot()).lumieres[0];
proches(implicite.rgb,[255,255,255]);proches(implicite.cible,[0,100,0]);
proches([implicite.intensite,implicite.interieur,implicite.exterieur],[1,0,45]);
for(const ratio of [1/200,.006,100,2000]){
  const d=camera();
  d.cameras[0].perspective.yfov=2*Math.atan(1/(2*(4/3)*ratio));
  const c=lire(d).camera;
  proche(c.focale/c.capteur,ratio);
}
for(const mutation of [
  d=>d.cameras[0].type='orthographic',d=>d.cameras[0].perspective.zfar=100,d=>d.cameras[0].perspective.znear=.1,
  d=>d.cameras[0].perspective.aspectRatio=1.5,d=>d.cameras[0].perspective.yfov=Math.PI,
  d=>d.cameras[0].perspective.extensions={inconnue:{}},d=>d.nodes[0].camera=-1,d=>d.nodes[0].translation=[NaN,0,0],
  d=>d.nodes[0].rotation=[1,0,0,1],d=>d.nodes[0].scale=[2,2,2],d=>d.nodes[0].children=[1],
  d=>d.nodes[0].matrix=[-1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],
  d=>d.nodes[0].matrix=[1,0,0,0,.1,1,0,0,0,0,1,0,0,0,0,1],
  d=>d.nodes[0].matrix=[1,0,0,1,0,1,0,0,0,0,1,0,0,0,0,1],
  d=>Object.assign(d.nodes[0],{matrix:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],translation:[0,0,0]}),
  d=>d.nodes[0].extensions={[ext]:{light:0}}
]){
  const d=camera();mutation(d);assert.throws(()=>lire(d),/Plateau/i);
}
for(const mutation of [
  l=>l.range=10,l=>l.color=[1,1,2],l=>l.intensity=null,l=>l.type='area',
  l=>l.spot={innerConeAngle:.5,outerConeAngle:.2},l=>l.spot={innerConeAngle:'0'},l=>l.spot=null,
  l=>l.extensions={projecteur:{}}
]){
  const d=spot();mutation(d.extensions[ext].lights[0]);assert.throws(()=>lire(d),/Plateau/i);
}
const double=camera();double.nodes.push({camera:0});
assert.throws(()=>ctx.lirePlateauGLB(double,[0,1]),/plusieurs caméras/);
const neuf=spot();neuf.nodes=Array.from({length:9},(_,i)=>({...neuf.nodes[0],name:String(i)}));
assert.throws(()=>ctx.lirePlateauGLB(neuf,neuf.nodes.map((_,i)=>i)),/huit lumières/);
console.log('Plateau GLB vérifié sur Optique, Balancier, Etincelles et Orion : cadrage, roulis, axes, couleurs, unités et refus.');
