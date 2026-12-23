const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
for(const f of ['rendu','lumiere'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+f+'.js','utf8'),{filename:f+'.js'});

const w=144, h=24;
const cam={w,h,droite:[1,0,0],haut:[0,1,0],avant:[0,0,1],
  projeter:([x,y,z])=>[x,-y,z],
  rayon:(x,y)=>({origine:[x,-y,10],direction:[0,0,-1]})};
const rgb=[235,175,125], mat={rgb,metal:0,rough:.55}, carreaux={...mat,damier:true};
const options={background:'transparent',samples:1};
const positions=[], faces=[];
for(const x of [48,0,96,24,72,120]){
  const i=positions.length/3;
  positions.push(x,0,0,x+20,0,0,x,-20,0);
  faces.push(i,i+2,i+1);
}
const mesh=preparer(Float64Array.from(positions),Uint32Array.from(faces),true);
mesh.uv=Float32Array.from(Array.from({length:faces.length/3}).flatMap(()=>[0,0,0,.5,.5,0]));
mesh.palette=[mat,carreaux];
mesh.indices=Uint8Array.of(0,1,0,0,0,0);
mesh.marques=Uint8Array.of(0,0,0,0,0,0);

const pixel=(img,x,y)=>Array.from(img.subarray(4*(y*w+x),4*(y*w+x)+4));
const images=[
  m=>rendre(m,cam,rgb),
  m=>rendre(m,cam,rgb,false,true),
  m=>creerRendu(m,cam,options)(0,h)
];
for(const image of images){
  const plein=image({...mesh,uv:undefined}), img=image(mesh);
  const clair=pixel(img,2,2), sombre=pixel(img,7,2);
  assert.equal(clair[3],255);
  assert.equal(sombre[3],255);
  assert.deepEqual(clair,pixel(plein,2,2));
  assert(sombre[0]<clair[0]-30);
  assert(pixel(img,2,7)[0]<clair[0]-30);
  assert.deepEqual(pixel(img,7,7),pixel(plein,7,7));
  assert.deepEqual(pixel(img,31,2),pixel(plein,31,2));
  assert.deepEqual(pixel(img,55,2),pixel(plein,55,2));
  const repete=mesh.uv.map((v,k)=>k%2?v:v-1);
  assert.deepEqual(image({...mesh,uv:repete}),img);
  const deplace=mesh.uv.map((v,k)=>k%2?v:v-.125);
  const inverse=image({...mesh,uv:deplace});
  assert(pixel(inverse,2,2)[0]<clair[0]-30);
  assert.deepEqual(pixel(inverse,7,2),pixel(plein,7,2));
  assert.deepEqual(pixel(inverse,31,2),pixel(plein,31,2));
}

for(const image of images.slice(0,2)){
  const marque=image({...mesh,marques:Uint8Array.of(0,2,0,0,0,0)});
  assert(pixel(marque,2,2)[0]>pixel(marque,7,2)[0]+30);
  assert.notDeepEqual(pixel(marque,2,2),pixel(image(mesh),2,2));
  const contour=image({...mesh,marques:Uint8Array.of(0,1,0,0,0,0)});
  assert.deepEqual(pixel(contour,7,0),[255,185,88,255]);
}
const bord={...mesh,marques:Uint8Array.of(0,1,0,0,0,0),coutures:new Uint8Array(faces.length)};
bord.coutures[5]=1;
assert.deepEqual(pixel(rendre(bord,cam,rgb,false,true,true),7,0),[255,105,148,255]);
assert.deepEqual(pixel(rendre(bord,cam,rgb,false,true,false),7,0),[255,185,88,255]);

// Le rayon primaire atteint le miroir en (0,0,0), le reflet le plafond près de (1.5,0,2).
const reflet=preparer(Float64Array.of(-1,-1,0,1,-1,0,0,1,0, 1,-1,2,2,-1,2,1.5,1,2),
  Uint32Array.of(0,1,2,3,4,5),true);
reflet.palette=[{...mat,rgb:[255,255,255],metal:1,rough:.05},carreaux];
reflet.indices=Uint8Array.of(0,1);
reflet.uv=new Float32Array(12);
const cameraReflet={w:1,h:1,rayon:()=>({origine:[-7.5,0,10],direction:[.6,0,-.8]})};
const refletClair=creerRendu(reflet,cameraReflet,options)(0,1);
reflet.uv.set([.125,0,.125,0,.125,0],6);
const refletSombre=creerRendu(reflet,cameraReflet,options)(0,1);
assert.equal(refletClair[3],255);
assert.equal(refletSombre[3],255);
assert(refletClair[0]>refletSombre[0]+5);

console.log('Damier UV raster et rayons OK');
