const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=['rendu','lire-ply'].map(n=>fs.readFileSync(path.join(__dirname,'..','studio',n+'.js'),'utf8')).join('\n');
const lire=vm.runInThisContext('(()=>{'+source+'\nreturn lirePLY})()');
function entete(format,nv,nf,proprietes='property float x\nproperty double y\nproperty float z'){
  return ['ply','format '+format+' 1.0','comment test','element vertex '+nv,proprietes,'element face '+nf,
    'property list uchar int vertex_indices','end_header',''].join('\n');
}
const ent=entete('ascii',4,1),points='0 0 0\n3 0 0\n3 2 0\n0 2 0\n',f='4 0 1 2 3\n';
const ascii=s=>lire(Buffer.from(s)),refus=(s,re)=>assert.throws(()=>ascii(s),re);
const attendu=[0,1,2,0,2,3],plan=ascii(ent+points+f);
assert.deepEqual(plan,{pos:new Float64Array([0,0,0,3,0,0,3,2,0,0,2,0]),faces:new Uint32Array(attendu)});
assert.deepEqual([...ascii((ent+points+'4 3 2 1 0').replaceAll('\n','\r\n')).faces],[3,2,1,3,1,0]);
const ordre='ply\nformat ascii 1.0\nelement face 1\nproperty list uchar int vertex_index\nelement vertex 4\n'+
  'property float x\nproperty double y\nproperty float z\nend_header\n';
assert.deepEqual(ascii(ordre+f+points),plan);
const fixture=entete('ascii',5,1,'property uchar blue\nproperty float32 z\nproperty uchar alpha\nproperty uchar red\n'+
  'property double y\nproperty uint8 green\nproperty double x\nproperty float ny\nproperty float nx\nproperty float nz');
const tuples=['0 0 255 128 0 255 0 0 0 1','0 0 255 0 0 0 1 0 0 1','0 0 255 0 1 0 1 0 0 1',
  '0 0 255 0 1 0 0 0 0 1','255 0 255 0 0 1 0 0 0 1'].join('\n')+'\n';
const col=ascii(fixture+tuples+'4 4 1 2 3');
assert.deepEqual([...col.faces],[4,1,2,4,2,3]);
assert.equal(col.pos.length,15);
assert.deepEqual([...col.couleurs.slice(0,3)],[((128/255+.055)/1.055)**2.4,1,0]);
assert.deepEqual([...col.couleurs.slice(12)],[0,1/255/12.92,1]);
for(const little of [true,false]){
  const h=Buffer.from(entete(little?'binary_little_endian':'binary_big_endian',4,1).replaceAll('\n','\r\n'));
  const taille=4*16+1+4*4,paquet=Buffer.alloc(5+h.length+taille+3),octets=paquet.subarray(5,-3);
  h.copy(octets);
  const vue=new DataView(octets.buffer,octets.byteOffset,octets.byteLength);
  let p=h.length;
  for(let i=0;i<plan.pos.length;i+=3){
    vue.setFloat32(p,plan.pos[i],little);vue.setFloat64(p+4,plan.pos[i+1],little);
    vue.setFloat32(p+12,plan.pos[i+2],little);p+=16;
  }
  vue.setUint8(p++,4);
  for(let i=0;i<4;i++){vue.setInt32(p,i,little);p+=4}
  assert.deepEqual(lire(octets),plan);
  assert.throws(()=>lire(octets.subarray(0,-1)),/tronqu/);
  assert.throws(()=>lire(Buffer.concat([octets,Buffer.alloc(1)])),/après/);
  vue.setInt32(p-4,-1,little);assert.throws(()=>lire(octets),/indice/);
  vue.setFloat64(h.length+4,Infinity,little);assert.throws(()=>lire(octets),/non finie/);
}
for(const [ancien,nouveau,re] of [
  ['ply\n','PLy\n',/signature/],['1.0','1.1',/format/],['end_header','comment end_header',/incomplet|directive/],
  ['element vertex 4','element vertex 300001',/nombre/],['element face 1','element face 200001',/nombre/],
  ['float x','float z',/répétée/],['float x','int x',/float/],['float x','float a',/inconnue/],
  ['list uchar','list float',/entiers/],['int vertex_indices','int vertices',/directive/],
  ['0 0 0\n','0 0\n',/tronqué/],['0 0 0\n','0 0 0 9\n',/ligne/],
  ['0 0 0\n','NaN 0 0\n',/flottant/],['0 0 0\n','0 0 1e39\n',/finie/],
  ['0 0 0\n','0 1e7 0\n',/coordonnée/],['4 0 1 2 3','4 0 1 2 4',/indice/],
  ['4 0 1 2 3','4 0.1 1 2 3',/entier/],['4 0 1 2 3','256 0 1 2 3',/entier/],
  ['4 0 1 2 3','2 0 1',/face invalide/],['4 0 1 2 3','3 1 2 1',/dégénéré/],
  ['4 0 1 2 3','4 0 1 3 2',/convexe/],['3 2 0\n','1 .2 0\n',/convexe/],
  ['0 2 0\n','0 2 1\n',/non plan/]
])refus((ent+points+f).replace(ancien,nouveau),re);
refus(ent+points+f+'9',/après/);
refus(fixture.replace('property uchar red\n','')+tuples+f,/RGB/);
refus(fixture.replace('uchar red','float red')+tuples+f,/uchar/);
refus(fixture+tuples.replace('255','254')+f,/opaque/);
refus(fixture+tuples.replace('128','256')+f,/entier/);
refus(entete('ascii',5,1)+'0 3 0\n-3 1 0\n-2 -3 0\n2 -3 0\n3 1 0\n5 0 2 4 1 3',/convexe/);
const max=entete('ascii',4,100000)+points+f.repeat(100000);
assert.equal(ascii(max).faces.length,600000);
refus(max.replace('element face 100000','element face 100001')+f,/200 000/);
assert.throws(()=>lire(new Uint8Array(48*1024**2+1)),/48 Mio/);
assert.throws(()=>lire('ply'),/invalide/);
console.log('PLY vérifié, trois encodages, ordre, couleurs, polygones, budgets et refus.');
