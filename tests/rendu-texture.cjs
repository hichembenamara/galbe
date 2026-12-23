const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
for(const f of ['rendu','camera','lumiere'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+f+'.js','utf8'),{filename:f+'.js'});

const texture={largeur:2,hauteur:2,pixels:Uint8Array.of(
  255,0,0, 0,255,0,
  0,0,255, 255,255,0)};
const sample=new Float64Array(3);
for(const [u,v,c] of [[.25,.75,[255,0,0]],[.75,.75,[0,255,0]],
  [.25,.25,[0,0,255]],[.75,.25,[255,255,0]],[1.25,.75,[255,0,0]],[-.25,.75,[0,255,0]]])
  assert.deepEqual([...echantillonnerTexture(texture,u,v,sample)],c);
assert.deepEqual([...echantillonnerTexture(texture,0,.75,sample)],[188,188,0]);
assert.deepEqual([...echantillonnerTexture(texture,.5,.75,sample,true)],[.5,.5,0]);

const cam={w:12,h:12,droite:[1,0,0],haut:[0,1,0],avant:[0,0,1],
  projeter:([x,y,z])=>[6+6*x,6-6*y,z],rayon:(x,y)=>({origine:[x,y,3],direction:[0,0,-1]})};
const base=preparer(Float64Array.of(-1,-1,0, 1,-1,0, 0,1,0),Uint32Array.of(0,1,2),true);
base.uv=Float32Array.of(.25,.75,.25,.75,.25,.75);
base.palette=[{rgb:[4,4,4],metal:0,rough:.7,texture}];
base.indices=Uint8Array.of(0);
const pix=(img,x=6,y=6)=>[...img.subarray(4*(y*12+x),4*(y*12+x)+4)];
const raster=rendre(base,cam,[4,4,4],false,true);
assert(pix(raster)[0]>pix(raster)[1]+40 && pix(raster)[0]>pix(raster)[2]+40,'UV du rendu 3D');
const damier={...base,palette:[{...base.palette[0],damier:true,texture:undefined}],indices:Uint8Array.of(0)};
const damierTexture={...base,palette:[{...base.palette[0],damier:true,texture}],indices:Uint8Array.of(0)};
assert.deepEqual(rendre(damierTexture,cam,[4,4,4],false,true),rendre(damier,cam,[4,4,4],false,true),
  'le damier garde priorité sur la texture');

const camera={w:1,h:1,rayon:()=>({origine:[0,0,3],direction:[0,0,-1]})};
const render=(m,options={})=>creerRendu(m,camera,{background:'transparent',samples:1,...options})(0,1);
base.palette[0].texture={...texture,pixels:Uint8Array.of(255,0,0,255,0,0,255,0,0,255,0,0)};
const red=render(base);
base.palette[0].texture={...texture,pixels:Uint8Array.of(0,0,255,0,0,255,0,0,255,0,0,255)};
const blue=render(base);
assert(red[0]>red[2] && blue[2]>blue[0],'albédo texturé au premier impact');
assert.notDeepEqual(red,render(base,{light:1.2}),'la texture reste éclairée par la scène');
const damierCPU={...base,palette:[{...base.palette[0],damier:true,texture:undefined}]};
const damierTextureCPU={...base,palette:[{...base.palette[0],damier:true,texture}]};
assert.deepEqual(render(damierTextureCPU),render(damierCPU),'le damier CPU garde priorité sur la texture');

// Surface miroir vue en (0,0,0), reflet vers la deuxième surface texturée.
const reflet=preparer(Float64Array.of(-1,-1,0, 1,-1,0, 0,1,0,
  1,-1,2, 2,-1,2, 1.5,1,2),Uint32Array.of(0,1,2,3,4,5),true);
reflet.uv=new Float32Array(12).fill(.25);
reflet.palette=[{rgb:[255,255,255],metal:1,rough:.05},{rgb:[255,255,255],metal:0,rough:.7,texture:{...texture,pixels:new Uint8Array(12).fill(255)}}];
reflet.indices=Uint8Array.of(0,1);
const vueReflet={w:1,h:1,rayon:()=>({origine:[-7.5,0,10],direction:[.6,0,-.8]})};
const lireReflet=()=>creerRendu(reflet,vueReflet,{background:'transparent',samples:1})(0,1);
const refletClair=lireReflet();
reflet.palette[1].texture={...texture,pixels:new Uint8Array(12)};
const refletSombre=lireReflet();
assert(refletClair[0]>refletSombre[0]+5,'texture échantillonnée dans un reflet');
console.log('Texture raster, UV, éclairage et reflets OK');
