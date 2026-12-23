const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const lire=nom=>fs.readFileSync(__dirname+'/../'+nom,'utf8');
const wasm=fs.readFileSync(process.env.GALBE_WASM||__dirname+'/../dist/galbe.wasm');
const js=[lire('portable/moteur.js').replace('/*WASM*/',wasm.toString('base64')),
  ...['uv','elements','attributs','attributs-pile','modificateurs','scene'].map(n=>lire('studio/'+n+'.js'))].join('\n');
const {appliquerPile,calculerSurface,creerAttributs,transfererCoque,verifierAttributs,topologieElements}=
  vm.runInThisContext('(()=>{'+js+'\nreturn {appliquerPile,calculerSurface,creerAttributs,transfererCoque,verifierAttributs,topologieElements}})()');
const base={pos:Float64Array.of(0,0,0,2,0,0,2,2,0,0,2,0),faces:Uint32Array.of(0,1,2,0,2,3)};
const coque=calculerSurface(base,null,'solidifier',0.2,0);
const mat=Uint8Array.of(3,7);
assert.deepEqual(transfererCoque(base,coque,mat).affectation,Uint8Array.of(3,3,7,7,3,3,7,7,3,3,7,7));
const a=base.attributs=creerAttributs(base,19);
for(const [mode,type] of [['sommets','selection'],['faces','nombre'],['coins','vecteur'],['aretes','nombre']]){
  const n=a[mode].length;
  const valeurs=type==='selection'?Uint8Array.from({length:n},(_,i)=>i%2):
    Float64Array.from({length:type==='vecteur'?3*n:n},(_,i)=>i+10);
  a.champs.push({nom:mode,mode,type,valeurs});
}
const copie=structuredClone({base,coque,mat});
const resultat=transfererCoque(base,coque,mat);
assert.deepEqual({base,coque,mat},copie);
const b=resultat.attributs;
verifierAttributs({...coque,attributs:b},false,true);
assert.deepEqual([...b.champs[0].valeurs],[0,1,0,1,0,1,0,1]);
assert.deepEqual([...b.champs[1].valeurs],[10,10,11,11,10,10,11,11,10,10,11,11]);
const parentsCoins=[0,1,2,0,2,1,3,4,5,3,5,4,1,0,0,1,0,1,3,5,5,3,5,3,2,1,1,2,1,2,5,4,4,5,4,5];
for(const [i,p] of parentsCoins.entries()){
  assert.deepEqual(b.champs[2].valeurs.slice(3*i,3*i+3),a.champs[2].valeurs.slice(3*p,3*p+3));
  if(i<12&&i%6<3)assert.equal(b.coins[i],a.coins[p]);else assert(b.coins[i]>=a.prochain);
}
const e=topologieElements(coque).aretes,src=topologieElements(base).aretes;
for(let i=0;i<e.length;i+=2){
  const [s,t]=e.slice(i,i+2);
  const j=src.findIndex((x,k)=>k%2===0&&x===s%4&&src[k+1]===t%4)/2;
  const peau=(s<4)===(t<4);
  assert.equal(b.champs[3].valeurs[i/2],peau?a.champs[3].valeurs[j]:0);
  if(t<4)assert.equal(b.aretes[i/2],a.aretes[j]);else assert(b.aretes[i/2]>=a.prochain);
}
assert.deepEqual(b.sommets.slice(0,4),a.sommets);
assert(b.sommets.slice(4).every(x=>x>=a.prochain));
assert.equal(b.faces[0],a.faces[0]);assert.equal(b.faces[2],a.faces[1]);
assert(b.faces.every((x,i)=>i===0||i===2||x>=a.prochain));
assert.throws(()=>transfererCoque(base,coque,new Uint8Array(0)),/matières/);
a.champs[2].nom='OBJ:test';
assert.throws(()=>transfererCoque(base,coque,mat),/OBJ/);
a.champs[2].nom='UV:dos';
const carte=a.champs[2].valeurs;
const uv=Float32Array.from({length:12},(_,i)=>i/13);
const coutures=Uint8Array.of(0,0,1,1,0,0);
for(let i=0;i<6;i++)carte.set([uv[2*i],uv[2*i+1],coutures[i]],3*i);
const pile=[{type:'solidifier',actif:true,axe:'z',decalage:0,valeur:0.2}];
for(const interieur of [0,1]){
  carte[8]=carte[11]=coutures[2]=coutures[3]=interieur;
  const active=appliquerPile({pos:base.pos,faces:base.faces,uv,coutures},pile);
  for(const source of [base,{...base,uv,coutures}]){
    const nommee=appliquerPile(source,pile).attributs.champs[2].valeurs;
    for(let i=0;i<coque.faces.length;i++)
      assert.deepEqual([...nommee.slice(3*i,3*i+3)],[active.uv[2*i],active.uv[2*i+1],active.coutures[i]]);
  }
}
carte[8]=0;
assert.throws(()=>transfererCoque(base,coque,mat),/Couture/);
carte[8]=1;
carte[0]=1025;
assert.throws(()=>transfererCoque(base,coque,mat),/Coordonnées/);
assert.throws(()=>transfererCoque(base,{faces:{length:1800000}},mat),/16 Mio/);
