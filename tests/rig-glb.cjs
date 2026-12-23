// Transformer un vrai GLB de personnage. Seul l’agent livré le décode.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const dist=path.resolve(__dirname,'../dist'),initial=fs.readFileSync(path.join(dist,'Main.glb'));
const fin=20+initial.readUInt32LE(12),dir=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-liaison-'));
try{
  function lire(changer,erreur){
    const d=JSON.parse(initial.subarray(20,fin)),b=Buffer.from(initial.subarray(fin));
    const s=d.skins[0],p=d.nodes.find(n=>n.skin===0);
    const offset=i=>8+(d.bufferViews[d.accessors[i].bufferView].byteOffset||0)+(d.accessors[i].byteOffset||0);
    changer(d,s,p,b,offset(s.inverseBindMatrices),offset(d.meshes[p.mesh].primitives[0].attributes.JOINTS_0));
    const json=Buffer.from(JSON.stringify(d)),longueur=(json.length+3)&~3;
    const glb=Buffer.concat([initial.subarray(0,20),json,Buffer.alloc(longueur-json.length,32),b]);
    glb.writeUInt32LE(glb.length,8);glb.writeUInt32LE(longueur,12);
    fs.writeFileSync(path.join(dir,'modele.glb'),glb);
    const r=spawnSync(process.execPath,[path.join(dist,'galbe-agent.cjs'),'modele.glb','--sortie','test.galbescene'],
      {cwd:dir,encoding:'utf8'});
    assert.ifError(r.error);
    const cible=path.join(dir,'test.galbescene');
    assert.equal(r.status,erreur?1:0,r.stdout||r.stderr);
    if(erreur){
      assert.match(JSON.parse(r.stdout).erreur,erreur);
      assert(!fs.existsSync(cible));return;
    }
    const scene=JSON.parse(fs.readFileSync(cible));
    fs.unlinkSync(cible);
    return scene;
  }
  const main=lire(()=>{});
  assert.equal(main.galbeScene,9);
  const a=main.objets[0];
  assert.equal(a.squelette.os.length,21);assert.deepEqual(a.squelette.ik,[]);
  assert.equal(a.mouvement,undefined);
  // Les indices de JOINTS_0 suivent la table du skin, même si les parents y viennent après les enfants.
  const permute=lire((d,s,p,b,mat,j)=>{
    p.name='Porteur renommé';
    [s.joints[1],s.joints[0]]=[s.joints[0],s.joints[1]];
    const ligne=Buffer.from(b.subarray(mat,mat+64));
    b.copy(b,mat,mat+64,mat+128);ligne.copy(b,mat+64);
    const attr=d.meshes[p.mesh].primitives[0].attributes,w=d.accessors[attr.WEIGHTS_0],poids=8+d.bufferViews[w.bufferView].byteOffset;
    for(let i=0;i<4*w.count;i++)if(b[j+i]<2&&b.readFloatLE(poids+4*i)>0)b[j+i]=1-b[j+i];
  });
  assert.deepEqual(permute,main);
  for(const [changer,erreur] of [
    [(d,s)=>s.joints.push(s.joints[0]),/racine/],
    [(d,s)=>s.skeleton=s.joints[2],/os|armature/],
    [(d,s)=>s.joints.pop(),/matrice/],
    [(d,s,p,b,m)=>b.writeFloatLE(.9,m),/matrice/],
    [(d,s,p,b,m)=>b.writeFloatLE(.5,m+48),/matrice/],
    [(d,s)=>d.nodes[s.joints[3]].translation[1]+=.001,/matrice/],
    [(d,s)=>d.nodes[s.joints[3]].scale=[1,2,1],/os/],
    [(d,s)=>d.nodes[s.joints[0]].mesh=0,/os/],
    [(d,s,p)=>p.translation=[1,0,0],/porteur/],
    [(d,s,p)=>p.skin=-1,/armature/],
    [(d,s,p)=>{d.scenes[0].nodes.push(d.nodes.length);d.nodes.push(p)},/réutilisée/],
    [d=>d.skins.push(d.skins[0]),/sans porteur/]
  ])lire(changer,erreur);
  console.log('Peau GLB, affectation par hiérarchie, permutation des os et 12 refus sans écriture OK.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
