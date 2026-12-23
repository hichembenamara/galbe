'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const binaire=process.argv[2]||__dirname+'/../dist/galbe';
const wasm=fs.readFileSync(process.env.GALBE_WASM||__dirname+'/../dist/galbe.wasm');
const js=fs.readFileSync(__dirname+'/../portable/moteur.js','utf8').replace('/*WASM*/',wasm.toString('base64'));
const filtrer=vm.runInThisContext('(()=>{'+js+'\nreturn debruiterRattle})()');
function essai(w,h){
  const n=w*h,p={meta:{largeur:w,hauteur:h,echantillons:4,matieres:[{},{emissive:true}]},
    normale:new Float32Array(3*n),matiere:new Uint16Array(n).fill(1),profondeur:new Float32Array(n).fill(5),couverture:new Float64Array(n).fill(4)};
  const a=new Float32Array(n*4),b=a.slice(),lignes=[];
  p.couverture[1]=3;p.matiere[3]=2;
  for(let i=0;i<n;i++){
    p.normale[3*i+2]=1;
    const r=(i*17%23)/8;
    a.set([r,0,1,1],4*i);
    lignes.push([r,0,1,0,0,1,5,i===1||i===3?0:1].join(' '));
  }
  filtrer(p,a,b,1);
  assert.notDeepEqual(a,b);
  assert.equal(a.reduce((s,x)=>s+x),b.reduce((s,x)=>s+x));
  for(let i=0;i<n;i++){
    let somme=a[4*i];
    for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++){
      const k=i+y*w+x;
      if(k<0||k>=n||Math.abs(i%w-k%w)>1||[i,k].some(j=>j===1||j===3))continue;
      somme+=(a[4*k]-a[4*i])/(x*y?16:8);
    }
    assert.equal(b[4*i],somme);
  }
  if(w<=32&&h<=32){
    const brut=execFileSync(binaire,['stats','filtre',String(w),String(h),'1'],{input:lignes.join('\n'),encoding:'utf8'});
    assert.deepEqual(brut.trim().split(/\s+/).map(Math.fround),[...b].filter((_,j)=>j%4!==3));
  }
  assert.throws(()=>filtrer(p,a,b,0));
  p.normale[0]=NaN;
  assert.throws(()=>filtrer(p,a,b,1));
}
essai(32,32);essai(91,67);
console.log('Filtre natif et Wasm, énergie, frontières de tuiles et refus OK.');
