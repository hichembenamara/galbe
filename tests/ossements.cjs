const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/ossements.js','utf8'));
const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const proche=(a,b,e=1e-8)=>assert.ok(dist(a,b)<e,JSON.stringify({a,b}));
function creer(n,p=[1,1,1]){
  const os=Array.from({length:n},(_,i)=>({nom:'os'+i,parent:i-1,tete:[i,0,0],queue:[i+1,0,0],cles:[],rayon:1}));
  return {os,ik:[{chaine:os.map((_,i)=>i),cibles:[{t:0,p}],pole:[0,0,3],force:1}]};
}
for(const n of [2,3,7,16]){
  const rig=creer(n);
  rig.ik[0].cibles.push({t:1,p:[0.5,-1,0.2]});
  const avant=JSON.stringify(rig),reference=evaluerOs(rig,0.76);
  for(let f=0;f<=300;f++){
    const t=f/300,{poses,erreurs:[err]}=evaluerOs(rig,t);
    proche(err.bout,[1-0.5*t,1-2*t,1-0.8*t],1e-7);
    poses.forEach(({tete,queue,q},i)=>{
      if(i)proche(tete,poses[i-1].queue);
      assert(Math.abs(dist(tete,queue)-1)<1e-8&&Math.abs(Math.hypot(...q)-1)<1e-8);
    });
  }
  assert.deepEqual(evaluerOs(rig,0.76),reference);
  assert.equal(avant,JSON.stringify(rig));
}
const bras=creer(2,[1,0,0]);
for(const sens of [-1,1]){
  bras.ik[0].pole=[0,0,sens];
  proche(evaluerOs(bras,0).poses[0].queue,[0.5,0,sens*Math.sqrt(0.75)]);
}
bras.ik[0].cibles[0].p=[0,0,0];
proche(evaluerOs(bras,0).poses[1].queue,[0,0,0]);
bras.ik[0].cibles[0].p=[0,5,0];
proche(evaluerOs(bras,0).poses[1].queue,[0,2,0]);
bras.ik[0].force=0.5;
proche(evaluerOs(bras,0).poses[1].queue,[Math.SQRT2,Math.SQRT2,0]);
bras.ik[0].force=1;
for(const b of bras.os)b.limites={min:[0,0,0],max:[0,0,30]};
const limite=evaluerOs(bras,0);
proche(limite.poses[1].queue,[(1+Math.sqrt(3))/2,(1+Math.sqrt(3))/2,0]);
assert(limite.erreurs[0].ecartMm>3);
const fk=creer(2);fk.ik=[];
fk.os[0].cles=[{t:0,r:[90,0,90]},{t:2,r:[90,0,270]}];
fk.os[1].tete=[0,1,0];fk.os[1].queue=[0,2,0];
proche(evaluerOs(fk,1).poses[1].queue,[0,0,2]);
fk.os[1].copier={os:0,force:1};
const [a,b]=evaluerOs(fk,1).poses;proche(a.q,b.q);
console.log('Ossements — FK, copie, IK 3D, pôle, portée, butées et 1 204 poses vérifiées.');
