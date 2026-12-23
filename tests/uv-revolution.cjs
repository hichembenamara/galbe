const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['uv','elements','scene'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});

const segments=8;
const cyl=primitiveScene('cylindre',segments),sph=primitiveScene('sphere',segments);
function proche(a,b){assert(Math.abs(a-b)<1e-6,`${a} ≠ ${b}`)}
for(const [mode,source] of [['cylindre',cyl],['sphere',sph]]){
  const copie=structuredClone(source),m=projeterUV(source,mode),ilots=ilotsUV(m);
  assert.deepEqual(source,copie);
  assert.deepEqual(projeterUV(m,mode),m);
  assert.equal(ilots.aplatis,0);assert.equal(ilots.nombre,mode==='cylindre'?3:1);
  verifierCoutures(m);
  const topo=topologieElements(m),ecarts=new Set(discontinuitesUV(m,topo));
  assert.deepEqual(m.coutures,Uint8Array.from(topo.coins,e=>+ecarts.has(e)));
  const faces=[segments,segments+1],ancien=projeterUV(source,'boite');
  const epingle=epinglerUV(contourUV(ancien,[0],true),[0],true),avant=structuredClone(epingle);
  const partiel=projeterUV(epingle,mode,faces),initial=projeterUV(source,mode,faces);
  assert.deepEqual(epingle,avant);assert.deepEqual(partiel.epingles,avant.epingles);
  for(let t=0;t<m.faces.length/3;t++){
    const extrait=b=>b.uv.slice(6*t,6*t+6);
    assert.deepEqual(extrait(partiel),extrait(faces.includes(t)?m:ancien));
    assert.deepEqual(extrait(initial),extrait(partiel));
    for(let k=3*t;k<3*t+3;k++)if(avant.coutures[k])assert.equal(partiel.coutures[k],1);
  }
  verifierCoutures(partiel);
  const concernees=new Set(faces.flatMap(t=>Array.from(topo.coins.slice(3*t,3*t+3))));
  const discontinues=new Set(discontinuitesUV(partiel,topo));
  topo.coins.forEach((e,i)=>assert.equal(partiel.coutures[i],+(!!avant.coutures[i]||concernees.has(e)&&discontinues.has(e))));

  assert.throws(()=>projeterUV(epingle,mode),/épingles/);
  assert.throws(()=>projeterUV(epingle,mode,[0]),/épingles/);
  for(const choix of [[-1],[1,1],[m.faces.length/3],[.5],Array(1)])assert.throws(()=>projeterUV(source,mode,choix),/faces/);
  const deplace={...source,pos:source.pos.map((v,i)=>2*v+[100,-20,17][i%3])};
  projeterUV(deplace,mode).uv.forEach((v,i)=>{
    const attendu=m.uv[i];
    // Un tour entier est équivalent pour les angles sur le méridien.
    proche(i%2?v-attendu:v-attendu-Math.round(v-attendu),0);
  });
  assert.throws(()=>projeterUV(primitiveScene('plan'),mode),/étendue/);
  const invalide=structuredClone(source);invalide.pos[0]=NaN;
  assert.throws(()=>projeterUV(invalide,mode,[segments]),/finie/);
  const axe={pos:Float64Array.of(0,0,-1,0,0,1,0,0,2,-1,-1,0,1,1,0),faces:Uint32Array.of(0,1,2)};
  assert.throws(()=>projeterUV(axe,mode),/sans rayon/);
}
const c=projeterUV(cyl,'cylindre');
assert.deepEqual([...c.uv.slice(6*segments,6*segments+6)],[0,0,.125,0,.125,1]);
assert.deepEqual([...c.uv.slice(0,2)],[.5,.5]);proche(c.uv[4],0);proche(c.uv[5],.5);
for(let t=segments;t<3*segments;t++){
  const u=[c.uv[6*t],c.uv[6*t+2],c.uv[6*t+4]];
  proche(Math.max(...u)-Math.min(...u),1/segments);
}
const s=projeterUV(sph,'sphere');
assert.deepEqual([...s.uv.slice(0,6)],[.0625,0,.125,.25,0,.25]);
for(let t=0;t<s.faces.length/3;t++){
  const u=[s.uv[6*t],s.uv[6*t+2],s.uv[6*t+4]];
  proche(Math.max(...u)-Math.min(...u),1/segments);
}
proche(s.uv.at(-1),1);proche(s.uv.at(-2),.9375);
const centre={pos:Float64Array.of(0,0,0,-1,-1,-1,1,1,1),faces:Uint32Array.of(0,1,2)};
assert.throws(()=>projeterUV(centre,'sphere'),/centre/);
console.log('UV de révolution OK, coordonnées, méridien, pôles, capuchons, sélection, coutures et refus.');
