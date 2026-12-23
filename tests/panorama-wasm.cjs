const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const binaire=process.argv[2]||__dirname+'/../dist/galbe';
const wasm=fs.readFileSync(process.env.GALBE_WASM||__dirname+'/../dist/galbe.wasm');
const js=fs.readFileSync(__dirname+'/../portable/moteur.js','utf8').replace('/*WASM*/',wasm.toString('base64'));
const {panoramaRattle,moteurGalbe}=vm.runInThisContext('(()=>{'+js+'\nreturn {panoramaRattle,moteurGalbe}})()');
const m=moteurGalbe();
assert.equal(m.panorama_preparer(4194305),0);
assert.equal(m.panorama_decoder(),0);
for(const largeur of [8,126,1024]){
  const hauteur=largeur/2;
  const entete=Buffer.from('#?RGBE\r\nFORMAT=32-bit_rle_rgbe\r\n\r\n-Y '+hauteur+' +X '+largeur+'\r\n');
  const ligne=Buffer.alloc(4*largeur);
  for(let x=0;x<largeur;x++)ligne.set([128+x%128,77,2,x%145],4*x);
  const input=Buffer.concat([entete,...Array(hauteur).fill(ligne)]);
  const {pixels,largeur:w,hauteur:h}=panoramaRattle(input);
  assert.equal(w,largeur);assert.equal(h,hauteur);
  const ref=execFileSync(binaire,['panorama'],{input,maxBuffer:8*1024*1024});
  assert.equal(ref.readUInt32LE(0),w);assert.equal(ref.readUInt32LE(4),h);
  assert(Buffer.from(pixels.buffer).equals(ref.subarray(8)));
  assert.throws(()=>panoramaRattle(input.subarray(1)));
  assert.throws(()=>panoramaRattle(input.subarray(0,-1)));
  assert.deepEqual(panoramaRattle(input).pixels,pixels);
}
console.log('Panoramas 8, 126 et 1024 px, CLI et WebAssembly identiques après refus.');
