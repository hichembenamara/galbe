const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const racine=path.resolve(__dirname,'..'), ctx=vm.createContext({TextDecoder});
for(const f of ['scene','mouvement','conteneur-glb','pistes-glb'])
  vm.runInContext(fs.readFileSync(path.join(racine,'studio',f+'.js'),'utf8'),ctx);
const objet=()=>({cles:[]}),rad=Math.PI/180;
const produit=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),unite=q=>q.map(v=>v/Math.hypot(...q));
function qGLB(r){
  const [x,y,z]=r.map(v=>v*rad/2);
  const sx=Math.sin(x),sy=Math.sin(y),sz=Math.sin(z),cx=Math.cos(x),cy=Math.cos(y),cz=Math.cos(z);
  return [sx*cy*cz-cx*sy*sz,cx*cy*sz-sx*sy*cz,-cx*sy*cz-sx*cy*sz,cx*cy*cz+sx*sy*sz];
}
function orient(a,b){return 2*Math.acos(Math.min(1,Math.abs(produit(unite(a),unite(b)))))/rad}
function slerp(a,b,u){
  a=unite(a);b=unite(b);
  if(produit(a,b)<0)b=b.map(v=>-v);
  const d=Math.acos(Math.min(1,produit(a,b)));
  if(d<1e-7)return a;
  return a.map((v,i)=>(Math.sin((1-u)*d)*v+Math.sin(u*d)*b[i])/Math.sin(d));
}
function animation(path,temps,valeurs,noeud={}){
  const doc={nodes:[noeud],animations:[{channels:[{sampler:0,target:{node:0,path}}],samplers:[{input:0,output:1}]}]};
  const donnees=[temps,valeurs.flat()].map(v=>Float32Array.from(v));
  return {doc,acces:i=>donnees[i]};
}
function appliquer(f){return ctx.lirePosesGLB(f,[objet()])[0]}
const identite=[0,0,0,1];
const source=Object.freeze({nodes:[{rotation:qGLB([23,-90,78]),translation:[1,2,-3],scale:[2,3,4]},
  {matrix:Array(16).fill(0)}]});
const entrees=[Object.freeze(objet()),null], poses=ctx.lirePosesGLB({doc:source},entrees);
assert.deepEqual(Array.from(poses[0].p),[1000,3000,2000]);assert.deepEqual(Array.from(poses[0].s),[2,4,3]);
assert(orient(qGLB(poses[0].r),source.nodes[0].rotation)<1e-5);assert.equal(poses[1],null);
assert.deepEqual(entrees,[{cles:[]},null]);
for(const noeud of [{matrix:[]},{translation:[Infinity,0,0]},{scale:[1,0,1]},{rotation:[0,0,0,2]},{rotation:null}])
  assert.throws(()=>ctx.lirePosesGLB({doc:{nodes:[noeud]}},[objet()]),/Pose GLB/);

for(const angles of [[[40,70,30],[40,90,30],[40,110,30]],[[0,0,0],[90,65,123]],
  [[10,-89,20],[10,-90,20],[10,-95,20]],[[0,0,0],[0,0,120],[0,0,240],[0,0,360],[0,0,480]]]){
  const qs=angles.map(qGLB);
  qs[1]=qs[1].map(v=>-v);
  const f=animation('rotation',qs.map((_,i)=>i),qs), o=appliquer(f);
  ctx.verifierMouvement(o);
  for(let i=1;i<qs.length;i++)for(let j=0;j<=32;j++){
    const u=j/32,e=orient(qGLB(ctx.evaluerCanaux(o,i-1+u).r),slerp(qs[i-1],qs[i],u));
    assert(e<=.1,'rotation hors tolérance '+e);
  }
  if(angles.length===5)assert(Math.abs(ctx.evaluerCanaux(o,4).r[2]-480)<1e-4);
}
const combine=animation('translation',[1,2],[[1,2,3],[-1,-2,-3]]);
combine.doc.animations[0].channels.push({sampler:1,target:{node:0,path:'scale'}});
combine.doc.animations[0].samplers.push({input:2,output:3});
const donnees=[combine.acces(0),combine.acces(1),Float32Array.of(0,4),Float32Array.of(1,2,3,3,4,5)];
combine.acces=i=>donnees[i];
const mixte=appliquer(combine);
assert.deepEqual(Array.from(ctx.evaluerCanaux(mixte,0).p),[1000,-3000,2000]);
assert.deepEqual(Array.from(ctx.evaluerCanaux(mixte,4).p),[-1000,3000,-2000]);
assert.deepEqual(Array.from(ctx.evaluerCanaux(mixte,2).s),[2,4,3]);
for(const changer of [f=>f.doc.animations.push({}),f=>f.doc.animations[0].samplers[0].interpolation='STEP',
  f=>f.doc.animations[0].channels[0].target.path='weights',f=>f.doc.animations[0].channels[0].target.node=1,
  f=>f.doc.animations[0].channels.push({...f.doc.animations[0].channels[0]})]){
  const f=animation('rotation',[0,1],[identite,identite]);changer(f);assert.throws(()=>appliquer(f),/Pose GLB/);
}
for(const t of [[1,1],[1,.5],[1,11],[1,NaN]])assert.throws(()=>appliquer(animation('rotation',t,[identite,identite])),/temps/);
assert.throws(()=>appliquer(animation('rotation',[0,1],[identite])),/clés/);
const zigzag=Array.from({length:350},(_,i)=>i%2);
assert.throws(()=>appliquer(animation('translation',zigzag.map((_,i)=>i/100),zigzag.map(x=>[x,0,0]))),/301/);

for(const nom of ['Orion','Balancier']){
  const f=ctx.lireConteneurGLB(fs.readFileSync(path.join(racine,'dist',nom+'.glb')));
  const objets=ctx.lirePosesGLB(f,f.doc.nodes.map(n=>n.mesh===undefined?null:objet()));
  let maxRotation=0,maxPosition=0,source=0,cles=0;
  for(const [i,o] of objets.entries())if(o){
    const n=f.doc.nodes[i];
    assert(orient(qGLB(o.r),n.rotation??identite)<1e-5);
    const [x,y,z]=n.translation??[0,0,0];
    assert(Math.hypot(o.p[0]-1000*x,o.p[1]+1000*z,o.p[2]-1000*y)<1e-8);
    if(o.mouvement){ctx.verifierMouvement(o);ctx.instantsMouvement(o);
      for(const p of o.mouvement.actions[0].pistes){assert(p.cles.length<=301);cles+=p.cles.length;}
    }
  }
  const a=f.doc.animations[0];
  for(const c of a.channels){
    const {input,output}=a.samplers[c.sampler],{path,node}=c.target, n=path==='rotation'?4:3;
    const temps=f.acces(input,'SCALAR',[5126]),brut=f.acces(output,'VEC'+n,[5126]),o=objets[node];
    const valeur=i=>Array.from(brut.subarray(n*i,n*(i+1)));
    source+=temps.length;
    for(let i=1;i<temps.length;i++)for(const u of [0,.5,1]){
      const attendu=valeur(i-1),suivant=valeur(i),p=ctx.evaluerCanaux(o,(1-u)*temps[i-1]+u*temps[i]);
      if(path==='rotation')maxRotation=Math.max(maxRotation,orient(qGLB(p.r),slerp(attendu,suivant,u)));
      else{
        assert.equal(path,'translation');
        const [x,y,z]=attendu.map((v,k)=>(1-u)*v+u*suivant[k]);
        maxPosition=Math.max(maxPosition,Math.hypot(p.p[0]-1000*x,p.p[1]+1000*z,p.p[2]-1000*y));
      }
    }
  }
  assert(maxRotation<.1&&maxPosition<=.018);
  console.log(nom+' : '+source+' clés vectorielles source, '+cles+' clés scalaires Galbe, écart maximal aux clés et milieux '+maxRotation.toPrecision(4)+'°, '+maxPosition.toPrecision(4)+' mm.');
}
