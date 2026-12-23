const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['uv','elements','bord'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});

const pos=Float64Array.of(0,0,0, 3,0,0, 3,2,0, 0,2,0),faces=Uint32Array.of(0,1,2, 0,2,3);
const base={pos,faces},carte={...base,uv:Float32Array.of(0,0,1,0,1,1, 0,0,1,1,0,1),
  coutures:Uint8Array.of(0,0,0,0,1,0),epingles:Uint8Array.of(1,0,0,0,0,0)};
const delta=[.25,-.75,4];
for(const [choix,sources,boucle] of [[[0],[0,1],false],[[0,4],[3,0,1],false],[[3,0,4,1],[0,1,2,3],true]]){
  const avant=structuredClone(carte),r=extruderBord(carte,choix,delta),s=r.base;
  assert.deepEqual(carte,avant);
  assert.deepEqual(extruderBord(carte,choix.slice().reverse(),delta),r);
  assert.deepEqual(r.rapport,{delta,boucle,bordsAvant:4,bordsApres:boucle?4:6});
  assert.deepEqual(s.pos,Float64Array.from([...pos,...sources.flatMap(a=>delta.map((d,k)=>pos[3*a+k]+d))]));
  assert.deepEqual([...r.correspondance.sommets],[0,1,2,3,...sources]);
  assert.deepEqual([...r.correspondance.coins],[0,1,2,3,4,5,...Array(6*choix.length).fill(-1)]);
  assert.deepEqual(s.faces.slice(0,6),faces);
  assert.deepEqual(s.uv.slice(0,12),carte.uv);
  const t=topologieElements(s),{oppose}=voisinageAretes(s,t),pins=conserverEpinglesUV(carte,s,r.correspondance);
  assert.deepEqual([...pins.epingles],[...carte.epingles,...Array(6*choix.length).fill(0)]);
  assert.equal(oppose.includes(-2),false);
  for(let i=0;i<choix.length;i++){
    const j=(i+1)%sources.length,k=6+6*i;
    assert.deepEqual([...s.faces.slice(k,k+6)],[sources[j],sources[i],4+i,sources[j],4+i,4+j]);
    assert.equal(t.coins[k+4],r.selection[i]);
    assert.equal(oppose[k+4],-1);
    assert.equal(s.coutures[k],1);assert.equal(s.coutures[oppose[k]],1);
    assert.equal(s.coutures[k+1],+(boucle&&i===0));
    assert.equal(s.coutures[k+5],+(boucle&&i===choix.length-1));
  }
  for(let i=0;i<s.faces.length;i++){
    const j=oppose[i];
    if(j>=0){
      assert.equal(s.coutures[i],s.coutures[j]);
      if(!s.coutures[i])assert(areteContinueUV(s.faces,s.uv,i,j));
    }
  }
  assert.equal(ilotsUV(s).nombre,2);
  assert.equal(ilotsUV(s).aplatis,0);
  assert.deepEqual([...new Set(s.uv.slice(12).filter((_,i)=>i%2===1))].sort(),[0,1]);
  assert.equal(s.uv[14],0);assert.equal(s.uv.at(-2),1);
  for(let k=12;k<s.uv.length;k+=6){
    const [u,v,w,x,y,z]=s.uv.subarray(k,k+6);
    assert((w-u)*(z-v)-(x-v)*(y-u)>0);
  }
}
assert.deepEqual(Object.keys(extruderBord(base,[1],[0,0,-1]).base).sort(),['faces','pos']);
const cubeOuvert=extruderBord(base,[0,1,3,4],[0,0,2]);
const etage=extruderBord(cubeOuvert.base,cubeOuvert.selection,[0,0,3]);
assert.equal(etage.base.faces.length/3,18);
assert.equal(etage.base.pos.length/3,12);
assert(etage.base.pos.subarray(24).every((x,k)=>k%3!==2||x===5));
assert.deepEqual(etage.rapport,{delta:[0,0,3],boucle:true,bordsAvant:4,bordsApres:4});
const inverses={pos,faces:Uint32Array.of(2,1,0,3,2,0)};
assert.deepEqual([...extruderBord(inverses,[1],delta).base.faces.slice(6)],[0,1,4,0,4,5]);
for(const sel of [[],[0,0],[0,3],[2],[-1],[9],[null],[.5],new Array(1),null])
  assert.throws(()=>extruderBord(base,sel,delta));
for(const d of [[0,0,0],[1,0,0],[-2,1e-14,0],[NaN,0,1],[0,Infinity,0],[1,2],null,[,1,1],[1e6,0,1]])
  assert.throws(()=>extruderBord(base,[0],d));
const triangles=(p,f)=>({pos:Float64Array.from([...pos,...p]),faces:Uint32Array.from([...faces,...f])});
const pince=triangles([-2,0,0,-1,-1,0],[0,4,5]);
assert.throws(()=>extruderBord(pince,[0],delta),/pincé/);
const tetra=triangles([-1,0,0,0,-1,0,0,0,-1],[0,4,5,0,5,6,0,6,4,4,6,5]);
assert.throws(()=>extruderBord(tetra,[0],delta),/pincé/);
const incoherent=triangles([1,-1,0],[0,1,4]);
assert.throws(()=>extruderBord(incoherent,[0],delta),/libres/);
const tropGrand={faces,pos:new Float64Array(3*299999)};tropGrand.pos.set(pos);
assert.throws(()=>extruderBord(tropGrand,[0],delta),/lourd/);
const separes=triangles([5,1,0,6,2,0,6,0,0],[4,5,6]);
assert.throws(()=>extruderBord(separes,[0,1,3,4,5,6,7],delta),/connexe/);
assert.deepEqual(extruderBord(separes,[0,1,3,4],delta).rapport,{delta,boucle:true,bordsAvant:7,bordsApres:7});
console.log('Extrusion du bord vérifiée sur une arête, une chaîne et une boucle, avec UV, correspondances et refus.');
