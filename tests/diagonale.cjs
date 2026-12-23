const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['uv','elements','diagonale'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});

const xy=[[0,0],[4,0],[3,2],[-1,3]],faces=Uint32Array.of(0,1,2,0,2,3);
const panneau=points=>({faces,pos:Float64Array.from(points.flatMap(([x,y])=>[10+x,y,2*x-y]))});
const initial=panneau(xy),choix=[2],uv=Float32Array.from(Array.from(faces,v=>xy[v]).flat());
function aire(base){
  let somme=0;
  for(let i=0;i<6;i+=3){
    const [a,b,c]=base.faces.slice(i,i+3).map(v=>3*v),p=base.pos;
    const s=(p[b]-p[a])*(p[c+1]-p[a+1])-(p[c]-p[a])*(p[b+1]-p[a+1]);
    assert(s>0);somme+=s*Math.sqrt(6)/2;
  }
  return somme;
}
function bord(base){
  const t=topologieElements(base),{oppose}=voisinageAretes(base,t),b=[];
  for(let k=0;k<6;k++)if(oppose[k]===-1)b.push([areteUV(base.faces,k),base.coutures[k]]);
  return b.sort((x,y)=>x[0]-y[0]);
}
for(let masque=0;masque<16;masque++){
  const coutures=Uint8Array.of(masque&1,masque>>1&1,0,0,masque>>2&1,masque>>3&1);
  const base={...initial,uv,coutures,epingles:Uint8Array.of(1,0,0,0,0,0)},avant=structuredClone(base);
  const r=tournerArete(base,choix),s=tournerArete(r.base,r.selection);
  assert.deepEqual(base,avant);
  assert.deepEqual(r.rapport,{diagonaleAvant:[0,2],diagonaleApres:[1,3],facesModifiees:[0,1]});
  assert.deepEqual(s.rapport.diagonaleApres,[0,2]);
  assert.deepEqual([...r.correspondance.coins],[-1,1,2,3,-1,5]);
  assert.deepEqual([...r.correspondance.sommets],[0,1,2,3]);
  assert.deepEqual(r.correspondance.diagonale,[2,3]);
  for(const z of [r,s]){
    assert.equal(aire(z.base),aire(base));assert.deepEqual(bord(z.base),bord(base));
    assert.deepEqual(Object.keys(z.base).sort(),['coutures','faces','pos','uv']);
    for(let i=0;i<6;i++){
      assert.deepEqual([...z.base.uv.slice(2*i,2*i+2)],xy[z.base.faces[i]]);
      if(topologieElements(z.base).coins[i]===z.selection[0])assert.equal(z.base.coutures[i],0);
    }
  }
}
assert.deepEqual(Object.keys(tournerArete(initial,choix).base).sort(),['faces','pos']);
for(const sel of [[],[0],[2,2],['2'],[-1],[12]])assert.throws(()=>tournerArete(initial,sel));
for(const [extra,re] of [
  [[2,0,3],/jonction/],[[1,3,2],/existante/]
])assert.throws(()=>tournerArete({...initial,faces:Uint32Array.from([...faces,...extra])},choix),re);
const plie=structuredClone(initial);plie.pos[11]+=1;
assert.throws(()=>tournerArete(plie,choix),/coplanaires/);
const voile=structuredClone(initial);voile.pos[11]+=1e-7;
assert.throws(()=>tournerArete(voile,choix),/coplanaires/);
assert.throws(()=>tournerArete({...initial,faces:Uint32Array.of(0,1,2,2,0,3)},choix),/orientée/);
for(const c of [[1,.4],[1,1],[1,1+1e-12]])
  assert.throws(()=>tournerArete(panneau([[0,0],[2,0],c,[0,2]]),choix),/convexe/);
const carte={...initial,uv,coutures:new Uint8Array(6)};
const discontinue=structuredClone(carte);discontinue.uv[6]+=.5;
assert.throws(()=>tournerArete(discontinue,choix),/discontinuité/);
const couture=structuredClone(carte);couture.coutures[2]=couture.coutures[3]=1;
assert.throws(()=>tournerArete(couture,choix),/Couture/);
const pli=structuredClone(carte);pli.uv.set([1,.25],4);pli.uv.set([1,.25],8);
assert.throws(()=>tournerArete(pli,choix),/Panneau UV/);
console.log('Rotation de diagonale : panneau oblique, double rotation, orientation, aire, UV, 16 contours et refus vérifiés.');
