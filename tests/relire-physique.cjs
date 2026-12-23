const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');

const agent = process.env.GALBE_AGENT || path.join(__dirname, '../dist/galbe-agent.cjs');
const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'galbe-physique-'));
const fichier = nom => path.join(dossier, nom);
const lancer = (...args) => execFileSync(process.execPath, [agent, ...args], {encoding:'utf8'});
const distance = (a,b) => Math.hypot(...a.map((v,i) => v-b[i]));
const gltf = ([x,y,z]) => [x/1000,z/1000,-y/1000];

function lireGlb(nom) {
  const b = fs.readFileSync(nom), fin = 20+b.readUInt32LE(12);
  assert.equal(b.toString('ascii',0,4),'glTF');
  assert.equal(b.readUInt32LE(4),2);
  assert.equal(b.readUInt32LE(8),b.length);
  assert.equal(b.toString('ascii',16,20),'JSON');
  const doc = JSON.parse(b.subarray(20,fin));
  assert.equal(b.readUInt32LE(fin),b.length-fin-8);
  assert.equal(b.toString('ascii',fin+4,fin+8),'BIN\0');
  function acces(id) {
    const a=doc.accessors[id], v=doc.bufferViews[a.bufferView];
    const n={SCALAR:1,VEC3:3,VEC4:4}[a.type];
    const [taille,lire]={5123:[2,'readUInt16LE'],5125:[4,'readUInt32LE'],5126:[4,'readFloatLE']}[a.componentType];
    const debut=fin+8+(v.byteOffset||0)+(a.byteOffset||0);
    return Array.from({length:a.count},(_,i)=>Array.from({length:n},(_,j)=>
      b[lire](debut+i*(v.byteStride||taille*n)+j*taille)));
  }
  assert.equal(doc.animations.length,1);
  const [animation]=doc.animations;
  const pistes=animation.channels.map(({target,sampler})=>{
    const {input,output,interpolation='LINEAR'}=animation.samplers[sampler];
    assert.equal(interpolation,'LINEAR');
    const temps=acces(input).flat(), valeurs=acces(output).flat();
    const largeur=target.path==='weights' ? doc.nodes[target.node].weights.length :
      {translation:3,rotation:4,scale:3}[target.path];
    assert.equal(valeurs.length,temps.length*largeur);
    return {...target,valeur(t){
      const i=temps.indexOf(Math.fround(t));
      assert.ok(i>=0,'Clé GLB absente à '+t+' s');
      return valeurs.slice(i*largeur,(i+1)*largeur);
    }};
  });
  const meshes=doc.meshes.map(m=>{
    assert.equal(m.primitives.length,1);
    const [p]=m.primitives;
    return {pos:acces(p.attributes.POSITION),coins:acces(p.indices).flat(),
      formes:(p.targets||[]).map(c=>acces(c.POSITION))};
  });
  return {doc,pistes,meshes};
}

function lireObj(nom) {
  const positions=[], groupes=new Map();
  let groupe;
  for(const ligne of fs.readFileSync(nom,'utf8').trimEnd().split(/\r?\n/)){
    const [type,...champs]=ligne.split(' ');
    if(type==='v')positions.push(gltf(champs.map(Number)));
    if(type==='g'){
      const id=Number(champs[0].split('_').at(-1));
      assert.ok(!groupes.has(id));
      groupes.set(id,groupe=[]);
    }
    if(type==='f')for(const coin of champs)groupe.push(positions[Number(coin.split('/')[0])-1]);
  }
  return groupes;
}

function transformer(noeud,point) {
  const p=point.map((v,i)=>v*(noeud.scale?.[i]??1));
  const [x,y,z,w]=noeud.rotation||[0,0,0,1];
  const [a,b,c]=p;
  const u=[2*(y*c-z*b),2*(z*a-x*c),2*(x*b-y*a)];
  const v=[y*u[2]-z*u[1],z*u[0]-x*u[2],x*u[1]-y*u[0]];
  return p.map((a,i)=>a+w*u[i]+v[i]+(noeud.translation?.[i]??0));
}

function verifier(nom,action) {
  const exemple=path.join(__dirname,'../examples',nom+'.json');
  const etape=JSON.parse(fs.readFileSync(exemple)).etapes.find(e=>e.action===action);
  const scene=fichier(nom+'.galbescene'), glb=fichier(nom+'.glb');
  lancer('--vide','--requete',exemple,'--sortie',scene);
  lancer(scene,'--sortie',glb);
  const {objets,bases}=JSON.parse(fs.readFileSync(scene));
  const {doc,pistes,meshes}=lireGlb(glb);
  const visibles=objets.filter(o=>o.visible);
  const racines=doc.scenes[doc.scene??0].nodes;
  const parents=new Map();
  function visiter(i,parent){
    assert.ok(!parents.has(i),'Hiérarchie GLB invalide');
    parents.set(i,parent);
    for(const enfant of doc.nodes[i].children||[])visiter(enfant,i);
  }
  for(const i of racines)visiter(i,null);
  assert.equal([...parents.keys()].filter(i=>doc.nodes[i].mesh!==undefined).length,visibles.length);
  const parId=new Map(visibles.map(o=>{
    const i=doc.nodes.findIndex(n=>n.name===o.nom && n.mesh!==undefined);
    assert.ok(parents.has(i),'Maillage manquant pour '+o.nom);
    return [o.id,i];
  }));
  assert.equal(new Set(parId.values()).size,visibles.length);
  if(action==='tissu'){
    const [poids]=pistes.filter(p=>p.path==='weights');
    assert.equal(poids.node,parId.get(etape.objet));
    const tissu=objets.find(o=>o.id===etape.objet), base=bases[tissu.base];
    const {coins,formes}=meshes[doc.nodes[poids.node].mesh];
    assert.equal(formes.length,8);
    assert.equal(coins.length,base.faces.length);
    assert.equal(base.pos.length,13*11*3);
    for(const [k,forme] of formes.entries()){
      const {indices,delta}=tissu.formes[k];
      const deplacements=new Map(indices.map((i,j)=>[i,gltf(delta.slice(j*3,j*3+3))]));
      for(const i of etape.epingles)assert.ok(!deplacements.has(i),'Épingle mobile');
      assert.ok(forme.some(d=>Math.hypot(...d)>.001),'Déformation inférieure à 1 mm');
      for(const [coin,j] of coins.entries())
        assert.ok(distance(forme[j],deplacements.get(base.faces[coin])||[0,0,0])<3e-7,'Cible '+k+' coin '+coin);
    }
    for(let k=0;k<=8;k++){
      const attendus=Array.from({length:8},(_,j)=>Number(j+1===k));
      assert.ok(distance(poids.valeur(k*etape.duree/8),attendus)<1e-6,'Poids du tissu à la pose '+k);
    }
  }
  if(action==='particules'){
    const ids=visibles.filter(o=>o.cles.length).map(o=>parId.get(o.id));
    assert.equal(ids.length,24);
    assert.equal(new Set(ids.map(i=>doc.nodes[i].mesh)).size,1,'Maillage partagé des 24 particules');
    const vols=pistes.filter(p=>ids.includes(p.node)&&p.path==='translation');
    assert.equal(new Set(vols.map(p=>p.valeur(.6).join(','))).size,24,'Trajectoires distinctes');
    for(const i of ids)for(const canal of ['rotation','translation'])
      assert.ok(pistes.some(p=>p.node===i && p.path===canal),'Piste absente sur la particule '+i);
  }
  if(action==='rigides'){
    assert.ok(etape.liaisons.length>=2);
    for(const corps of etape.corps.filter(c=>!c.fixe))
      assert.ok(pistes.some(p=>p.node===parId.get(corps.objet)&&p.path==='rotation'),'Corps sans rotation');
  }

  let maxMm=0,pivotMm=0;
  for(const t of [0,.6,1.2]){
    const obj=fichier(nom+t+'.obj');
    lancer(scene,'--temps',String(t),'--sortie',obj);
    const groupes=lireObj(obj), noeuds=doc.nodes.map(n=>({...n}));
    assert.equal(groupes.size,parId.size);
    for(const piste of pistes)noeuds[piste.node][piste.path]=piste.valeur(t);
    function monde(i,p){
      while(i!==null){
        p=transformer(noeuds[i],p);
        i=parents.get(i);
      }
      return p;
    }
    for(const [id,i] of parId){
      const n=noeuds[i], {pos,coins,formes}=meshes[n.mesh], attendus=groupes.get(id);
      assert.equal(attendus.length,coins.length);
      const points=pos.map((p,j)=>monde(i,p.map((v,d)=>
        formes.reduce((s,f,k)=>s+n.weights[k]*f[j][d],v))));
      for(const [coin,j] of coins.entries())maxMm=Math.max(maxMm,1000*distance(points[j],attendus[coin]));
    }
    for(const l of etape.liaisons||[]){
      const a=monde(parId.get(l.a),gltf(l.ancreA));
      const b=monde(parId.get(l.b),gltf(l.ancreB));
      pivotMm=Math.max(pivotMm,1000*distance(a,b));
    }
  }
  assert.ok(maxMm<.0003,nom+' : écart GLB/OBJ '+maxMm+' mm');
  assert.ok(pivotMm<.1,nom+' : écart des ancres '+pivotMm+' mm');
  console.log(nom+' : écart GLB/OBJ maximal '+maxMm.toPrecision(3)+' mm'+
    (action==='rigides'?', écart des ancres '+pivotMm.toPrecision(3)+' mm':'')+'.');
}

try {
  verifier('Balancier','rigides');
  verifier('Voile','tissu');
  verifier('Etincelles','particules');
} finally {
  fs.rmSync(dossier,{recursive:true,force:true});
}
