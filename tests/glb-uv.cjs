const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const zlib=require('node:zlib');
const ctx={};
vm.runInNewContext(fs.readFileSync(__dirname+'/../studio/glb.js','utf8'),ctx);
const exporterGLB=ctx.exporterGLB;
const mesh={nom:'uv',pos:new Float64Array([0,0,0,1,0,0,0,1,0,1,1,0]),
  faces:new Uint32Array([0,1,2,1,3,2]),uv:new Float32Array([0,0,1,0,0,1, 1,0,.7,1,1,1]),
  rgb:[255,255,255],metal:0,rough:1,damier:true};
function parse(bytes){
  const b=Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength), jl=b.readUInt32LE(12);
  const g=JSON.parse(b.toString('ascii',20,20+jl)), bin=b.subarray(28+jl), acc=i=>{
    const a=g.accessors[i], v=g.bufferViews[a.bufferView];
    const T=a.componentType===5123?Uint16Array:Float32Array;
    return {a,v,data:new T(bin.buffer.slice(bin.byteOffset+v.byteOffset,bin.byteOffset+v.byteOffset+v.byteLength))};
  };
  return {g,bin,acc};
}
const {g,bin,acc}=parse(exporterGLB([mesh, {...mesh,nom:'uv2'}]));
assert.equal(g.images.length,1);
assert.equal(g.textures.length,1);
assert.deepEqual(g.samplers[0],{magFilter:9728,minFilter:9728,wrapS:10497,wrapT:10497});
assert.deepEqual(g.materials.map(m=>m.pbrMetallicRoughness.baseColorTexture),[{index:0},{index:0}]);
const im=g.images[0], png=bin.subarray(g.bufferViews[im.bufferView].byteOffset,g.bufferViews[im.bufferView].byteOffset+g.bufferViews[im.bufferView].byteLength);
assert.equal(png.toString('ascii',1,4),'PNG');
let at=8, pixels;
while(at<png.length){const n=png.readUInt32BE(at), type=png.toString('ascii',at+4,at+8), data=png.subarray(at+8,at+8+n); if(type==='IDAT') pixels=zlib.inflateSync(data); at+=12+n;}
assert.equal(pixels.length,8*33);
for(let y=0;y<8;y++) for(let x=0;x<8;x++) {
  const i=y*33+1+x*4, expected=(x+7-y)%2===0?255:96;
  assert.deepEqual([...pixels.subarray(i,i+4)],[expected,expected,expected,255]);
}
const p=g.meshes[0].primitives[0], uv=acc(p.attributes.TEXCOORD_0), ix=acc(p.indices);
assert.equal(uv.a.type,'VEC2');
assert.equal(uv.a.count,5,'couture UV dédoublée');
assert.deepEqual([...uv.data],[...new Float32Array([0,1,1,1,0,0,.7,0,1,0])]);
assert(ix.data.every(i=>i<uv.a.count));
assert.notEqual(ix.data[2],ix.data[5],'une couture conserve deux sommets');
const plain={...mesh,damier:false}; delete plain.uv;
const sansUV=parse(exporterGLB([plain]));
assert.equal(sansUV.g.images,undefined);
assert.equal(sansUV.g.meshes[0].primitives[0].attributes.TEXCOORD_0,undefined);
const reject=o=>assert.throws(()=>exporterGLB([o]));
reject({...plain,damier:true});
reject({...mesh,uv:new Float32Array(2)});
reject({...mesh,uv:mesh.uv.map((v,i)=>i===0?Infinity:v)});
reject({...mesh,uv:mesh.uv.map((v,i)=>i===0?1025:v)});
console.log('Export UV/damier GLB OK');
