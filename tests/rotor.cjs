// Les pistes de la turbine animée doivent encore cibler le nœud du moyeu après partage.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-rotor-'));
const exemple=nom=>path.resolve(__dirname,'../examples',nom+'.json');
const moteur=path.resolve(process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs'));
const lancer=(...args)=>JSON.parse(execFileSync(process.execPath,[moteur,...args],{cwd:tmp,encoding:'utf8'}));
try{
  lancer('--requete',exemple('Helice'),'--sortie','base.galbescene');
  lancer('base.galbescene','--requete',exemple('Rotor'),'--sortie','Rotor.galbescene');
  lancer('Rotor.galbescene','--sortie','Rotor.glb');
  const buf=fs.readFileSync(path.join(tmp,'Rotor.glb')),fin=20+buf.readUInt32LE(12);
  const doc=JSON.parse(buf.toString('utf8',20,fin)),anim=doc.animations[0];
  assert.equal(doc.meshes.length,5);
  assert.deepEqual(doc.scenes[0].nodes,[0,2]);
  assert.equal(doc.nodes[2].name,'Bague');assert.equal(doc.nodes[0].name,'Moyeu');
  assert.deepEqual(doc.nodes[0].children,[1,...Array.from({length:12},(_,i)=>i+3)]);
  const pale=doc.nodes[4].mesh;
  assert(doc.nodes.slice(4).every(n=>n.mesh===pale));assert.notEqual(doc.nodes[3].mesh,pale);
  assert.equal(anim.channels.length,1);assert.deepEqual(anim.channels[0].target,{node:0,path:'rotation'});
  const {input,output}=anim.samplers[anim.channels[0].sampler];
  function composante(index,i){
    const a=doc.accessors[index],v=doc.bufferViews[a.bufferView];
    assert.equal(a.componentType,5126);
    return buf.readFloatLE(fin+8+(v.byteOffset||0)+(a.byteOffset||0)+4*i);
  }
  assert.equal(doc.accessors[input].count,91);assert.equal(doc.accessors[output].count,91);
  for(let i=0;i<=90;i++){
    const u=i/90,a=Math.PI*u*u*(3-2*u);
    assert(Math.abs(composante(input,i)-3*u)<1e-6);
    for(const [j,x] of [0,Math.sin(a),0,Math.cos(a)].entries())assert(Math.abs(composante(output,i*4+j)-x)<1e-6);
  }
  console.log('Rotor OK, 11 pales partagées, une pale cuivrée, bague fixe et 91 poses de rotation.');
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
