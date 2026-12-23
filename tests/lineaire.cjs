'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['rendu','filtre-hdr','panorama','lumiere','composition'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});

const w=18,h=12,n=w*h,centre=w*(h/2)+w/2;
const camera={w,h,rayon:(x,y)=>({origine:[x-w/2,y-h/2,24],direction:[0,0,-1]})};
const soleil={type:'soleil',rgb:[255,255,255],intensite:10000,position:[1,0,1],cible:[0,0,0]};
const ciel={rgb:[255,255,255],intensite:1,sol:false,hdr:'constant'};
const sol={...ciel,sol:true};
const rgbCiel=[2,4,8];
// Le filtre et le traceur reçoivent un panorama déjà décodé de radiance connue.
for(const e of [ciel,sol])cartesHDR.set(e,{source:e.hdr,largeur:8,hauteur:4,pixels:Float32Array.from(Array(32).fill(rgbCiel).flat())});

const couche=(z,rgb,opacite=1)=>({z,rgb,opacite});
function plaques(couches){
  const pos=[],faces=[],indices=[];
  couches.forEach(({z},i)=>{
    const a=4*i,r=2.3;
    pos.push(-r,-r,z,r,-r,z,r,r,z,-r,r,z);
    faces.push(a,a+1,a+2,a,a+2,a+3);
    indices.push(i,i);
  });
  return {...preparer(Float64Array.from(pos),Uint32Array.from(faces),true),
    palette:couches.map(({rgb,opacite},i)=>({id:i+1,rgb,opacite,rough:.8,metal:0})),indices};
}
function options(opt){return {plateau:{lumieres:[soleil],environnement:ciel},background:'studio',x0:0,y0:0,samples:4,...opt};}
function capturer(mesh,opt={},bandes=[h],plans=['premierHDR','fondHDR'],cam=camera){
  const o=options(opt);
  const p={meta:{largeur:w,hauteur:h,vue:'dessus',echantillons:o.samples,transparent:o.background==='transparent'},
    premier:new Float64Array(3*n),fond:new Float64Array(3*n),profondeur:new Float32Array(n),
    normale:new Float32Array(3*n),couverture:new Float64Array(n),objet:new Uint32Array(n),matiere:new Uint16Array(n)};
  for(const plan of plans)p[plan]=new Float32Array(3*n).fill(NaN);
  const rendre=creerRendu(mesh,cam,{...o,passes:p});
  let debut=0;
  for(const fin of bandes){rendre(debut,fin);debut=fin;}
  return p;
}
function voisin(valeur,attendu){assert(Math.abs(valeur-attendu)<1e-5*Math.max(1,Math.abs(attendu)),valeur+' / '+attendu);}
const avant=couche(14,[250,20,50]),arriere=couche(1,[10,35,230]);
const scene=plaques([{...avant,opacite:.5},{...arriere,opacite:.25}]);
for(const samples of [1,4,12]){
  const opts={samples},p=capturer(scene,opts);
  assert.deepEqual(capturer(scene,opts,[3,7,h]),p);
  const {premierHDR,fondHDR,...standard}=p;
  assert.deepEqual(capturer(scene,opts,[h],[]),standard);
  assert.deepEqual(composerPasses(p),creerRendu(scene,camera,options(opts))(0,h));
  assert.deepEqual(capturer(scene,{samples,exposure:-2}).premierHDR,premierHDR);
  assert.deepEqual(capturer(scene,{samples,exposure:2}).fondHDR,fondHDR);
  assert(premierHDR.every(Number.isFinite)&&fondHDR.every(Number.isFinite));
  assert.equal(p.couverture[centre],.625*samples);
  const a=capturer(plaques([avant]),opts),b=capturer(plaques([arriere]),opts);
  for(let k=0;k<3;k++){
    const j=3*centre+k;
    assert.equal(a.fondHDR[j],0);
    assert.equal(premierHDR[k],0);
    voisin(fondHDR[k],samples*rgbCiel[k]);
    voisin(fondHDR[j],samples*.375*rgbCiel[k]);
    voisin(premierHDR[j],a.premierHDR[j]*.5+b.premierHDR[j]*.125);
  }
  assert(premierHDR[3*centre]/samples>1);
  if(samples>1){
    const bord=a.couverture.findIndex(c=>c>0&&c<samples);
    assert(bord>=0);
    for(let k=0;k<3;k++){
      voisin(a.premierHDR[3*bord+k],a.premierHDR[3*centre+k]*a.couverture[bord]/samples);
      voisin(a.fondHDR[3*bord+k],rgbCiel[k]*(samples-a.couverture[bord]));
    }
  }
}
for(const seul of ['premierHDR','fondHDR'])
  assert(capturer(scene,{},[h],[seul])[seul].every(Number.isNaN));
const valide=capturer(scene);
for(const invalide of [new Float64Array(3*n),new Float32Array(3*n-1)])
  assert.throws(()=>creerRendu(scene,camera,options({passes:{...valide,premierHDR:invalide}})),/Plan HDR/);
assert(capturer(scene,{background:'transparent'}).fondHDR.every(v=>v===0));
const quasi=plaques(Array.from({length:8},(_,i)=>({...avant,z:i,opacite:.999})));
const pleine=capturer(quasi,{samples:12});
assert.equal(pleine.couverture[centre],12);
assert(pleine.fondHDR.subarray(3*centre,3*centre+3).every(v=>v===0));

const oblique={w,h,rayon:(x,y)=>({origine:[x-w/2-18,y-h/2,24],direction:[.6,0,-.8]})};
const plateau={lumieres:[soleil],environnement:sol},opts={plateau,solZ:0,samples:4};
const parSol=rgb=>capturer(plaques([couche(1,rgb)]),opts,[h],undefined,oblique);
const rouge=parSol([255,0,0]),noir=parSol([0,0,0]);
for(let k=0;k<3;k++)voisin(rouge.fondHDR[k]/opts.samples,.6*(rgbCiel[k]+10/Math.SQRT2));
assert(rouge.couverture.some((v,i)=>v===0&&rouge.fondHDR[3*i]>noir.fondHDR[3*i]+.01),'reflet rouge sur le sol hors silhouette');
assert.deepEqual(rouge,capturer(plaques([couche(1,[255,0,0])]),opts,[1,5,h],undefined,oblique));
console.log('Radiance HDR, transmission, ciel, sol et reflet, bandes et identité du rendu standard vérifiés.');
