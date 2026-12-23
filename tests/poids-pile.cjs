const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['rendu','animation','modificateurs','operations','uv','scene','elements','boucles','catmull'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});
const wasm=fs.readFileSync(process.env.GALBE_WASM||__dirname+'/../dist/galbe.wasm');
vm.runInThisContext(fs.readFileSync(__dirname+'/../portable/moteur.js','utf8').replace('/*WASM*/',wasm.toString('base64')));

const plan=projeterUV(primitiveScene('plan'),'xy');
const os=Array.from({length:5},(_,i)=>({tete:[i,0,0],queue:[i,1,0],rayon:1}));
const rig={os,exposant:2,indices:new Uint8Array(16),poids:new Float32Array(16)};
for(let i=0;i<4;i++){rig.indices[4*i]=i;rig.poids[4*i]=1}
const avant=structuredClone(rig),source=structuredClone(plan);
const cc={type:'catmullClark',valeur:1,actif:true,axe:'z'};
const coque={type:'solidifier',valeur:1,actif:true,axe:'z'};
const decalages=[0,1,2,3,4],matrices=decalages.flatMap(x=>[1,0,0,x,0,1,0,0,0,0,1,0]);

for(const valeur of [1,2,3]){
  const pile=[{...cc,valeur}],r=appliquerPile(plan,pile,false,rig),s=r.squelette;
  assert.equal(s.os,rig.os);assert.equal(s.exposant,rig.exposant);
  assert.equal(s.indices.length,4*r.pos.length/3);assert.equal(s.poids.length,s.indices.length);
  for(const k of ['indices','poids']){
    assert.notEqual(s[k].buffer,rig[k].buffer);
    assert.deepEqual(s[k].slice(0,16),rig[k]);
  }
  assert.deepEqual(r,appliquerPile(plan,pile,false,rig));
  assert.deepEqual(r.pos,appliquerPile(plan,pile).pos);
  const pose=peauGalbe(r.pos,s,matrices);
  for(let c=0;c<r.faces.length;c++){
    const v=r.faces[c],u=r.uv[2*c],w=r.uv[2*c+1];
    const attendu=[(1-u)*(1-w),u*(1-w),u*w,(1-u)*w],recu=[0,0,0,0];
    for(let k=4*v;k<4*v+4;k++)if(s.poids[k]){
      assert.equal(recu[s.indices[k]],0,'un seul emplacement par os');
      recu[s.indices[k]]=s.poids[k];
    }
    assert.deepEqual(recu,attendu);
    assert.equal(recu.reduce((a,b)=>a+b),1);
    assert.equal(pose[3*v],r.pos[3*v]+attendu.reduce((a,b,k)=>a+b*k,0));
  }
  const double=appliquerPile(plan,[...pile,coque],false,rig);
  for(const k of ['indices','poids']){
    const t=double.squelette[k],n=s[k].length;
    assert.equal(t.length,2*n);assert.deepEqual(t.slice(0,n),s[k]);assert.deepEqual(t.slice(n),s[k]);
  }
}
const triangle={pos:plan.pos.slice(0,9),faces:Uint32Array.of(0,1,2)};
const trois={...rig,indices:rig.indices.slice(0,12),poids:rig.poids.slice(0,12)};
const tri=appliquerPile(triangle,[cc],false,trois).squelette;
assert.deepEqual([...tri.indices.slice(-4)],[0,1,2,0]);
assert.deepEqual([...tri.poids.slice(-4)],[Math.fround(1/3),Math.fround(1/3),Math.fround(1/3),0]);

// Les côtés ont au plus trois os, mais le centre devrait rassembler les cinq.
const cinq=structuredClone(rig);cinq.indices[1]=4;cinq.poids[0]=cinq.poids[1]=.5;
const copie=structuredClone(cinq);
assert.throws(()=>appliquerPile(plan,[cc],false,cinq),/quatre influences/);
assert.deepEqual(cinq,copie);
for(const actif of [false,true])assert.throws(()=>appliquerPile(plan,[{type:'lisser',valeur:1,axe:'z',actif}],false,rig),/poids du squelette/);
assert.equal(appliquerPile(plan,[{...cc,actif:false}],false,rig).squelette,rig);
assert(!Object.hasOwn(appliquerPile(plan,[cc]),'squelette'));
assert.deepEqual(plan,source);assert.deepEqual(rig,avant);
console.log('Poids de pile : interpolation et pose WASM sur trois niveaux, duplication et limite de quatre os OK.');
