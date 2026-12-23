const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=['rendu','elements','ecrire-ply'].map(n=>fs.readFileSync(__dirname+'/../studio/'+n+'.js','utf8')).join('\n');
const ecrire=vm.runInThisContext('(()=>{'+source+'\nreturn ecrirePLY})()');

function ouvrir(objets){
  const octets=ecrire(objets);
  assert(octets instanceof Uint8Array);
  const b=Buffer.from(octets),fin='end_header\n',p=b.indexOf(fin)+fin.length;
  assert(p>=fin.length);
  const h=b.toString('ascii',0,p).split('\n'),nv=Number(h[3].split(' ')[2]),nf=Number(h[10].split(' ')[2]);
  assert.deepEqual(h,['ply','format binary_little_endian 1.0','comment Galbe - mm, Z haut','element vertex '+nv,
    'property double x','property double y','property double z','property uchar red','property uchar green',
    'property uchar blue','element face '+nf,'property list uchar int vertex_indices','end_header','']);
  assert.equal(b.length,p+27*nv+13*nf);
  return {nv,nf,position:i=>[0,8,16].map(k=>b.readDoubleLE(p+27*i+k)),
    couleur:i=>[...b.subarray(p+27*i+24,p+27*i+27)],face:i=>{
      const j=p+27*nv+13*i;
      assert.equal(b[j],3);
      return [1,5,9].map(k=>b.readInt32LE(j+k));
    }};
}
const plan={pos:Float64Array.of(-1e6,42.00000000001,0,1e6,0,0,0,8,1,1e6,0,0,0,8,1),
  faces:Uint32Array.of(0,1,2,2,0,3,3,2,0),rgb:[255,128,64]};
const couleurs=new Float32Array(27).fill(1);
couleurs[9]=.5;
couleurs[21]=.50001; // Même rouge quantifié pour les deux copies du coin de sommet 2.
const peint={...plan,couleurs,matieres:[{rgb:[255,64,0]}],affectation:Uint8Array.of(0,1,1)};
const lu=ouvrir([peint,plan]);
assert.equal(lu.nv,12);
assert.equal(lu.nf,6);
assert.deepEqual(Array.from({length:6},(_,i)=>lu.face(i)),
  [[0,1,2],[5,6,3],[3,5,6],[7,8,9],[9,7,10],[10,9,7]]);
for(const [i,s] of [0,1,2,3,4,2,0,0,1,2,3,4].entries())
  assert.deepEqual(lu.position(i),Array.from(plan.pos.subarray(3*s,3*s+3)));
assert.deepEqual(lu.couleur(5),[188,64,0]);
assert.deepEqual(lu.couleur(6),[255,64,0]);
assert.deepEqual(lu.couleur(4),plan.rgb); // Le sommet isolé conserve la couleur de l’objet.
assert.deepEqual(lu.couleur(9),plan.rgb);
const cartes={texture:{largeur:1,hauteur:1,pixels:Uint8Array.of(0,0,0)},opacite:0,damier:true,
  uv:new Float32Array(18),carteRugosite:{},carteNormale:{}};
assert.deepEqual(ecrire([{...peint,...cartes}]),ecrire([peint]));

for(let i=0;i<256;i++){
  const rgb=[i,255-i,(113*i)%256];
  assert.deepEqual(ouvrir([{...plan,rgb,couleurs:new Float32Array(27).fill(1)}]).couleur(0),rgb);
}
const demi=ouvrir([{...plan,couleurs:new Float32Array(27).fill(.5)}]);
assert.deepEqual(demi.couleur(0),[188,92,44]);

function refus(champs,motif){assert.throws(()=>ecrire([{...plan,...champs}]),motif)}
assert.throws(()=>ecrire([]),/visibles/);
for(const v of [NaN,Infinity,-1000000.1,1000000.1])
  refus({pos:plan.pos.map((x,i)=>i===14?v:x)},/coordonnée/);
refus({faces:Uint32Array.of(0,1,5)},/indice/);
refus({faces:Uint32Array.of(0,1,3)},/aplati/);
refus({faces:Uint32Array.of(0,1)},/faces/);
refus({pos:new Float64Array(10)},/positions/);
for(const rgb of [[-1,2,3],[0,2,256],[1,,3]])refus({rgb},/sRGB/);
for(const c of [new Float64Array(27),new Float32Array(26),...[-.01,NaN,Infinity,1.1].map(x=>couleurs.map(()=>x))])
  refus({couleurs:c},/coins/);
refus({matieres:[{rgb:[0,0,NaN]}],affectation:Uint8Array.of(0,0,0)},/sRGB/);
refus({matieres:[{rgb:plan.rgb}],affectation:Uint8Array.of(0,2,0)},/affectation/);
refus({matieres:[{rgb:plan.rgb}]},/affectation/);
refus({faces:new Uint32Array(600003)},/200 000/);
refus({pos:new Float64Array(900003)},/300 000/);

const pos=new Float64Array(900000);
pos.set(plan.pos);
pos.set([42,12,8],pos.length-3);
const limite={...plan,pos,faces:Uint32Array.of(299999,1,2,2,0,1)};
const grand=ouvrir([limite]);
assert.equal(grand.nv,300000);
assert.deepEqual(grand.position(299999),[42,12,8]);
assert.deepEqual(grand.face(0),[299999,1,2]);
const rupture=new Float32Array(18).fill(1);
rupture[9]=0;
assert.throws(()=>ecrire([{...limite,couleurs:rupture}]),/après dédoublement/);
const faces=Uint32Array.from({length:600000},(_,i)=>i%3);
assert.deepEqual(ouvrir([{...plan,faces}]).face(199999),[0,1,2]);
console.log('PLY binaire vérifié : doubles LE, indices et ruptures de couleur, 256 octets sRGB, cartes ignorées et limites.');
