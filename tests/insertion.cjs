const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['rendu','animation','modificateurs','operations','uv','scene','elements','insertion'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});

const proche=(a,b)=>assert(Math.abs(a-b)<1e-8,a+' ≠ '+b);
const pts=(b,i)=>Array.from(b.pos.slice(3*i,3*i+3));
const inserer=(base,choix,l,p)=>{
  const avant=structuredClone(base),ordre=choix.slice(),r=insererRegion(base,choix,l,p);
  assert.deepEqual(base,avant);assert.deepEqual(choix,ordre);
  assert.deepEqual(insererRegion(base,choix.slice().reverse(),l,p),r);
  verifierBaseScene(r.base);
  const a=voisinageAretes(base,topologieElements(base)).oppose,b=voisinageAretes(r.base,topologieElements(r.base)).oppose;
  assert(!b.includes(-2));assert.equal(b.filter(i=>i<0).length,a.filter(i=>i<0).length);
  assert.equal(new Set(r.base.faces).size,r.base.pos.length/3);
  assert.deepEqual(r.selection,[...new Set(choix)].sort((a,b)=>a-b));
  for(let i=0;i<base.faces.length;i++){
    if(r.selection.includes(Math.floor(i/3)))continue;
    assert.equal(r.base.faces[i],base.faces[i]);assert.deepEqual(pts(r.base,base.faces[i]),pts(base,base.faces[i]));
    if(base.uv){assert.deepEqual(r.base.uv.slice(2*i,2*i+2),base.uv.slice(2*i,2*i+2));assert.equal(r.base.coutures[i],base.coutures[i])}
  }
  return r;
};
const plan=primitiveScene('plan'),cube=primitiveScene('cube');
for(const profondeur of [-4,0,3]){
  const r=inserer(plan,[0,1],3,profondeur);
  assert.equal(r.base.faces.length,30);
  assert.deepEqual(r.rapport,{largeur:3,profondeur,aireAvantMm2:900,aireApresMm2:576,trianglesBordure:8});
  for(const v of r.base.faces.slice(0,6)){
    const [x,y,z]=pts(r.base,v);
    proche(Math.abs(x),12);proche(Math.abs(y),12);proche(z,profondeur);
  }
  const cote=inserer(cube,[4,5],3,profondeur);
  for(const v of cote.base.faces.slice(12,18)){
    const [x,y,z]=pts(cote.base,v);
    proche(Math.abs(x),12);proche(y,-15-profondeur);proche(Math.abs(z),12);
  }
}
const incline={faces:plan.faces,pos:plan.pos.map((v,k)=>k%3===0?v*.6+20:k%3===2?plan.pos[k-2]*.8-3:v)};
const incl=inserer(incline,[0,1],3,5);
proche(incl.rapport.aireAvantMm2,900);proche(incl.rapport.aireApresMm2,576);
for(const v of incl.base.faces.slice(0,6)){
  const [x,y,z]=pts(incl.base,v);
  proche(-.8*(x-20)+.6*(z+3),5);proche(Math.abs(y),12);
}
const uvCube=contourUV(projeterUV(cube,'boite'),[2,3],1);
const UV=inserer(uvCube,[3,2],2,1).base;
verifierCoutures(UV);
for(let k=0;k<6;k+=3){
  const [i,j,h]=UV.faces.slice(6+k,9+k),p=[i,j,h].map(v=>pts(UV,v));
  assert(p.every(([x,y])=>Math.abs(x)===13&&Math.abs(y)===13));
}
const uvPlan={...plan,uv:Float32Array.from(Array.from(plan.faces,v=>pts(plan,v).slice(0,2)).flat()),coutures:new Uint8Array(6)};
const carte=inserer(uvPlan,[0,1],3).base;
for(let i=0;i<carte.faces.length;i++)assert.deepEqual(Array.from(carte.uv.slice(2*i,2*i+2)),pts(carte,carte.faces[i]).slice(0,2));
uvPlan.coutures[2]=uvPlan.coutures[3]=1;
for(let k=3;k<6;k++)uvPlan.uv[2*k]+=40;
const separe=inserer(uvPlan,[0,1],3).base;
verifierCoutures(separe);assert.equal(separe.coutures[2],1);assert.equal(separe.coutures[3],1);
assert.equal(separe.uv[6]-separe.uv[0],40);

const disque=primitiveScene('disque',16),indices=Array.from({length:disque.faces.length/3},(_,i)=>i);
const d=inserer(disque,indices,1,2);
assert(d.rapport.aireApresMm2<d.rapport.aireAvantMm2);assert.equal(d.rapport.trianglesBordure,32);
const forme=(xy,f)=>({pos:Float64Array.from(xy.flatMap(p=>[...p,0])),faces:Uint32Array.from(f)});
const L=forme([[0,0],[6,0],[6,2],[2,2],[2,6],[0,6]],[0,1,3,1,2,3,0,3,5,3,4,5]);
const concave=inserer(L,[0,1,2,3],.5,-1);
proche(concave.rapport.aireAvantMm2,20);proche(concave.rapport.aireApresMm2,9);
assert.equal(concave.rapport.trianglesBordure,12);
const trou=forme([[0,0],[6,0],[6,6],[0,6],[2,2],[4,2],[4,4],[2,4]],[0,1,5,0,5,4,1,2,6,1,6,5,2,3,7,2,7,6,3,0,4,3,4,7]);
assert.throws(()=>insererRegion(trou,[0,1,2,3,4,5,6,7],.2),/contour|trou/);
for(const args of [[plan,[],2],[plan,[0,2],1],[plan,[0,'1'],1],[plan,[0,1],0],[plan,[0,1],NaN],[plan,[0,1],2,Infinity],
  [cube,[0,2],1],[cube,[2,3,4,5],1],[plan,[0,1],15],[plan,[0,1],16],[L,[0,1,2,3],1.2]])
  assert.throws(()=>insererRegion(...args));
const etoile=forme([[0,5],[-3,-4],[5,1.5],[-5,1.5],[3,-4],[0,0]],[5,0,1,5,1,2,5,2,3,5,3,4,5,4,0]);
assert.throws(()=>insererRegion(etoile,[0,1,2,3,4],.01),/croisé/);
const pince=forme([[0,0],[1,0],[0,1],[-1,0],[0,-1]],[0,1,2,0,3,4]);
assert.throws(()=>insererRegion(pince,[0],.1),/éventails/);
const plein=new Float64Array(900000);plein.set(plan.pos);
assert.throws(()=>insererRegion({...plan,pos:plein},[0],1),/300 000/);
assert.throws(()=>insererRegion({...plan,faces:new Uint32Array(600003)},[0],1),/200 000/);
console.log('Insertion de région : plan, cube, plan incliné, concavité, UV et refus vérifiés.');
