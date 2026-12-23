'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const agent=path.resolve(process.env.GALBE_AGENT||path.join(__dirname,'../dist/galbe-agent.cjs'));
const {lireScene,evaluerScene,traiterOrdre,exporterSceneAnimee}=require(agent);
const exemple=path.join(__dirname,'../examples/Lame.json');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-relire-lame-'));
const lire=nom=>fs.readFileSync(path.join(dir,nom));
function convertir(source,sortie,...options){
  const r=spawnSync(process.execPath,[agent,source,...options,'--sortie',sortie],{cwd:dir,encoding:'utf8',timeout:60000});
  assert.ifError(r.error);
  assert.equal(r.status,0,r.stderr||r.stdout);
}
function verifierGLB(nom){
  const b=lire(nom),doc=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
  const node=doc.nodes.findIndex(n=>n.skin!==undefined),porteur=doc.nodes[node];
  const skin=doc.skins[porteur.skin],primitives=doc.meshes[porteur.mesh].primitives;
  assert.deepEqual(skin.joints.map(i=>doc.nodes[i].name),['Embase','Flexion']);
  const canaux=doc.animations.flatMap(a=>a.channels.map(c=>c.target));
  assert(canaux.some(c=>c.path==='weights'&&c.node===node));
  assert(canaux.some(c=>c.path==='rotation'&&c.node===skin.joints[1]));
  assert.deepEqual(primitives.map(p=>doc.materials[p.material].name).sort(),['Lame flexible','Laque']);
  for(const p of primitives){
    assert.equal(doc.accessors[p.indices].count,3*1120);
    assert(p.targets.length>0);
  }
  return primitives.map(p=>doc.materials[p.material]);
}
function coinsParMatiere(o,triangles=[1120,1120]){
  const lots=[[],[]];
  for(let i=0;i<o.faces.length;i++){
    const s=3*o.faces[i];
    lots[o.affectation[Math.floor(i/3)]].push(o.pos.subarray(s,s+3));
  }
  for(const [i,lot] of lots.entries())assert.equal(lot.length,3*triangles[i]);
  return lots;
}
try{
  convertir('--vide','source.galbescene','--requete',exemple);
  convertir('source.galbescene','premier.glb');
  convertir('premier.glb','retour.galbescene');
  convertir('retour.galbescene','second.glb');
  convertir('second.glb','final.galbescene');
  assert.deepEqual(verifierGLB('second.glb'),verifierGLB('premier.glb'));
  const scenes=['source','retour','final'].map(n=>lireScene(lire(n+'.galbescene').toString()));
  const {scene}=traiterOrdre(scenes[0],{action:'construire',etapes:[{action:'appliquerPile',objet:1}]});
  const appui=scene.objets[0].base.attributs.champs.find(c=>c.nom==='Appui');
  assert.equal(appui.valeurs.length,1122);
  assert.equal(appui.valeurs.reduce((s,n)=>s+n,0),34);
  assert.deepEqual(Buffer.from(exporterSceneAnimee(scene)),lire('premier.glb'));
  const caches=scenes.map(()=>new Map());
  let maximum=0;
  for(const t of [0,.375,.75,1,1.25,1.75,2]){
    const [reference,...retours]=scenes.map((s,i)=>coinsParMatiere(evaluerScene(s,t,0,caches[i]).find(o=>o.nom==='Lame flexible')));
    for(const lots of retours)for(const [m,lot] of lots.entries())for(const [i,p] of lot.entries()){
      const q=reference[m][i],d=Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2]);
      assert(d<.001,'Écart de '+d+' mm à '+t+' s, matière '+m+', coin '+i);
      maximum=Math.max(maximum,d);
    }
  }
  console.log('Lame : 2 240 triangles, deux matières, peau et épaisseur animée, sept temps. Écart maximal '+maximum+' mm.');
  for(const [nom,objets,tailles,pas] of [
    ['Volute',['Ruban'],[832,832],128],
    ['PasVariable',['Pale nord','Pale ouest','Pale sud','Pale est'],[1024,160],64]
  ]){
    convertir('--vide',nom+'.galbescene','--requete',path.join(__dirname,'../examples/'+nom+'.json'));
    convertir(nom+'.galbescene',nom+'.glb');
    convertir(nom+'.glb',nom+'-retour.galbescene');
    const pieces=[nom,nom+'-retour'].map(n=>lireScene(lire(n+'.galbescene').toString()));
    const memoires=pieces.map(()=>new Map());
    maximum=0;
    for(let i=0;i<=pas;i++){
      const poses=pieces.map((s,k)=>evaluerScene(s,2*i/pas,0,memoires[k]));
      for(const objet of objets){
        const [a,b]=poses.map(v=>coinsParMatiere(v.find(o=>o.nom===objet),tailles));
        for(const [m,lot] of a.entries())for(const [j,p] of lot.entries()){
          const q=b[m][j];
          maximum=Math.max(maximum,Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2]));
        }
      }
    }
    assert(maximum<.02,nom+' après relecture, écart de '+maximum+' mm');
    console.log(nom, objets.length,'pièce(s), deux matières,',pas+1,'temps. Écart maximal',maximum,'mm.');
  }
}finally{
  fs.rmSync(dir,{recursive:true,force:true});
}
