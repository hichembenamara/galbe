'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=['rendu','camera','lumiere'].map(n=>fs.readFileSync(__dirname+'/../studio/'+n+'.js','utf8')).join('\n');
const {cameraPerspective,projection,creerRendu,preparer}=vm.runInThisContext(
  '(()=>{'+source+'\nreturn {cameraPerspective,projection,creerRendu,preparer}})()');
const w=48,h=32,position=[17,-61,24];
const cam=cameraPerspective(w,h,{nom:'Oblique',position,cible:[3,7,-4],focale:36,capteur:36,roulis:27});
const foyer=100,ouverture=2,options={background:'transparent',samples:12};
const sommets=[[-18,-9],[12,-9],[12,8],[-18,8]].flatMap(([x,y])=>
  position.map((v,k)=>v-foyer*cam.avant[k]+x*cam.droite[k]+y*cam.haut[k]));
const mesh=preparer(Float64Array.from(sommets),Uint32Array.from([0,1,2,0,2,3]),true);
const net=creerRendu(mesh,cam,options)(0,h);
assert.equal(require('node:crypto').createHash('sha256').update(net).digest('hex'),
  '1ebd2559cfad2396b1f808667beeb886a9c88e0962bb2a3c91ae22990a79f701'); // sténopé de référence
mesh.palette=[{id:13,...creerRendu.defauts}];mesh.indices=[0,0];
const dot=(a,b)=>a.reduce((s,v,k)=>s+v*b[k],0);
const proche=(a,b)=>assert(Math.abs(a-b)<1e-8,a+' au lieu de '+b);
function impactPlan(r){
  const t=(foyer+dot(r.origine.map((v,k)=>v-position[k]),cam.avant))/-dot(r.direction,cam.avant);
  return r.origine.map((v,k)=>v+t*r.direction[k]);
}
for(const samples of [4,12]){
  const groupes=new Map(),rayon=cam.focale/(2*ouverture);
  const observee={...cam,rayonOuvert(x,y,u,v,d){
    const pixel=Math.floor(y)*w+Math.floor(x);
    if(!groupes.has(pixel))groupes.set(pixel,[]);
    const liste=groupes.get(pixel),s=liste.length+1;
    liste.push([u,v]);proche(Math.hypot(u,v),rayon*Math.sqrt((s+.5)/samples));
    const r=cam.rayonOuvert(x,y,u,v,d),delta=r.origine.map((n,k)=>n-position[k]);
    proche(dot(delta,cam.droite),u);proche(dot(delta,cam.haut),v);proche(dot(delta,cam.avant),0);
    proche(Math.hypot(...r.direction),1);
    const cible=impactPlan(cam.rayon(x,y));
    impactPlan(r).forEach((n,k)=>proche(n,cible[k]));
    cam.projeter(cible).forEach((n,k)=>proche(n,[x,y,foyer][k]));
    return r;
  }};
  creerRendu(mesh,observee,{...options,samples,ouverture,miseAuPoint:foyer})(1,2);
  assert.equal(groupes.size,w);for(const l of groupes.values())assert.equal(l.length,samples-1);
  assert.notDeepEqual(groupes.get(w),groupes.get(w+1));
}
function passes(miseAuPoint,bandes){
  const n=w*h,p={meta:{largeur:w,hauteur:h},couverture:new Float64Array(n),
    premier:new Float64Array(3*n),fond:new Float64Array(3*n),normale:new Float32Array(3*n),
    objet:new Uint32Array(n),matiere:new Uint16Array(n),profondeur:new Float32Array(n)};
  const opt=miseAuPoint===undefined?{}:{ouverture,miseAuPoint};
  const tracer=creerRendu(mesh,cam,{...options,...opt,passes:p,x0:0,y0:0});
  for(const [a,b] of bandes)tracer(a,b);
  return p;
}
const entier=[[0,h]],sténopé=passes(undefined,entier),auPoint=passes(foyer,entier),flou=passes(35,entier);
assert.deepEqual(auPoint.couverture,sténopé.couverture);
const partiels=p=>p.couverture.filter(v=>v>0&&v<options.samples).length;
assert(partiels(flou)>2*partiels(auPoint));
assert(flou.objet.includes(13)&&flou.profondeur.some(v=>v>foyer));
for(const k of ['profondeur','objet','matiere','normale'])assert.deepEqual(flou[k],sténopé[k]);
assert.deepEqual(flou,passes(35,[[11,h],[0,4],[4,11]]));
const valide={ouverture,miseAuPoint:foyer};
for(const opt of [{ouverture},{miseAuPoint:foyer},{...valide,samples:3.99},
  ...[.49,129,NaN,null,'2'].map(ouverture=>({...valide,ouverture})),
  ...[0,.009,1e7+1,Infinity,'100'].map(miseAuPoint=>({...valide,miseAuPoint}))])
  assert.throws(()=>creerRendu(mesh,cam,opt),/ouverture|mise au point/i);
for(const [ouverture,miseAuPoint] of [[.5,.01],[128,1e7]])creerRendu(mesh,cam,{ouverture,miseAuPoint})(0,1);
const ortho=projection(w,h,{az:0,el:.3,zoom:1,pan:[0,0]},mesh.mid,100);
assert.throws(()=>creerRendu(mesh,ortho,valide),/perspective/);
console.log('Ouverture optique vérifiée — rayons hors axe, lentille, couverture, passes centrales, bandes et sténopé.');
