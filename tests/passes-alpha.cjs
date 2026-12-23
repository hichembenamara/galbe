'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {crc32}=require('node:zlib');
const source=nom=>fs.readFileSync(path.join(__dirname,'../studio',nom),'utf8');
const {creerPasses,encoderPasses,lirePasses,composerPasses}=vm.runInNewContext(
  source('passes.cjs')+'\n'+source('composition.js')+'\n;({creerPasses,encoderPasses,lirePasses,composerPasses})',
  {fs,Buffer,TextDecoder,crc32,Float64Array,Float32Array,Uint32Array,Uint16Array,Uint8Array});
const meta={largeur:33,hauteur:25,vue:'iso',temps:0,echantillons:1,transparent:true,galbeScene:12,revision:0,
  matieres:[{objet:7,indice:0,nom:'Plan',matiere:'Rouge'}]};
const repertoire=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-passes-alpha-'));
const fichier=path.join(repertoire,'test.galbepasses');
try{
  const p=creerPasses(meta),n=meta.largeur*meta.hauteur;
  assert(p.couverture instanceof Float64Array);
  assert.equal(p.couverture.byteOffset%8,0);
  // Deux plans à 50 % sur fond transparent, le rouge devant le bleu.
  p.couverture[0]=.75;p.premier.set([.5,0,.25]);
  p.objet[0]=7;p.matiere[0]=1;p.profondeur[0]=1;p.normale[2]=1;
  p.couverture[1]=.123456789012345;p.objet[1]=7;p.matiere[1]=1;p.profondeur[1]=1;p.normale[5]=1;
  const b=Buffer.from(encoderPasses(p)),debut=Math.ceil((16+b.readUInt32LE(12))/8)*8;
  assert.equal(b.readUInt32LE(8),2);
  assert.equal(b.length,debut+78*n+4);
  const position=debut+48*n;
  assert.equal(b.readDoubleLE(position+8),p.couverture[1]);
  fs.writeFileSync(fichier,b);
  const q=lirePasses(fichier);
  assert.deepEqual(encoderPasses(q),b);
  assert.deepEqual(encoderPasses({...q,couverture:new Float64Array(q.couverture)}),b);
  assert.deepEqual(q.couverture,p.couverture);
  const pixel=options=>Array.from(composerPasses(q,options).subarray(0,4));
  assert.deepEqual(pixel(),[213,0,156,191]);
  assert.deepEqual(pixel({passe:'alpha'}),[191,191,191,255]);
  assert.deepEqual(pixel({fond:[0,255,0]}),[188,137,137,255]);
  q.meta.transparent=false;q.fond[1]=.25;
  assert.deepEqual(pixel(),[188,137,137,255]);
  assert.deepEqual(pixel({passe:'fond'}),[0,255,0,64]);

  for(const [offset,methode,valeur,raison] of [
    [8,'writeUInt32LE',1,/En-tête/],[8,'writeUInt32LE',3,/En-tête/],
    ...[NaN,Infinity,-.25,1.25,0].map(v=>[position,'writeDoubleLE',v,/Couverture/]),
    [position+16,'writeDoubleLE',.01,/Couverture/],
    [debut+56*n,'writeFloatLE',0,/Impact/],[debut+60*n+8,'writeFloatLE',0,/Impact/],
    [debut+72*n,'writeUInt32LE',8,/Impact/],[debut+76*n,'writeUInt16LE',0,/Impact/]
  ]){
    const copie=Buffer.from(b);copie[methode](valeur,offset);
    copie.writeUInt32LE(crc32(copie.subarray(0,-4)),copie.length-4);
    fs.writeFileSync(fichier,copie);
    assert.throws(()=>lirePasses(fichier),raison);
  }
  fs.writeFileSync(fichier,b.subarray(0,-1));assert.throws(()=>lirePasses(fichier),/Taille/);
  const casse=Buffer.from(b);casse[position]^=1;fs.writeFileSync(fichier,casse);
  assert.throws(()=>lirePasses(fichier),/Intégrité/);
  assert.throws(()=>encoderPasses({...p,couverture:new Uint8Array(n)}),/Plan/);
  for(const N of [4,12]){
    const sansCentre=creerPasses({...meta,echantillons:N});
    sansCentre.couverture.set([N-1,N-1.25]);
    encoderPasses(sansCentre);
    sansCentre.couverture[0]=N-.75;
    assert.throws(()=>encoderPasses(sansCentre),/Couverture/);
  }
  console.log('Passes v2 : couverture fractionnaire, alpha droit, fond, alignement, intégrité et impacts vérifiés.');
}finally{fs.rmSync(repertoire,{recursive:true,force:true})}
