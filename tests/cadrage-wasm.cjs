'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const binaire=process.argv[2]||__dirname+'/../dist/galbe';
const wasm=fs.readFileSync(process.env.GALBE_WASM||__dirname+'/../dist/galbe.wasm');
const js=fs.readFileSync(__dirname+'/../portable/moteur.js','utf8').replace('/*WASM*/',wasm.toString('base64'));
const creer=vm.runInThisContext('(()=>{'+js+'\nreturn cadrageRattle})()');

const nuage=Array.from({length:6157},(_,i)=>[i%71-35,40*Math.sin(i/23),(i%313-60)/3]);
nuage[4096]=[-105,20,-28];
nuage[6156]=[27,83,4];
const sx=.205,sy=.162;
const input=nuage.map(p=>p.join(' ')).join('\n');
const brut=execFileSync(binaire,['stats','cadrage',String(sx),String(sy)],{input,encoding:'utf8'});
const natif=JSON.parse(brut);
const points=Float64Array.from(nuage.flat());
for(const taille of [1,2047,2048,2049,nuage.length]){
  const cadre=creer(sx,sy);
  for(let i=0;i<points.length;i+=3*taille)cadre.ajouter(points.subarray(i,i+3*taille));
  const second=creer(1,.5);
  second.ajouter(Float64Array.of(-1,-1,50,1,1,50));
  assert.deepEqual(second.finir(),[0,0,-48]);
  assert.deepEqual(cadre.finir(),natif);
}
const [dx,dy,recul]=natif;
const possible=r=>{
  let gauche=-Infinity,droite=Infinity,bas=-Infinity,haut=Infinity;
  for(const [x,y,z] of nuage){
    if(z+r<.01)return false;
    gauche=Math.max(gauche,x-(z+r)*sx);droite=Math.min(droite,x+(z+r)*sx);
    bas=Math.max(bas,y-(z+r)*sy);haut=Math.min(haut,y+(z+r)*sy);
  }
  return gauche<=droite&&bas<=haut;
};
for(const [x,y,z] of nuage){
  assert(Math.abs(x-dx)<=(z+recul)*sx+1e-10);
  assert(Math.abs(y-dy)<=(z+recul)*sy+1e-10);
}
assert(possible(recul+1e-8)&&!possible(recul-1e-8));
for(const [a,b] of [[0,1],[1,-1],[NaN,1],[1,Infinity],[1001,1]])
  assert.throws(()=>creer(a,b));
const vide=creer(1,1);
assert.throws(()=>vide.finir());
for(const p of [[],[1,2],[Infinity,0,1],[1e10,0,1],[1,NaN,1]])assert.throws(()=>vide.ajouter(Float64Array.from(p)));
assert.throws(()=>execFileSync(binaire,['stats','cadrage','1','1'],{input:'0 1 2\n0 3',stdio:'pipe'}),e=>e.status>0&&!e.stdout.length);
console.log('Cadrage natif et Wasm identiques sur 6 157 points, optimum, découpage et refus vérifiés.');
