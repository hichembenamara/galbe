const assert=require('node:assert/strict');
const vm=require('node:vm');
const source=require('node:fs').readFileSync(__dirname+'/../studio/camera.js','utf8');
const projection=vm.runInNewContext(source+'\nprojection');
for (const el of [0,.5,-.4,Math.PI/2]) for (const az of [0,.4,-1.7]) {
  const cam=projection(770,485,{az,el,zoom:.84,pan:[-5,2]},[10,20,-7],65);
  for(const [x,y] of [[0,0],[300,250],[741.4,475.25]]) {
    const {origine,direction}=cam.rayon(x,y);
    const [u,v,z]=cam.projeter(origine.map((p,k)=>p+260*direction[k]));
    assert(Math.hypot(u-x,v-y,z)<1e-8);
  }
}
console.log('Projection inverse OK');
