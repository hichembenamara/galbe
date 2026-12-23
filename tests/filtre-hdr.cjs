'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/filtre-hdr.js','utf8'),{filename:'filtre-hdr.js'});

const pi=Math.PI;
function panorama(w,couleur){
  const h=w/2,rgb=new Float32Array(3*w*h);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const theta=pi*(j+.5)/h,phi=2*pi*((i+.5)/w-.5);
    rgb.set(couleur(Math.sin(theta)*Math.cos(phi),Math.sin(theta)*Math.sin(phi),Math.cos(theta),i,j),3*(w*j+i));
  }
  return rgb;
}
function verifier(recu,voulu,marge=1e-6){
  for(let k=0;k<3;k++)assert(Math.abs(recu[k]-voulu[k])<=marge,`canal ${k} : ${recu[k]} contre ${voulu[k]}`);
}
const out=new Float64Array(3);
const lire=(f,dir,r)=>{f.lire(...dir,r,out);return Array.from(out);};
const diffus=(f,dir)=>{f.diffus(...dir,out);return Array.from(out);};
const orientations=[[1,0,0],[0,1,0],[0,0,-1]];
for(const w of [8,14,30,1024]){
  const couleur=[65536,1.375,.0002];
  const rgb=panorama(w,()=>couleur),f=filtrerHDR(w,w/2,rgb);
  assert.deepEqual(Object.keys(f).sort(),['diffus','lire','octets']);
  assert(f.octets>rgb.byteLength&&f.octets<10*1024*1024);
  rgb.fill(0); // Le décodeur peut réutiliser sa mémoire.
  for(const dir of orientations){
    for(const r of [0,.03,.35,.77,1])verifier(lire(f,dir,r),couleur);
    verifier(diffus(f,dir),couleur);
  }
}

// Trois taches de canaux distincts centrées sur +X, +Y et le pôle sud.
const taille=64;
const pixels=panorama(taille,(x,y,z)=>[x>.98?30:0,y>.98?20:0,z<-.98?10:0]);
const taches=filtrerHDR(taille,taille/2,pixels);
for(const [k,dir] of orientations.entries()){
  const net=lire(taches,dir,0),moyenne=lire(taches,dir,1);
  verifier(net,[0,1,2].map(c=>c===k?30-10*k:0));
  const large=lire(taches,dir,.55);
  assert(large[k]<net[k]&&large[k]>moyenne[k]);
  verifier(moyenne,lire(taches,[-1,0,0],1));
  assert(diffus(taches,dir)[k]>2*moyenne[k]);
  assert.equal(diffus(taches,dir.map(v=>-v))[k],0);
}

// Pour L = 1 + z, l'irradiance divisée par pi vaut 1 + (2/3) nz.
const gradient=filtrerHDR(64,32,panorama(64,(x,y,z)=>[1+z,2+2*x,3-3*y]));
for(const [x,y,z] of [[0,0,1],[0,0,-1],[1,0,0],[0,1,0],[.6,0,.8]]){
  verifier(diffus(gradient,[x,y,z]),[1+2*z/3,2+4*x/3,3-2*y],.02);
}

// Le raccord mélange à parts égales les deux colonnes et reste continu à chaque rugosité.
const w=18,h=w/2,registre=panorama(w,(x,y,z,i,j)=>[i===0?2:i===w-1?6:0,j,5]);
const raccord=filtrerHDR(w,h,registre),delta=1e-9;
verifier(lire(raccord,[-1,0,0],0),[4,4,5]);
for(const r of [0,.2,.6,1])verifier(lire(raccord,[-1,delta,0],r),lire(raccord,[-1,-delta,0],r));
verifier(diffus(raccord,[-1,delta,0]),diffus(raccord,[-1,-delta,0]));

// Un texel polaire sur une largeur non puissance de deux : sa moyenne dépend de son angle solide.
for(const [w,i,j] of [[10,9,0],[30,12,6],[78,0,38]]){
  const h=w/2,rgb=new Float32Array(3*w*h);
  rgb.set([10,15,20],3*(w*j+i));
  const f=filtrerHDR(w,h,rgb);
  const fraction=(Math.cos(pi*j/h)-Math.cos(pi*(j+1)/h))/(2*w);
  verifier(lire(f,[1,0,0],1),[10,15,20].map(v=>v*fraction),1e-7);
}
console.log('Filtrage HDR linéaire, orientation, raccord, diffusion, aire sphérique et mémoire OK');
