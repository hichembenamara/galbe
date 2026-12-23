'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(__dirname+'/../studio/exr.cjs','utf8');
const encoder=vm.runInNewContext(source+'\nencoderEXR',{Buffer});
const pixels=Float32Array.of(0,0,0,0, 4,.5,.125,1, 1.5,.75,.0625,.5, .25,3,2,.25);
const b=encoder(2,2,pixels);
assert(Buffer.isBuffer(b));
assert.equal(b.readUInt32LE(0),20000630);
assert.equal(b.readUInt32LE(4),2);
let position=8;
function lireNom(){
  const fin=b.indexOf(0,position);
  assert(fin>=position);
  const nom=b.toString('ascii',position,fin);
  position=fin+1;
  return nom;
}
const attributs=new Map();
for(let nom=lireNom();nom;nom=lireNom()){
  const type=lireNom(),taille=b.readUInt32LE(position);
  position+=4;
  assert(position+taille<=b.length);
  assert(!attributs.has(nom));
  attributs.set(nom,{type,valeur:b.subarray(position,position+taille)});
  position+=taille;
}
function valeur(nom,type){
  assert.equal(attributs.get(nom)?.type,type);
  return attributs.get(nom).valeur;
}
const canaux=valeur('channels','chlist');
const noms=[];
let canal=0;
while(canaux[canal]){
  const fin=canaux.indexOf(0,canal);
  assert(fin>canal);
  noms.push(canaux.toString('ascii',canal,fin));
  assert.equal(canaux.readInt32LE(fin+1),2);
  assert.equal(canaux.readUInt32LE(fin+5),0);
  assert.equal(canaux.readInt32LE(fin+9),1);
  assert.equal(canaux.readInt32LE(fin+13),1);
  canal=fin+17;
}
assert.equal(canal+1,canaux.length);
assert.deepEqual(noms,['A','B','G','R']);
for(const nom of ['compression','lineOrder'])assert.deepEqual(valeur(nom,nom),Buffer.from([0]));
for(const nom of ['dataWindow','displayWindow']){
  const box=valeur(nom,'box2i');
  assert.equal(box.length,16);
  assert.deepEqual([0,4,8,12].map(i=>box.readInt32LE(i)),[0,0,1,1]);
}
assert.deepEqual(valeur('screenWindowCenter','v2f'),Buffer.alloc(8));
for(const nom of ['pixelAspectRatio','screenWindowWidth'])assert.equal(valeur(nom,'float').readFloatLE(),1);
const relus=new Float32Array(pixels.length);
let finLigne=position+16;
for(let y=0;y<2;y++){
  const debut=Number(b.readBigUInt64LE(position+8*y));
  assert.equal(debut,finLigne);
  assert.equal(b.readInt32LE(debut),y);
  const taille=b.readUInt32LE(debut+4);
  assert.equal(taille,32);
  finLigne=debut+8+taille;
  let p=debut+8;
  for(const nom of noms)for(let x=0;x<2;x++,p+=4)relus[4*(2*y+x)+'RGBA'.indexOf(nom)]=b.readFloatLE(p);
}
assert.equal(finLigne,b.length);
assert.deepEqual(relus,pixels);

for(const [w,h] of [[0,2],[2,0],[1.5,2],[2,2.1],[1601,2],[2,1201]])assert.throws(()=>encoder(w,h,pixels),/Dimensions/);
for(const invalide of [null,Array(16),new Float64Array(16),new Float32Array(15)])assert.throws(()=>encoder(2,2,invalide),/Tampon/);
for(const [index,v] of [[0,NaN],[1,-Infinity],[2,Infinity],[3,NaN],[3,-.25],[3,1.25]]){
  const copie=pixels.slice();
  copie[index]=v;
  assert.throws(()=>encoder(2,2,copie),/Valeur/);
}
console.log('OpenEXR vérifié sur quatre pixels HDR avec alpha nul, fractionnaire et opaque.');
