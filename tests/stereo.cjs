'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(__dirname+'/../studio/camera.js','utf8');
const {cameraPerspective,camerasStereo}=vm.runInThisContext(
  '(()=>{'+source+'\nreturn {cameraPerspective,camerasStereo}})()');
const w=381,h=217,entraxe=48,convergence=290,foyer=175;
const camera={nom:'Travelling',position:[0,-120,0],cible:[0,0,0],focale:42,capteur:32,roulis:0};
const f=w*camera.focale/camera.capteur;
const proche=(a,b)=>assert(Math.abs(a-b)<1e-8,`${a} au lieu de ${b}`);
const vecteur=(a,b)=>{assert.equal(a.length,b.length);a.forEach((v,k)=>proche(v,b[k]))};
const dot=(a,b)=>a.reduce((s,n,k)=>s+n*b[k],0);
for(const position of [[0,-120,0],[-71,41,98],[0,0,100],[0,0,-100],[1e-10,0,-100]]){
  for(const roulis of [0,90,-32.5]){
    const pose={...camera,position,roulis},mono=cameraPerspective(w,h,pose);
    const {gauche,droite,decalagePx}=camerasStereo(w,h,pose,entraxe,convergence);
    proche(decalagePx,f*entraxe/(2*convergence));
    for(const z of [40,convergence,645]){
      const point=position.map((v,k)=>v-z*mono.avant[k]+31*mono.droite[k]-22*mono.haut[k]);
      const g=gauche.projeter(point),d=droite.projeter(point);
      proche(d[0]-g[0],f*entraxe*(1/convergence-1/z));
      proche(d[1],g[1]);proche(d[2],z);proche(g[2],z);
      if(z===convergence){vecteur(g,mono.projeter(point));vecteur(d,g)}
    }
    const zero=camerasStereo(w,h,pose,0,convergence);
    assert.equal(zero.decalagePx,0);
    for(const [nom,signe] of [['gauche',-1],['droite',1]]){
      const oeil=nom==='gauche'?gauche:droite;
      for(const axe of ['avant','droite','haut'])vecteur(oeil[axe],mono[axe]);
      for(const [x,y] of [[0,0],[w/2,h/2],[318.75,82.25]]){
        const r=oeil.rayon(x,y),ouvert=oeil.rayonOuvert(x,y,2,-1.5,foyer);
        vecteur(r.origine,position.map((v,k)=>v+signe*entraxe/2*mono.droite[k]));
        vecteur(ouvert.origine,r.origine.map((v,k)=>v+2*mono.droite[k]-1.5*mono.haut[k]));
        for(const rayon of [r,ouvert]){
          proche(Math.hypot(...rayon.direction),1);
          const t=-foyer/dot(rayon.direction,mono.avant);
          const impact=rayon.origine.map((v,k)=>v+t*rayon.direction[k]);
          vecteur(oeil.projeter(impact),[x,y,foyer]);
        }
        assert.deepEqual(zero[nom].rayon(x,y),mono.rayon(x,y));
        assert.deepEqual(zero[nom].rayonOuvert(x,y,2,-1.5,foyer),mono.rayonOuvert(x,y,2,-1.5,foyer));
      }
      assert.deepEqual(zero[nom].projeter(camera.cible),mono.projeter(camera.cible));
      assert.deepEqual(oeil.projeter(oeil.rayon(0,0).origine),[null,null,0]);
    }
  }
}
for(const mauvais of [-1,1e6+1,NaN,Infinity,'64',null,undefined]){
  assert.throws(()=>camerasStereo(w,h,camera,mauvais,convergence),/entraxe/i);
}
for(const mauvais of [0,.009,1e7+1,NaN,Infinity,'300',null,undefined]){
  assert.throws(()=>camerasStereo(w,h,camera,entraxe,mauvais),/convergence/i);
}
for(const distance of [.01,1e7]){
  assert.equal(camerasStereo(w,h,camera,1e6,distance).decalagePx,f*(5e5/distance));
}
assert.throws(()=>camerasStereo(0,h,camera,entraxe,convergence));
assert.throws(()=>camerasStereo(w,h,{...camera,cible:camera.position},entraxe,convergence));
assert.throws(()=>camerasStereo(1,h,{...camera,focale:1e308,capteur:1},1e6,.01),/plage/);
console.log('Paire stéréo vérifiée — disparité, convergence, roulis, pôles, iris et entraxe nul.');
