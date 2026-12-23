const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/trianguler.js','utf8'),{filename:'trianguler.js'});

const rangs=n=>Array.from({length:n},(_,i)=>i);
const encoche=[[0,0],[4,0],[4,4],[3,4],[3,1],[1,1],[1,4],[0,4]];
const cercle=rangs(64).map(i=>[Math.cos(i*Math.PI/32),Math.sin(i*Math.PI/32)]);
for(const polygone of [encoche,cercle,[[0,0],[1,0],[0,1]]]){
  for(const xy of [polygone,polygone.slice().reverse()]){
    const aire=xy.reduce((s,[x,y],i)=>{
      const [u,v]=xy[(i+1)%xy.length];
      return s+x*v-y*u;
    },0);
    for(const projeter of [(x,y)=>[x,y,1],(x,y)=>[2,x,y],(x,y)=>[y,3,x],(x,y)=>[x,y,2*x-y]]){
      const pos=Float64Array.from([NaN,0,0,...xy.slice().reverse().flatMap(([x,y])=>projeter(x,y))]);
      const indices=rangs(xy.length).map(i=>xy.length-i),avant=pos.slice(),coins=indices.slice();
      const f=triangulerPolygoneOBJ(pos,indices);
      assert(Array.isArray(f));
      assert.deepEqual(f,triangulerPolygoneOBJ([...pos],indices));
      assert.deepEqual(avant,pos);assert.deepEqual(coins,indices);
      assert.equal(f.length,3*(xy.length-2));
      let somme=0;
      const aretes=new Map();
      for(let k=0;k<f.length;k+=3){
        const triangle=f.slice(k,k+3);
        assert(triangle.every(i=>Number.isInteger(i)&&i>=0&&i<xy.length));
        const [a,b,c]=triangle.map(i=>xy[i]);
        const s=(b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]);
        assert(s*aire>0);
        somme+=s;
        triangle.forEach((v,j)=>{
          const w=triangle[(j+1)%3],cle=v<w?[v,w].join():[w,v].join();
          aretes.set(cle,(aretes.get(cle)||0)+Math.sign(w-v));
        });
      }
      assert(Math.abs(somme-aire)<1e-10);
      xy.forEach((_,v)=>{
        const w=(v+1)%xy.length,cle=v<w?[v,w].join():[w,v].join();
        assert.equal(aretes.get(cle),Math.sign(w-v));
        aretes.delete(cle);
      });
      assert([...aretes.values()].every(s=>s===0));
    }
  }
}

const plat=points=>points.flatMap(([x,y,z=0])=>[x,y,z]);
for(const forme of [
  [[0,0],[1,0],[0,0],[1,1]],[[0,0],[1,0],[2,0],[0,1]],[[0,0],[1,0],[1,1e-15]],
  [[0,0],[3,3],[0,3],[2,0]],[[0,0],[4,0],[4,3],[2,0],[0,3]],
  [[0,0],[1,0],[1,1,.001],[0,1]],[[0,0],[1,0],[NaN,1]],[[0,0],[1,0],[0,1,Infinity]]
])assert.throws(()=>triangulerPolygoneOBJ(plat(forme),rangs(forme.length)),/OBJ/);
const triangle=plat([[0,0],[1,0],[0,1]]);
for(const indices of [null,[],[0,1],rangs(65),[0,1,-1],[0,1,3],[0,1,1.5],[0,1,'2'],[0,,2],[0,1,1]])
  assert.throws(()=>triangulerPolygoneOBJ(triangle,indices),/OBJ/);
for(const positions of [null,{},triangle.slice(1)])assert.throws(()=>triangulerPolygoneOBJ(positions,[0,1,2]),/OBJ/);
for(const facteur of [1e-250,1,1e250]){
  const carre=plat([[0,0],[1,0],[1,1,1e-11],[0,1]]).map(v=>v*facteur);
  assert.equal(triangulerPolygoneOBJ(carre,rangs(4)).length,6);
  carre[8]=facteur*.01;
  assert.throws(()=>triangulerPolygoneOBJ(carre,rangs(4)),/OBJ/);
}
const extreme=Number.MAX_VALUE;
assert.deepEqual(triangulerPolygoneOBJ(plat([[-extreme,0],[extreme,0],[0,extreme]]),rangs(3)),rangs(3));
console.log('Triangulation OBJ : aire, sens, contour, déterminisme, limites et refus vérifiés.');
