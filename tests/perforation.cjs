const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const lire=p=>fs.readFileSync(__dirname+'/../'+p);
vm.runInThisContext(lire('portable/moteur.js').toString().replace('/*WASM*/',lire('dist/galbe.wasm').toString('base64')));
for(const n of ['rendu','camera','animation','modificateurs','uv','scene','elements','decoupe','perforation'])
  vm.runInThisContext(lire('studio/'+n+'.js').toString(),{filename:n+'.js'});

const avant=contourUV(projeterUV(primitiveScene('cube'),'boite'),[2,3],true),copie=structuredClone(avant);
const losange=[[-8,1],[0,9],[8,1],[0,-7],[-8,1]];
const trou=(base,points,plan)=>percerDecoupe(base,decouperLibre(base,points,plan,true),plan);
for(const plan of ['xy','xz','yz',[[0,1,0],[0,0,-1]]]){
  for(const trace of [losange,losange.slice().reverse(),[[-3,-7],[6,-7],[6,0],[0,0],[0,6],[-3,6],[-3,-7]]]){
    const r=trou(avant,trace,plan),{base,rapport,selection}=r;
    assert.deepEqual(r,trou(avant,trace,plan));
    assert.deepEqual(avant,copie);
    verifierCoutures(base);verifierSolideRattle(base);
    const topo=topologieElements(base),{premier,oppose}=voisinageAretes(base,topo);
    assert.equal(base.pos.length/3-topo.aretes.length/2+base.faces.length/3,0);
    assert.equal(rapport.aireOuvertureMm2,trace.length===5?128:81);
    assert.equal(selection.length,rapport.trianglesParoi);
    assert.equal(new Set(selection).size,selection.length);
    for(const i of selection)assert.equal(base.coutures[premier[i]],1);
    const premierMur=base.faces.length-selection.length*3;
    for(let i=premierMur;i<base.faces.length;i++){
      if(!base.coutures[i])assert(areteContinueUV(base.faces,base.uv,i,oppose[i]));
      if(i%3)continue;
      const [x,y,u,v,s,t]=base.uv.subarray(2*i,2*i+6);
      assert(Math.abs((x-s)*(v-t)-(y-t)*(u-s))>1e-8);
    }
  }
}
assert.throws(()=>trou(avant,losange.slice(0,-1)),/fermé/);
assert.throws(()=>trou(avant,losange,[[1,0,0],[0,1.2,0]]),/orthonorm/);
assert.throws(()=>trou(primitiveScene('plan'),losange));
assert.throws(()=>trou(avant,[[-6,-6],[5,7],[6,-4],[-7,6],[-6,-6]]));
assert.throws(()=>trou(avant,[[-6,0],[11,8],[21,-8],[-6,0]]));
assert.deepEqual(avant,copie);
console.log('Perçages, deux sens, contour concave, quatre plans, UV et coutures vérifiés.');
