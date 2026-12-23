'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const agent=path.resolve(process.env.GALBE_AGENT||path.join(__dirname,'../dist/galbe-agent.cjs'));
const exemple=require('../examples/CoquePile.json');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-coque-matieres-'));
const lire=nom=>fs.readFileSync(path.join(dir,nom));
const lot=(...etapes)=>({action:'construire',etapes});
const sauver=nom=>({action:'exporter',nom});
const matiere={nom:'Laque',rgb:[208,64,28],metal:.2,rough:.4};
const moitie=debut=>Array.from({length:32},(_,i)=>debut+i);
const peindre=(debut,m)=>({action:'matiere',objet:1,faces:moitie(debut),matiere:m});
function session(scene,lignes){
  const input=lignes.map(([revision,requete],id)=>JSON.stringify({id,revision,requete})).join('\n');
  const r=spawnSync(process.execPath,[agent,'--session',...(scene?[scene]:[]),'--dossier','.'],
    {cwd:dir,input,encoding:'utf8',timeout:90000});
  assert.ifError(r.error);
  assert.equal(r.status,0,r.stderr||r.stdout);
  const reponses=r.stdout.trim().split('\n').map(JSON.parse);
  assert.equal(reponses.length,lignes.length);
  for(const [id,reponse] of reponses.entries())assert(reponse.ok,JSON.stringify([lignes[id][1],reponse.erreur]));
}
function lame(nom){
  const b=lire(nom),fin=20+b.readUInt32LE(12),doc=JSON.parse(b.toString('utf8',20,fin));
  function valeurs(id){
    const a=doc.accessors[id],v=doc.bufferViews[a.bufferView];
    const taille={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type];
    const [octets,methode]={5121:[1,'readUInt8'],5123:[2,'readUInt16LE'],5125:[4,'readUInt32LE'],5126:[4,'readFloatLE']}[a.componentType];
    const debut=fin+8+(v.byteOffset||0)+(a.byteOffset||0);
    return Array.from({length:a.count},(_,i)=>Array.from({length:taille},(_,k)=>
      b[methode](debut+i*(v.byteStride||taille*octets)+k*octets)));
  }
  const porteur=doc.nodes.find(o=>o.skin!==undefined),skin=doc.skins[porteur.skin];
  assert.deepEqual(skin.joints.map(i=>doc.nodes[i].name),['Embase','Flexion']);
  const animation=doc.animations.find(a=>a.channels.some(c=>c.target.node===skin.joints[1]&&c.target.path==='rotation'));
  const canal=animation.channels.find(c=>c.target.node===skin.joints[1]&&c.target.path==='rotation');
  const sampler=animation.samplers[canal.sampler];
  const temps=valeurs(sampler.input).flat();
  assert.equal(temps.length,61);
  temps.forEach((t,i)=>assert(Math.abs(t-i/30)<1e-6));
  const rotations=valeurs(sampler.output);
  assert.deepEqual(rotations[0],rotations[60]);
  assert.notDeepEqual(rotations[0],rotations[30]);
  const mesh=doc.meshes[porteur.mesh];
  assert.equal(mesh.name,'Lame flexible');
  const triangles=[],poidsParPosition=new Map(),lots=new Set();
  for(const p of mesh.primitives){
    const nom=doc.materials[p.material].name;
    assert(!lots.has(nom));
    lots.add(nom);
    const a=p.attributes,pos=valeurs(a.POSITION),uv=valeurs(a.TEXCOORD_0);
    const joints=valeurs(a.JOINTS_0),poids=valeurs(a.WEIGHTS_0),indices=valeurs(p.indices).flat();
    for(let i=0;i<indices.length;i+=3){
      const ids=indices.slice(i,i+3);
      const coins=ids.map(s=>{
        assert(uv[s].every(Number.isFinite));
        const masse=[0,0];
        for(let k=0;k<4;k++){
          assert([0,1].includes(joints[s][k])&&poids[s][k]>=0);
          masse[joints[s][k]]+=poids[s][k];
        }
        assert(Math.abs(masse[0]+masse[1]-1)<1e-6);
        const cle=pos[s].join(',');
        if(poidsParPosition.has(cle))assert.deepEqual(masse,poidsParPosition.get(cle));
        poidsParPosition.set(cle,masse);
        return [...pos[s],...uv[s],...masse].join(',');
      });
      const z=ids.reduce((s,j)=>s+pos[j][2],0)/3;
      assert(Math.abs(z)>1e-7);
      triangles.push({nom,positif:z>0,cle:coins.join('|')});
    }
  }
  assert.equal(poidsParPosition.size,1122);
  assert([...poidsParPosition.values()].some(([a,b])=>a>.1&&b>.1));
  assert.equal(triangles.length,2240);
  return triangles;
}
try{
  session(null,[[0,exemple],[1,sauver('nue.glb')],[1,lot(peindre(0,matiere))],
    [2,sauver('active.glb')],[2,sauver('active.galbescene')],
    [2,lot(peindre(32,'Laque'),peindre(0,null))],[3,sauver('inverse.glb')]]);
  session('active.galbescene',[[0,sauver('relue.glb')],[0,lot({action:'appliquerPile',objet:1})],
    [1,sauver('appliquee.glb')],[1,sauver('appliquee.galbescene')]]);
  session('appliquee.galbescene',[[0,sauver('finale.glb')]]);
  const active=JSON.parse(lire('active.galbescene')).objets[0];
  assert.equal(active.pile.length,2);
  assert.deepEqual(active.affectation,[...Array(32).fill(1),...Array(32).fill(0)]);
  const appliquee=JSON.parse(lire('appliquee.galbescene')).objets[0];
  assert.deepEqual(appliquee.pile,[]);
  assert.equal(appliquee.affectation.length,2240);
  const reference=lame('nue.glb').map(t=>t.cle).sort();
  for(const nom of ['active','inverse','relue','appliquee','finale']){
    const triangles=lame(nom+'.glb');
    assert.deepEqual(triangles.map(t=>t.cle).sort(),reference,nom);
    assert.equal(triangles.filter(t=>t.nom==='Laque').length,1120);
    for(const t of triangles)assert.equal(t.nom,t.positif===(nom!=='inverse')?'Laque':'Lame flexible',nom);
  }
  session('finale.glb',[[0,sauver('importee.galbescene')]]);
  const relue=JSON.parse(lire('importee.galbescene')).objets.find(o=>o.squelette);
  assert.equal(relue.squelette.os.length,2);
  assert(relue.squelette.os[1].cles.some(c=>c.t===1));
  assert.equal(relue.affectation.filter(i=>i===1).length,1120);
  console.log('CoquePile : deux primitives de 1 120 triangles, flancs, UV, poids, animation, réaffectation et relecture vérifiés.');
}finally{
  fs.rmSync(dir,{recursive:true,force:true});
}
