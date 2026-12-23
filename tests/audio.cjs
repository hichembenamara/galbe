'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../studio/audio.cjs'),'utf8');
const mixerAudio=vm.runInNewContext(source+'\n;mixerAudio',{Buffer});
const mix=(pistes,lire)=>mixerAudio(pistes,1,24,lire);
const canal=(pcm,i,c=0)=>pcm.readInt16LE(4*i+2*c);
const base={debut:0,duree:1/24,gain:1,attaque:0,relache:0};
const son={...base,onde:'sinus',frequence:1200};
const fichier={...base,source:'son.wav'};
function bloc(type,donnees){
  const b=Buffer.alloc(8+donnees.length+(donnees.length%2));
  b.write(type,0,4);b.writeUInt32LE(donnees.length,4);donnees.copy(b,8);
  return b;
}
function riff(blocs){
  const b=Buffer.concat([Buffer.from('RIFF0000WAVE'),...blocs]);
  b.writeUInt32LE(b.length-8,4);
  return b;
}
function format(canaux){
  const b=Buffer.alloc(16);
  b.writeUInt16LE(1);b.writeUInt16LE(canaux,2);b.writeUInt32LE(48000,4);
  b.writeUInt32LE(canaux*96000,8);b.writeUInt16LE(canaux*2,12);b.writeUInt16LE(16,14);
  return bloc('fmt ',b);
}
function ondeWav(canaux){
  const donnees=Buffer.alloc(2010*2*canaux);
  for(let i=0;i<2010;i++){
    donnees.writeInt16LE(120+i,2*i*canaux);
    if(canaux===2)donnees.writeInt16LE(-220-i,4*i+2);
  }
  return riff([format(canaux),bloc('JUNK',Buffer.from([1,2,3])),bloc('data',donnees)]);
}

const vide=mixerAudio([],3,25);
assert.equal(vide.crete,0);assert.deepEqual(vide.pcm,Buffer.alloc(3*1920*4));
const sinus=mix([son]);
assert.equal(sinus.pcm.length,8000);assert.equal(sinus.crete,1);
for(const [i,attendu] of [[0,0],[10,32767],[20,0],[30,-32768],[40,0]])
  assert.equal(canal(sinus.pcm,i),attendu);
const triangle=mix([{...son,onde:'triangle'}]).pcm;
assert.equal(canal(triangle,5),16384);assert.equal(canal(triangle,30),-32768);
const glissando=mix([{...son,finHz:4800}]).pcm;
const j=400,phase=(j*1200+j*(j-1)/2*3600/1999)/48000;
assert(Math.abs(canal(glissando,j)-Math.round(32768*Math.sin(2*Math.PI*phase)))<=1);
const bruit={...son,onde:'bruit',pan:-1,debut:.01,duree:.005,attaque:.001,relache:.001};
const bruits=mix([bruit]);
assert.deepEqual(mix([bruit]).pcm,bruits.pcm);
assert(bruits.crete>.4&&bruits.crete<=1);
for(let i=0;i<2000;i++){
  assert.equal(canal(bruits.pcm,i,1),0);
  if(i<=480||i>=719)assert.equal(canal(bruits.pcm,i),0);
  if(i===481||i===718)assert(Math.abs(canal(bruits.pcm,i))<=683);
}
const stereo=ondeWav(2),mono=ondeWav(1);
const imported=mix([{...fichier,decalage:10/48000}],nom=>{assert.equal(nom,'son.wav');return stereo});
assert.equal(canal(imported.pcm,0),130);assert.equal(canal(imported.pcm,1999,1),-2229);
assert.equal(imported.crete,2229/32768);
const monoPan=mix([{...fichier,gain:.5,pan:.5}],()=>mono);
assert.equal(canal(monoPan.pcm,0),30);assert.equal(canal(monoPan.pcm,0,1),60);
const fondue=mix([{debut:0,duree:.01,gain:1,source:'son.wav'}],()=>mono);
assert.equal(canal(fondue.pcm,0),0);assert.equal(canal(fondue.pcm,120),120);
assert.equal(canal(fondue.pcm,479),0);
const ecrete=mix([son,son]);
assert.equal(canal(ecrete.pcm,5),32767);assert.equal(canal(ecrete.pcm,25),-32768);

for(const [images,fps] of [[0,24],[121,24],[1,0],[1,29],[1,1.5],[1,64]])
  assert.throws(()=>mixerAudio([],images,fps),/Cadence/);
for(const piste of [null,{},[],{...son,gain:null},{...son,gain:2},{...son,finHz:Infinity},
  {...son,onde:'scie'},{...son,effet:1},{...son,duree:0},{...son,duree:1},{...son,debut:-1},
  {...son,debut:.01},{...son,pan:1.1},{...son,attaque:-1},{...son,relache:9},{...son,frequence:0},
  {...son,source:'son.wav'},{...son,decalage:0},{...fichier,source:'../son.wav'},
  {...fichier,source:'C:\\son.wav'},{...fichier,decalage:11/48000}])
  assert.throws(()=>mix([piste],()=>mono));
assert.throws(()=>mix(Array(33).fill(son)),/32 pistes/);
assert.throws(()=>mix([fichier]),/Lecture WAV/);

const data=bloc('data',Buffer.alloc(4000)),fmt=format(1);
for(const corrompu of [null,new Uint8Array(mono),Buffer.alloc(0),mono.subarray(0,-1),
  riff([data,fmt]),riff([fmt,fmt,data]),riff([fmt,data,data]),riff([fmt]),riff([fmt,bloc('data',Buffer.alloc(3))]),
  riff([fmt,bloc('JUNK',Buffer.alloc(1)).subarray(0,-1)]),riff([fmt,data,Buffer.from([0])]),
  riff([fmt,...Array(1024).fill(bloc('JUNK',Buffer.alloc(0))),data])])
  assert.throws(()=>mix([fichier],()=>corrompu),/WAV/);
for(const [position,valeur] of [[0,0xd2],[8,0],[20,3],[22,3],[24,1],[28,1],[32,4],[34,8]]){
  const b=Buffer.from(mono);b[position]=valeur;
  assert.throws(()=>mix([fichier],()=>b),/WAV/);
}
console.log('Audio vérifié : synchronisation, synthèse, enveloppes, panoramique, écrêtage, WAV mono/stéréo et refus.');
