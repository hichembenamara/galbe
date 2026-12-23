const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const m of ['camera','rendu','normales','lumiere'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+m+'.js','utf8'),{filename:m+'.js'});
const cam=projection(24,24,{az:0,el:Math.PI/2,zoom:1,pan:[0,0]},[0,0,0],2);
const mesh=preparer(Float64Array.of(-1,-1,0,1,-1,0,1,1,0,-1,1,0),Uint32Array.of(0,1,2,0,2,3),true);
mesh.uv=Float32Array.of(0,0,1,0,1,1,0,0,1,1,0,1);
mesh.indices=new Uint8Array(2);
const mat={rgb:[80,100,150],metal:.4,rough:.4},carte=(...rgb)=>({largeur:1,hauteur:1,pixels:Uint8Array.from(rgb)});
const plat=carte(128,128,255),gauche=carte(64,128,240),droite=carte(192,128,240),haut=carte(128,192,240);
const miroir=mesh.uv.map((x,i)=>i%2?x:1-x);
const val=(uv,image)=>normaleGalbe(image,.2,.3,tangentesGalbe({...mesh,uv}),0,.2,.2,.6,0,0,1,[]);
assert(val(mesh.uv,droite)[0]>.4);assert(val(miroir,droite)[0]<-.4);
assert(val(mesh.uv,haut)[1]>.4);assert(val(miroir,haut)[1]>.4);
assert.deepEqual(val(new Float32Array(12),haut),[0,0,1]);
assert.deepEqual(val(mesh.uv,plat),[0,0,1]);
assert.deepEqual(echantillonnerTexture({largeur:2,hauteur:1,pixels:Uint8Array.of(64,128,255,192,128,255)},.5,.5,[],'brut'),[128,128,255]);
for(const rendreImage of [m=>rendre(m,cam,mat.rgb),m=>creerRendu(m,cam,{background:'transparent',samples:1,light:0})(0,cam.h)]){
  const vue=(carteNormale,uv=mesh.uv,damier=false)=>rendreImage({...mesh,uv,palette:[{...mat,carteNormale,damier}]});
  assert.deepEqual(vue(plat),vue());
  assert.notDeepEqual(vue(gauche),vue(droite));
  assert.deepEqual(vue(gauche),vue(droite,miroir));
  assert.deepEqual(vue(haut),vue(haut,miroir));
  assert.deepEqual(vue(gauche,new Float32Array(12)),vue());
  assert.deepEqual(vue(haut,mesh.uv,true),vue(null,mesh.uv,true));
}
console.log('Relief tangent, UV miroir, filtrage brut et repli neutre OK.');
