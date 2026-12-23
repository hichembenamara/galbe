'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['rendu','camera','lumiere'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});

const w=17,h=17,cam={w,h,droite:[1,0,0],haut:[0,1,0],avant:[0,0,1],
  projeter:([x,y,z])=>[x,16-y,z],rayon:(x,y)=>({origine:[x-.5,16.5-y,3],direction:[0,0,-1]})};
const mesh=preparer(Float64Array.of(2,2,0,14,2,0,2,14,0),Uint32Array.of(0,1,2),true);
const rgb=[166,150,117],mat={rgb,metal:.45,rough:.62,opacite:.8};
const texture={largeur:2,hauteur:1,pixels:Uint8Array.of(47,83,199,177,221,117)};
const uv=new Float32Array(6).fill(.5),indices=Uint8Array.of(0);
const teintes=Float32Array.of(1,0,0,0,1,0,0,0,1),blanc=new Float32Array(9).fill(1);
const options={background:'transparent',samples:1};
const imageR=m=>rendre(m,cam,rgb,false,true),imageL=m=>creerRendu(m,cam,options)(0,h);
const lineaire=c=>(c<=.04045?c/12.92:((c+.055)/1.055)**2.4);
const octet=c=>Math.round(255*(c<=.0031308?12.92*c:1.055*c**(1/2.4)-.055));

for(const image of [imageR,imageL])for(const carte of [false,true]){
  const surface=carte?{...mat,texture}:mat;
  const scene={...mesh,uv:carte?uv:undefined,indices,palette:[surface]};
  const temoin=image(scene),peint=image({...scene,couleurs:teintes});
  assert.deepEqual(image({...scene,couleurs:blanc}),temoin);
  assert.notDeepEqual(peint,temoin);
  for(const [x,y] of [[4,12],[10,12],[4,6],[6,10]]){
    const b=(x-2)/12,c=(14-y)/12,poids=[1-b-c,b,c];
    const attendu=poids.map((n,k)=>octet(n*(carte?
      (lineaire(texture.pixels[k]/255)+lineaire(texture.pixels[3+k]/255))/2:lineaire(rgb[k]/255))));
    const reference=image({...scene,palette:[{...mat,rgb:attendu}]});
    const p=4*(w*y+x);
    for(let k=0;k<3;k++)assert(Math.abs(peint[p+k]-reference[p+k])<=2,
      'Interpolation RGB linéaire en ('+x+','+y+'), canal '+k);
    assert.equal(peint[p+3],temoin[p+3]);
    assert(peint[p+3]>0);
  }
  const damier={...scene,uv,palette:[{...surface,damier:true}]};
  assert.deepEqual(image({...damier,couleurs:teintes}),image(damier));
  if(image===imageR){
    const selection={...scene,marques:Uint8Array.of(2)};
    assert.deepEqual(image({...selection,couleurs:teintes}),image(selection));
  }else{
    const tracer=creerRendu({...scene,couleurs:teintes},cam,options),bandes=new Uint8ClampedArray(4*w*h);
    for(const [a,b] of [[9,h],[0,4],[4,9]])bandes.set(tracer(a,b),4*w*a);
    assert.deepEqual(bandes,peint);
  }
}
// Les deux triangles ont deux sommets communs, mais des couleurs de coins discontinues.
const carre=preparer(Float64Array.of(2,2,0,14,2,0,2,14,0,14,14,0),Uint32Array.of(0,1,2,1,3,2),true);
const coins=Float32Array.from([...Array(3).fill([1,0,0]).flat(),...Array(3).fill([0,0,1]).flat()]);
for(const image of [imageR,imageL]){
  const p=image({...carre,couleurs:coins,palette:[mat],indices:Uint8Array.of(0,0)});
  const premier=4*(11*w+5),second=4*(5*w+11);
  assert(p[premier]>p[premier+2]+30);
  assert(p[second+2]>p[second]+30);
}
console.log('Triangle tricolore raster et rayons, albédo linéaire, texture filtrée, blanc, alpha, damier, sélection et bandes OK.');
