const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['rendu','animation','modificateurs','operations','uv','scene','elements','boucles','catmull'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});
const wasm=fs.readFileSync(process.env.GALBE_WASM||__dirname+'/../dist/galbe.wasm');
vm.runInThisContext(fs.readFileSync(__dirname+'/../portable/moteur.js','utf8').replace('/*WASM*/',wasm.toString('base64')));

const plan=primitiveScene('plan'),base=projeterUV(plan,'xy'),diag=topologieElements(plan).coins[2];
base.coutures[0]=1;
const patrons=[[0,0],[1,0],[.75,1],[0,.5]],deformee={...base,uv:Float32Array.from([...base.faces].flatMap(v=>patrons[v]))};
const original=structuredClone(deformee);
for(let n=1;n<=3;n++){
  const a=subdiviserCatmull(base,n,[],1),b=subdiviserCatmull(deformee,n,[],1);
  assert.deepEqual(b.rapport,{quads:1,trianglesSeuls:0,plis:0,bords:4,ilotsAvant:1,ilotsApres:1});
  assert.equal(a.base.pos.length/3,(2**n+1)**2);assert.equal(a.base.faces.length/3,2*4**n);
  assert.deepEqual(a.base.faces,b.base.faces);
  assert.equal(b.base.coutures.reduce((s,v)=>s+v),2**n);
  for(let i=0;i<b.base.faces.length;i++){
    const u=a.base.uv[2*i],v=a.base.uv[2*i+1];
    assert.equal(b.base.uv[2*i],u*(1-v)+.75*u*v);
    assert.equal(b.base.uv[2*i+1],u*v+.5*(1-u)*v);
    assert.equal(b.base.coutures[i],+(v===0&&a.base.uv[2*suivantUV(i)+1]===0));
  }
  verifierCoutures(b.base);
  if(n===1){
    assert.deepEqual([...b.base.faces],[0,4,8,0,8,7,1,5,8,1,8,4,2,6,8,2,8,5,3,7,8,3,8,6]);
    assert.deepEqual([...b.base.pos.slice(0,3)],[-11.25,-11.25,0]);
  }
}
assert.deepEqual(deformee,original);

// Une diagonale portant une couture explicite ou un saut d'UV devient un côté des deux triangles.
for(const explicite of [false,true]){
  const fendue=structuredClone(base);
  fendue.coutures.fill(0);
  if(explicite)fendue.coutures[2]=fendue.coutures[3]=1;
  else for(let i=6;i<12;i+=2)fendue.uv[i]+=2;
  const {base:r,rapport}=subdiviserCatmull(fendue,2,[diag],0);
  assert.deepEqual(rapport,{quads:0,trianglesSeuls:2,plis:1,bords:4,ilotsAvant:2,ilotsApres:2});
  assert.equal(r.faces.length/3,48);
  assert.equal(r.coutures.reduce((s,v)=>s+v),explicite?8:0);
  if(!explicite)for(let i=0;i<r.faces.length;i++)assert(i<r.faces.length/2?r.uv[2*i]<=1:r.uv[2*i]>=2);
}

const gauchi=structuredClone(plan);
gauchi.pos[2]=2;
assert.throws(()=>subdiviserCatmull(gauchi,1,[],1),/Quads attendus/);
assert.equal(subdiviserCatmull(gauchi,1,[],0).rapport.trianglesSeuls,2);
const cisaille={pos:Float64Array.from([0,0,0, 4,0,0, 8,0,0, 1,3,0, 5,3,0, 9,3,0]),
  faces:Uint32Array.from([0,1,4,0,4,3,1,2,5,1,5,4])};
assert.equal(subdiviserCatmull(cisaille,2,[],2).base.faces.length,3*64);
const cube=primitiveScene('cube'),topo=quadsBoucles(cube);
const plis=Array.from(topo.premier.keys()).filter(e=>topo.quad[Math.floor(topo.premier[e]/3)]!==topo.premier[e]);
const net=subdiviserCatmull(cube,2,plis,6),lisse=subdiviserCatmull(cube,1,[],6);
assert.deepEqual(net.rapport,{quads:6,trianglesSeuls:0,plis:12,bords:0,ilotsAvant:0,ilotsApres:0});
assert.deepEqual(net.base.pos.slice(0,cube.pos.length),cube.pos);
assert(!('uv' in net.base));assert(!('coutures' in net.base));
assert(Math.abs(lisse.base.pos[0]+25/3)<1e-10);
const boite=subdiviserCatmull(projeterUV(cube,'boite'),2,[],6);
assert.equal(boite.rapport.ilotsAvant,6);assert.equal(boite.rapport.ilotsApres,6);

for(const n of [0,4,'1',1.5])assert.throws(()=>subdiviserCatmull(plan,n,[]),/niveaux/);
for(const liste of [null,[-1],[1.5],[5],[0,0],[diag]])assert.throws(()=>subdiviserCatmull(plan,1,liste),/pli/);
for(const attendu of [null,0,2,'1',1.5])assert.throws(()=>subdiviserCatmull(plan,1,[],attendu),/attendu/);
for(const budget of [{triangles:7,sommets:9},{triangles:8,sommets:8}])
  assert.throws(()=>subdiviserCatmull(plan,1,[],1,budget),/budget/);
assert.deepEqual(subdiviserCatmull(plan,1,[],1,{triangles:8,sommets:9}).base.faces,
  subdiviserCatmull(plan,1,[],1).base.faces);
const fausse=structuredClone(base);fausse.coutures[2]=1;
assert.throws(()=>subdiviserCatmull(fausse,1,[]),/Couture UV incohérente/);
assert.throws(()=>subdiviserCatmull({...base,uv:new Float32Array(2)},1,[]),/Longueur/);
console.log('Catmull-Clark : plis, budgets, concordance de la topologie, UV bilinéaires et coutures sur trois niveaux OK.');
