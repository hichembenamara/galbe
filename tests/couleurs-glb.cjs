const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {createHash}=require('node:crypto');
for(const nom of ['uv','elements','attributs','glb','conteneur-glb','geometrie-glb'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'));

const carre={nom:'Carré',pos:Float64Array.of(0,0,0,1000,0,0,0,1000,0,1000,1000,0),
  faces:Uint32Array.of(0,1,2,1,3,2),rgb:[254,128,64],metal:0,rough:.4,base:{},pile:[]};
const blanc=Float32Array.from({length:18},()=>1);
const peint={...carre,couleurActive:'Encre',couleurs:blanc.slice()};
peint.couleurs[9]=.25;
assert.equal(createHash('sha256').update(exporterGLB([carre])).digest('hex'),
  'caffb858e5f33a534324371df9a7c490cd223a648fc72481364a8384cf18fa45');
const l=lireConteneurGLB(exporterGLB([peint,{...peint,couleurs:peint.couleurs.slice()},
  {...peint,couleurs:blanc},carre],()=>{}));
assert.deepEqual(l.doc.nodes.map(n=>n.mesh),[0,0,1,2]);
const p=l.doc.meshes[0].primitives[0],a=p.attributes.COLOR_0;
assert.deepEqual(l.acces(p.indices,'SCALAR',[5123]),Uint16Array.of(0,1,2,3,4,2));
assert.deepEqual(l.acces(a,'VEC3',[5126]),Float32Array.from([1,1,1,1,1,1,1,1,1,.25,1,1,1,1,1]));
assert.equal(l.doc.accessors[l.doc.meshes[1].primitives[0].attributes.POSITION].count,4);
assert.equal(l.doc.meshes[2].primitives[0].attributes.COLOR_0,undefined);
const g=lireGeometrieGLB(l,0),champ=g.base.attributs.champs[0];
assert.deepEqual(g.base.faces,carre.faces);
assert.deepEqual(champ,{nom:'COLOR_0',mode:'coins',type:'vecteur',valeurs:Float64Array.from(peint.couleurs)});
assert.equal(g.couleurActive,'COLOR_0');
for(const couleurs of [[],new Float64Array(18),new Float32Array(17),null,
    ...[-.01,NaN,Infinity,1.001].map(v=>blanc.map((x,i)=>i===17?v:x))])
  assert.throws(()=>exporterGLB([{...carre,couleurs}]),/couleurs/);

// Le second coin discontinu du dernier carré franchit à lui seul la limite d’indices.
{
  const n=13107,pos=new Float64Array(12*n),faces=new Uint32Array(6*n),couleurs=new Float32Array(18*n);
  for(let i=0;i<n;i++){
    pos.set(carre.pos.map((v,k)=>v/1000+(k%3===0?2*i:0)),12*i);
    faces.set(carre.faces.map(v=>v+4*i),6*i);
    couleurs.set(peint.couleurs,18*i);
  }
  for(const [nb,format] of [[65535,5123],[65536,5125]]){
    const c=lireConteneurGLB(exporterGLB([{...peint,pos,faces,couleurs}]));
    const p=c.doc.meshes[0].primitives[0];
    assert.equal(c.doc.accessors[p.attributes.COLOR_0].count,nb);
    assert.equal(c.doc.accessors[p.indices].componentType,format);
    assert.equal(c.acces(p.indices,'SCALAR',[format]).at(-1),nb==65535?nb-3:nb-1);
    couleurs[couleurs.length-1]=.5;
  }
}

// Les deux copies du sommet 1 doivent recevoir le même os et le même déplacement.
const animation={instantsMouvement:()=>[0],evaluerCanaux:()=>({formes:[.5]}),
  evaluerOs:()=>({poses:[{q:[0,0,0,1]},{q:[0,0,0,1]}]})};
vm.runInNewContext(fs.readFileSync(__dirname+'/../studio/glb.js','utf8'),animation);
const os=[0,1].map(i=>({nom:'Os '+i,parent:i-1,tete:[0,i,0],cles:[]}));
const squelette={os,ik:[],indices:Uint8Array.of(0,0,0,0,1,0,0,0,0,0,0,0,0,0,0,0),
  poids:Float32Array.from({length:16},(_,i)=>+(i%4===0))};
const formes=[{nom:'Glisser',poids:.5,indices:Uint32Array.of(1),delta:Float64Array.of(125,0,0)}];
const anime=lireConteneurGLB(animation.exporterGLB([{...peint,squelette,formes}],()=>{}));
const retour=lireGeometrieGLB(anime,0,2);
assert.deepEqual(retour.base.faces,carre.faces);
assert.deepEqual(retour.base.attributs.champs[0],champ);
assert.deepEqual(retour.formes[0].indices,formes[0].indices);
assert.deepEqual(retour.formes[0].delta,formes[0].delta);
assert.deepEqual(anime.doc.nodes.find(n=>n.mesh===0).weights,[.5]);
assert.deepEqual(retour.influences.indices,squelette.indices);
assert.deepEqual(retour.influences.poids,squelette.poids);

// GLB indépendant, couleurs entrelacées, indices en ordre inverse puis primitive sans couleur.
function externe(type,componentType,normalized,modifier){
  const dim=type==='VEC4'?4:3,taille={5121:1,5123:2,5126:4}[componentType];
  const max={5121:255,5123:65535,5126:1}[componentType],pas=4*Math.ceil(dim*taille/4)+4;
  const bin=Buffer.alloc(40+3*pas),source=[0,0,0,1,0,0,0,1,0];
  source.forEach((v,i)=>bin.writeFloatLE(v,4*i));
  bin.set([2,1,0],36);
  const demi=taille===4?.25:Math.floor(max/2);
  const valeurs=[[max,0,demi,max],[0,max,demi,max],[demi,0,max,max]];
  const ecrire={1:'writeUInt8',2:'writeUInt16LE',4:'writeFloatLE'}[taille];
  for(let i=0;i<3;i++)for(let j=0;j<dim;j++)bin[ecrire](valeurs[i][j],44+i*pas+j*taille);
  const doc={asset:{version:'2.0'},buffers:[{byteLength:bin.length}],
    bufferViews:[{buffer:0,byteLength:36},{buffer:0,byteOffset:36,byteLength:3},
      {buffer:0,byteOffset:40,byteLength:3*pas,byteStride:pas}],
    accessors:[{bufferView:0,type:'VEC3',componentType:5126,count:3,min:[0,0,0],max:[1,1,0]},
      {bufferView:1,type:'SCALAR',componentType:5121,count:3},{bufferView:2,byteOffset:4,type,componentType,normalized,count:3}],
    meshes:[{primitives:[{attributes:{POSITION:0,COLOR_0:2},indices:1},{attributes:{POSITION:0}}]}]};
  modifier?.(doc,bin);
  const json=Buffer.from(JSON.stringify(doc)),n=(json.length+3)&~3;
  const f=Buffer.alloc(28+n+bin.length);f.write('glTF');f.writeUInt32LE(2,4);f.writeUInt32LE(f.length,8);
  f.writeUInt32LE(n,12);f.write('JSON',16);f.fill(32,20,20+n);json.copy(f,20);
  f.writeUInt32LE(bin.length,20+n);f.write('BIN\0',24+n);bin.copy(f,28+n);
  return {c:lireConteneurGLB(f),attendu:valeurs.reverse().flatMap(v=>v.slice(0,3).map(x=>x/max)).concat([...blanc.slice(0,9)])};
}
for(const type of ['VEC3','VEC4'])for(const format of [5121,5123,5126]){
  const {c,attendu}=externe(type,format,format!==5126);
  const m=lireGeometrieGLB(c,0);
  assert.deepEqual([...m.base.attributs.champs[0].valeurs],attendu);
  assert.deepEqual([...m.base.faces],[2,1,0,0,1,2]);
  if(format!==5126)assert.throws(()=>c.acces(2,type,[format]),/normalisé/);
}
function refus(type,format,normalise,modifier,motif){
  assert.throws(()=>lireGeometrieGLB(externe(type,format,normalise,modifier).c,0),motif);
}
refus('VEC3',5121,false,null,/format COLOR_0/);
refus('VEC3',5126,true,null,/normalisé/);
refus('VEC2',5121,true,null,/normalisé/);
refus('VEC4',5123,true,(d,b)=>b.writeUInt16LE(65534,50),/alpha/);
refus('VEC4',5126,false,(d,b)=>b.writeFloatLE(.99,56),/alpha/);
refus('VEC3',5126,false,(d,b)=>b.writeFloatLE(1.01,44),/hors limites/);
refus('VEC3',5126,false,(d,b)=>b.writeFloatLE(NaN,44),/non finie/);
refus('VEC3',5121,true,d=>d.accessors[2].count--,/incohérent/);
console.log('COLOR_0 GLB : coutures, instances, octets historiques, import RGB(A) flottant et entier normalisé vérifiés.');
