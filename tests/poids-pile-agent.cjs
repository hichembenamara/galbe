'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const agent=path.resolve(process.env.GALBE_AGENT||path.join(__dirname,'../dist/galbe-agent.cjs'));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-poids-pile-'));
const lire=nom=>fs.readFileSync(path.join(dir,nom));
const lot=(...etapes)=>({action:'construire',etapes});
const sauver=(nom,temps)=>({action:'exporter',nom,temps});
const plan={action:'ajouter',forme:'plan',nom:'Plaque'};
const uv={action:'projeterUV',objet:1,mode:'xy'};
const pile=[{type:'catmullClark',valeur:1,actif:true,axe:'z',attendu:1},
  {type:'solidifier',valeur:2,actif:true,axe:'z',decalage:0}];
const regler=pile=>({action:'regler',objet:1,pile});
const lier={action:'lier',objet:1,os:[
  {nom:'Fixe',tete:[-8,-3,0],queue:[-4,-3,0],rayon:4,parent:-1},
  {nom:'Pivot',tete:[-4,-3,0],queue:[6,-3,0],rayon:4,parent:0,
    cles:[{t:0,r:[0,0,0]},{t:1,r:[0,0,90]}]}
]};
const coins=[0,.25,1,.625];
const peser=coins.map((w,i)=>({action:'peser',objet:1,indices:[i],attendu:1,
  influences:[{os:0,poids:1-w},{os:1,poids:w}].filter(p=>p.poids>0)}));
function session(lignes,scene) {
  const input=lignes.map(([revision,requete],id)=>JSON.stringify({id,revision,requete})).join('\n')+'\n';
  const sortie=execFileSync(process.execPath,[agent,'--session',...(scene?[scene]:[]),'--dossier','.'],
    {cwd:dir,input,encoding:'utf8',timeout:30000});
  const reponses=sortie.trim().split('\n').map(JSON.parse);
  assert.equal(reponses.length,lignes.length);
  for(const [id,[revision,,attendu]] of lignes.entries()){
    const r=reponses[id];
    assert.equal(r.id,id);
    assert.equal(r.ok,attendu!==false,r.erreur||JSON.stringify(lignes[id][1]));
    assert.equal(r.revision,attendu===false?revision:attendu);
  }
}
function proche(a,b,epsilon=1e-6) {
  assert(Math.abs(a-b)<=epsilon,a+' attendu '+b);
}
function poidsAttendu(x,y) {
  // Aux milieux et au centre, seuls les coins incidents participent à parts égales.
  const source=[[-1,-1],[1,-1],[1,1],[-1,1]];
  const valeurs=coins.filter((_,i)=>(Math.abs(x)<1e-6||Math.sign(x)===source[i][0])
    &&(Math.abs(y)<1e-6||Math.sign(y)===source[i][1]));
  return valeurs.reduce((a,b)=>a+b)/valeurs.length;
}
function verifierPoids(indices,poids,w) {
  const masse=[0,0];
  for(let k=0;k<4;k++){
    assert([0,1].includes(indices[k]) && poids[k]>=0);
    masse[indices[k]]+=poids[k];
  }
  proche(masse[0],1-w);
  proche(masse[1],w);
}
function verifierGLB(b) {
  assert.equal(b.toString('ascii',0,4),'glTF');
  const fin=20+b.readUInt32LE(12),doc=JSON.parse(b.toString('utf8',20,fin));
  const porteur=doc.nodes.find(n=>n.skin!==undefined),skin=doc.skins[porteur.skin];
  assert.equal(skin.joints.length,2);
  assert(doc.animations.some(a=>a.channels.some(c=>c.target.node===skin.joints[1]&&c.target.path==='rotation')));
  const prim=doc.meshes[porteur.mesh].primitives[0],attr=prim.attributes;
  assert.equal(doc.accessors[prim.indices].count,96);
  function elements(id,taille) {
    const a=doc.accessors[id],v=doc.bufferViews[a.bufferView];
    const [octets,methode]={5121:[1,'readUInt8'],5123:[2,'readUInt16LE'],5126:[4,'readFloatLE']}[a.componentType];
    const debut=fin+8+(v.byteOffset||0)+(a.byteOffset||0);
    return Array.from({length:a.count},(_,i)=>Array.from({length:taille},(_,k)=>
      b[methode](debut+i*(v.byteStride||taille*octets)+k*octets)));
  }
  const pos=elements(attr.POSITION,3),joints=elements(attr.JOINTS_0,4),poids=elements(attr.WEIGHTS_0,4);
  assert.equal(doc.accessors[attr.TEXCOORD_0].count,pos.length);
  assert.equal(joints.length,pos.length);
  assert.equal(poids.length,pos.length);
  pos.forEach(([x,z,y],i)=>verifierPoids(joints[i],poids[i],poidsAttendu(1000*x,-1000*y)));
}
function sommetsOBJ(nom) {
  return lire(nom).toString().split('\n').filter(l=>l.startsWith('v ')).map(l=>l.split(' ').slice(1).map(Number));
}
try {
  session([[0,lot(plan,uv,lier,...peser,regler(pile)),1],[1,sauver('liee.galbescene'),1]]);
  session([[0,lot(plan,uv,regler(pile),lier,...peser),1],[1,sauver('inverse.glb'),1]]);
  const anciens=['reseau','subdiviser'].map(type=>({type,axe:'x',valeur:2,actif:true}));
  session([
    ...anciens.map(m=>[0,lot(regler([...pile,m])),false]),
    [0,sauver('repos.obj',0),0],[0,sauver('pose.obj',1),0],[0,sauver('avant.glb'),0],
    [0,lot({action:'appliquerPile',objet:1}),1],[1,sauver('appliquee.galbescene'),1],
    [1,sauver('apres.obj',1),1],[1,sauver('apres.glb'),1]
  ],'liee.galbescene');
  const s=JSON.parse(lire('liee.galbescene'));
  assert.equal(s.galbeScene,18);
  assert.equal(s.objets[0].squelette.poids.length,16);
  const a=JSON.parse(lire('appliquee.galbescene')),o=a.objets[0],base=a.bases[o.base],rig=o.squelette;
  assert.deepEqual(o.pile,[]);
  assert.equal(rig.poids.length,4*18);
  const repos=sommetsOBJ('repos.obj'),pose=sommetsOBJ('pose.obj');
  assert.equal(repos.length,18);
  assert.equal(pose.length,18);
  const cellules=new Set();
  for(const [i,[x,y,z]] of repos.entries()){
    proche(Math.abs(z),1);
    cellules.add([Math.sign(x),Math.sign(y),Math.sign(z)].join(','));
    const w=poidsAttendu(x,y);
    verifierPoids(rig.indices.slice(4*i,4*i+4),rig.poids.slice(4*i,4*i+4),w);
    base.pos.slice(3*i,3*i+3).forEach((v,k)=>proche(v,repos[i][k]));
    // Le second os tourne de 90° autour de (-4,-3), le premier reste au repos.
    const attendu=[(1-w)*x+w*(-4-(y+3)),(1-w)*y+w*(-3+(x+4)),z];
    pose[i].forEach((v,k)=>proche(v,attendu[k]));
  }
  assert.equal(cellules.size,18);
  assert.deepEqual(lire('pose.obj'),lire('apres.obj'));
  verifierGLB(lire('avant.glb'));
  assert.deepEqual(lire('avant.glb'),lire('inverse.glb'));
  assert.deepEqual(lire('avant.glb'),lire('apres.glb'));
  console.log('Poids des deux os sur 18 sommets, pose à 1 s, deux ordres de liaison, refus et GLB avant/après application vérifiés.');
}finally{
  fs.rmSync(dir,{recursive:true,force:true});
}
