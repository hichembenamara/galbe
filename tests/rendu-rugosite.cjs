const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
for(const f of ['rendu','lumiere'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+f+'.js','utf8'),{filename:f+'.js'});

const carte={largeur:2,hauteur:2,pixels:Uint8Array.of(
  250,32,12, 17,224,210,
  130,64,220, 250,128,100)};
for(const [u,v,g] of [[.25,.75,32],[-.25,1.75,224],[.25,.25,64],[0,.75,128],[.5,0,112]])
  assert.equal(echantillonnerTexture(carte,u,v),g/255);

const w=12, h=12, rgb=[42,80,120], mat={rgb,metal:.45,rough:.9};
const cam={w,h,droite:[1,0,0],haut:[0,1,0],avant:[0,0,1],
  projeter:([x,y,z])=>[6+6*x,6-6*y,z],
  rayon:(x,y)=>({origine:[(x-6)/6,(6-y)/6,3],direction:[0,0,-1]})};
const options={background:'transparent',samples:1};
const mesh=preparer(Float64Array.of(-1,-1,0,1,-1,0,0,1,0),Uint32Array.of(0,1,2),true);
mesh.uv=Float32Array.of(0,.75,0,.75,0,.75);
mesh.indices=Uint8Array.of(0);
const carteUniforme=(r,g,b)=>({largeur:1,hauteur:1,pixels:Uint8Array.of(r,g,b)});
const texture=carteUniforme(180,30,10);
for(const image of [m=>rendre(m,cam,rgb,false,true),m=>creerRendu(m,cam,options)(0,h)]){
  const vue=(matiere,uv=mesh.uv)=>image({...mesh,uv,palette:[matiere]});
  const uniforme=vue(mat);
  const uvVariables=Float32Array.of(-.175,.41,1.33,2.4,.32,-1.7);
  assert.deepEqual(vue({...mat,carteRugosite:carteUniforme(0,255,0)},uvVariables),vue(mat,uvVariables));
  assert.deepEqual(vue({...mat,texture,carteRugosite:carte}),vue({...mat,texture,rough:mat.rough*(128/255)}));
  assert.deepEqual(vue({...mat,carteRugosite:carteUniforme(255,0,255)}),vue({...mat,rough:.05}));
  assert.notDeepEqual(vue({...mat,carteRugosite:carte}),uniforme);
  assert.notDeepEqual(vue({...mat,carteRugosite:carte}),vue({...mat,texture,carteRugosite:carte}));
  const damier={...mat,damier:true};
  assert.deepEqual(vue({...damier,texture,carteRugosite:carte}),vue(damier));
  const sansUV={...mesh,uv:undefined};
  assert.deepEqual(image({...sansUV,palette:[{...mat,carteRugosite:carte}]}),image({...sansUV,palette:[mat]}));
}
assert.deepEqual(rendre({...mesh,palette:[{rgb,rough:.36}]},cam,rgb,false,true),
  rendre(mesh,cam,rgb,false,true));

// Le rayon primaire atteint le miroir en (0,0,0), puis le reflet atteint le plafond.
const reflet=preparer(Float64Array.of(-1,-1,0,1,-1,0,0,1,0,1,-1,2,2,-1,2,1.5,1,2),
  Uint32Array.of(0,1,2,3,4,5),true);
reflet.uv=new Float32Array(12);
reflet.uv.set(mesh.uv,6);
reflet.indices=Uint8Array.of(0,1);
const vueReflet={w:1,h:1,rayon:()=>({origine:[-7.5,0,10],direction:[.6,0,-.8]})};
const premier={rgb:[255,255,255],metal:1,rough:.05};
const lireReflet=matiere=>creerRendu({...reflet,palette:[premier,matiere]},vueReflet,options)(0,1);
assert.deepEqual(lireReflet({...mat,carteRugosite:carte}),lireReflet({...mat,rough:mat.rough*(128/255)}));
assert.notDeepEqual(lireReflet({...mat,carteRugosite:carte}),lireReflet(mat));
console.log('Rugosité raster et rayons, filtrage, priorité du damier et reflets OK');
