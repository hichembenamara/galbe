'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['rendu','camera','plateau','modificateurs','animation','uv','scene','visibilite','cadrage'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});

// Doublure du pont par dichotomie sur les intersections des intervalles autorisés.
let lots=0;
global.cadrageRattle=function(sx,sy){
  const points=[];
  function intervalles(r){
    let xmin=-Infinity,xmax=Infinity,ymin=-Infinity,ymax=Infinity;
    for(const [x,y,z] of points){
      const d=z+r;
      if(d<.01)return null;
      xmin=Math.max(xmin,x-sx*d);xmax=Math.min(xmax,x+sx*d);
      ymin=Math.max(ymin,y-sy*d);ymax=Math.min(ymax,y+sy*d);
    }
    return xmin<=xmax&&ymin<=ymax?[(xmin+xmax)/2,(ymin+ymax)/2,r]:null;
  }
  return {
    ajouter(p){
      assert(p instanceof Float64Array&&p.length>=3&&p.length<=900000&&p.length%3===0);
      lots++;
      for(let i=0;i<p.length;i+=3)points.push([p[i],p[i+1],p[i+2]]);
    },
    finir(){
      let bas=-1e9,haut=1e9;
      for(let i=0;i<100;i++){
        const milieu=(bas+haut)/2;
        if(intervalles(milieu))haut=milieu;else bas=milieu;
      }
      return intervalles(haut);
    }
  };
};
const camera={nom:'Travelling',position:[40,-90,70],cible:[1,5,4],roulis:31,focale:46,capteur:36};
const parent={...objetScene(1,'Parent',primitiveScene('cube')),visible:false,cles:[0,1].map(t=>({
  t,p:[70*t,8,4],r:[30*t,15,12],s:[1,1,1]}))};
const enfant={...objetScene(2,'Enfant',primitiveScene('cube')),parent:1,p:[19,-3,-5]};
const tiers={...objetScene(3,'Tiers',primitiveScene('plan')),p:[3,7,30]};
const vue={t:.25,az:0,el:0,zoom:1,mid:[0,0,0],diam:40,pan:[0,0],soleil:0,fond:'studio',largeur:512};
const objets=[parent,enfant,tiers],scene={galbeScene:versionScene(objets,4,{camera}),prochainObjet:4,
  actif:2,objets,vue,plateau:{camera}};
const source=structuredClone(scene),base={action:'cadrerCamera',largeur:129,margePx:8};
const req={...base,temps:[0,.5,1],objets:[3,2]};
let cout=0;
const {camera:pose,rapport}=cadrerCamera(scene,req,n=>cout+=n);
assert.deepEqual(scene,source);
assert.deepEqual(rapport.camera,pose);
assert.equal(lots,6);
assert.equal(cout,req.temps.length*2*objets.reduce((n,o)=>n+(o.base.pos.length+o.base.faces.length)/3,0));
assert.deepEqual(rapport.temps,req.temps);
assert.deepEqual(rapport.objets,[3,2]);
const points=req.temps.flatMap(t=>evaluerScene(scene,t).flatMap(({pos})=>
  Array.from({length:pos.length/3},(_,i)=>Array.from(pos.subarray(3*i,3*i+3)))));
assert.equal(rapport.sommets,points.length);
const pres=(a,b,eps=1e-8)=>assert(Math.abs(a-b)<eps,a+' ≠ '+b);
const {largeur:w,hauteur:h}=rapport,f=w*camera.focale/camera.capteur;
assert.equal(h,97);
const avant=cameraPerspective(w,h,camera),apres=cameraPerspective(w,h,pose);
for(const k of ['roulis','focale','capteur','nom'])assert.equal(pose[k],camera[k]);
for(let i=0;i<3;i++)pres(pose.position[i]-pose.cible[i],camera.position[i]-camera.cible[i]);
// Oracle analytique indépendant par paires de points, reconstruites depuis leurs projections écran.
const sx=(w/2-req.margePx-.01)/f,sy=(h/2-req.margePx-.01)/f;
const locaux=points.map(p=>{
  const [u,v,z]=avant.projeter(p);
  return [(u-w/2)*z/f,(h/2-v)*z/f,z];
});
let recul=-Infinity;
for(const a of locaux){
  recul=Math.max(recul,.01-a[2]);
  for(const b of locaux)for(const [k,s] of [[0,sx],[1,sy]])
    recul=Math.max(recul,((a[k]-b[k])/s-a[2]-b[2])/2);
}
pres(rapport.reculMm,recul);
const delta=pose.position.map((x,i)=>x-camera.position[i]);
for(const [k,s,axe] of [[0,sx,avant.droite],[1,sy,avant.haut]]){
  const gauche=Math.max(...locaux.map(p=>p[k]-s*(p[2]+recul)));
  const droite=Math.min(...locaux.map(p=>p[k]+s*(p[2]+recul)));
  pres(delta.reduce((v,x,i)=>v+x*axe[i],0),(gauche+droite)/2);
}
let marge=Infinity;
for(const p of points){
  const [x,y,z]=apres.projeter(p);
  assert(z>=.01-1e-9);
  marge=Math.min(marge,x,w-x,y,h-y);
}
pres(rapport.margeObtenuePx,marge);
pres(marge,req.margePx+.01);
const auto=cadrerCamera(scene,{action:'cadrerCamera',largeur:129});
assert.deepEqual(auto.rapport.objets,[2,3]);assert.deepEqual(auto.rapport.temps,[.25]);assert.equal(auto.rapport.margePx,0);
const fixe=cadrerCamera({...scene,vue:undefined},{...base,objets:[2]});
assert.deepEqual(fixe.rapport.temps,[0]);assert.deepEqual(fixe.rapport.objets,[2]);assert(fixe.rapport.reculMm<0);
const inverse={...scene,plateau:{camera:{...camera,position:[0,0,-10],cible:[0,0,-11]}}};
assert(cadrerCamera(inverse,{...base,temps:0}).rapport.reculMm>0);
for(const options of [{extra:0},{action:'autre'},{largeur:undefined},{largeur:15},{largeur:4097},{largeur:16.5},
  {margePx:-.1},{margePx:NaN},{margePx:null},{margePx:h/2-.01},{temps:null},{temps:[]},{temps:[0,0]},
  {temps:[1,.5]},{temps:-.1},{temps:10.1},{temps:Array(62).fill(0)},{temps:[NaN]},{objets:[]},{objets:null},
  {objets:2},{objets:[1]},{objets:[2,2]},{objets:[99]},{objets:['2']},{objets:Array(65).fill(2)}])
  assert.throws(()=>cadrerCamera(scene,{...base,...options}));
assert.throws(()=>cadrerCamera({...scene,plateau:{}},base),/Caméra/);
assert.throws(()=>cadrerCamera({...scene,objets:objets.map(o=>({...o,visible:false}))},base),/visibles/);
assert.throws(()=>cadrerCamera(scene,base,()=>{throw Error('budget global atteint')}),/budget global/);
const lourd=objetScene(2,'Dense',primitiveScene('tore',128));
const dense={...scene,objets:[lourd,{...lourd,id:3,visible:false},{...lourd,id:1,visible:false}]};
assert.throws(()=>cadrerCamera(dense,{...base,temps:Array.from({length:61},(_,i)=>i/6)}),/Budget de cadrage/);
const pont=global.cadrageRattle;
global.cadrageRattle=()=>({ajouter(){},finir:()=>[10000,0,0]});
assert.throws(()=>cadrerCamera(scene,base),/Marge/);
global.cadrageRattle=()=>({ajouter(){},finir:()=>[0,0,-1000]});
assert.throws(()=>cadrerCamera(scene,base),/Profondeur/);
global.cadrageRattle=pont;
assert.deepEqual(scene,source);
console.log('Cadrage automatique OK — optimum indépendant, animation et parent caché, sélection, budget et garde de reprojection.');
