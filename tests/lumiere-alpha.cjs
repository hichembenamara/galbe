'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
for(const f of ['rendu','lumiere','composition'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+f+'.js','utf8'),{filename:f+'.js'});

const w=24,h=12,n=w*h,centre=w*(h/2)+w/2;
const camera={w,h,rayon:(x,y)=>({origine:[x-w/2-.5,y-h/2-.5,40],direction:[0,0,-1]})};
const soleil={type:'soleil',rgb:[255,255,255],intensite:400,position:[1,0,1],cible:[0,0,0]};
const ciel={rgb:[0,0,0],intensite:0,sol:false};
const mat=(rgb,opacite=1)=>({rgb,opacite,metal:0,rough:.8});
const blanc=mat([180,180,180]),rouge=mat([255,0,0],.5),bleu=mat([0,0,255],.5);
const plan=(z,m,x=0,r=2)=>({z,m,x,r});
function dalle(plans){
  const pos=[],faces=[],indices=[];
  for(const [i,{z,x,r}] of plans.entries()){
    pos.push(x-r,-r,z,x+r,-r,z,x+r,r,z,x-r,r,z);
    faces.push(4*i,4*i+1,4*i+2,4*i,4*i+2,4*i+3);
    indices.push(i,i);
  }
  return {...preparer(Float64Array.from(pos),Uint32Array.from(faces),true),
    palette:plans.map(({m},i)=>({...m,id:1+i})),indices:Uint8Array.from(indices)};
}
function tracerImage(mesh,{lumieres=[soleil],environnement=ciel,...opts}={}){
  return creerRendu(mesh,camera,{plateau:{lumieres,environnement},background:'transparent',samples:1,x0:0,y0:0,...opts});
}
function couches(mesh,opts={}){
  const passes={meta:{largeur:w,hauteur:h,vue:'dessus',echantillons:opts.samples??1,transparent:(opts.background??'transparent')==='transparent'},
    premier:new Float64Array(3*n),fond:new Float64Array(3*n),couverture:new Float64Array(n),
    profondeur:new Float32Array(n),normale:new Float32Array(3*n),objet:new Uint32Array(n),matiere:new Uint16Array(n)};
  tracerImage(mesh,{...opts,passes})(0,h);
  return passes;
}
const voisin=(a,b)=>assert(Math.abs(a-b)<1e-12,`${a} contre ${b}`);

// Le rayon central traverse l'objet invisible et retient les attributs de la première face non nulle.
const vitre=plan(16,rouge),arriere=plan(0,bleu),invisible=plan(20,mat([0,255,0],0));
const mesh=dalle([invisible,vitre,arriere]);
mesh.matieres=[...mesh.palette];mesh.indicesMatieres=Uint16Array.from(mesh.indices);
mesh.palette[1]={...blanc,id:2}; // La matière de face remplace bien celle de l'objet.
const ancienne=dalle([plan(16,blanc)]), explicite=dalle([plan(16,blanc)]);
delete ancienne.palette[0].opacite;
assert.deepEqual(tracerImage(ancienne)(0,h),tracerImage(explicite)(0,h));
assert.deepEqual(couches(ancienne),couches(explicite));
const premierSeul=couches(dalle([plan(16,{...rouge,opacite:1})]));
const arriereSeul=couches(dalle([plan(0,{...bleu,opacite:1})]));
for(const samples of [1,4,12])for(const background of ['transparent','studio']){
  const opts={samples,background};
  const p=couches(mesh,opts),image=tracerImage(mesh,opts)(0,h);
  assert.equal(p.couverture[centre],.75*samples);
  assert.equal(image[4*centre+3],background==='transparent'?191:255);
  assert.deepEqual(composerPasses(p),image);
  assert.equal(p.objet[centre],2);assert.equal(p.matiere[centre],2);assert.equal(p.profondeur[centre],24);
  assert.deepEqual(Array.from(p.normale.subarray(3*centre,3*centre+3)),[0,0,1]);
  for(let k=3*centre;k<3*centre+3;k++)
    voisin(p.premier[k]/samples,.5*premierSeul.premier[k]+.25*arriereSeul.premier[k]);
}
// Une couche infiniment fine reste distincte même à moins de l'epsilon de décalage d'ombre.
assert.equal(couches(dalle([vitre,plan(16-1e-9,bleu)])).couverture[centre],.75);
const empilement=Array.from({length:9},(_,i)=>plan(10-i,mat([180,180,180],.1)));
voisin(couches(dalle(empilement.slice(0,8))).couverture[centre],1-.9**8);
assert.equal(couches(dalle(empilement)).couverture[centre],1);
assert(tracerImage(dalle([invisible]))(0,h).every(v=>v===0));
assert.equal(couches(dalle([plan(0,mat(blanc.rgb,1e-20))])).couverture[centre],1e-20);
const quasiOpaque=dalle(empilement.slice(0,8).map(p=>({...p,m:mat([0,0,0],.999)})));
const lumineux={background:'light',samples:12,environnement:{rgb:[255,255,255],intensite:1,sol:true}};
const arrondi=couches(quasiOpaque,lumineux);
assert.equal(arrondi.couverture[centre],12);
assert(arrondi.fond.subarray(3*centre,3*centre+3).every(v=>v===0));
assert.deepEqual(composerPasses(arrondi),tracerImage(quasiOpaque,lumineux)(0,h));

// Le volet n’entre pas dans le rayon caméra, il coupe seulement le rayon vers la lumière.
const recepteur=plan(0,blanc,0,16);
const ombre=a=>dalle([recepteur,plan(6,mat(blanc.rgb,a),6)]);
// Le volet invisible est aussi traversé par les rayons auxiliaires du métal et du sol.
const miroir=plan(0,{...blanc,metal:1,rough:.08},0,16);
const cache=dalle([miroir,plan(2,mat(blanc.rgb,0),1,4)]), nu={...dalle([miroir]),mid:cache.mid,size:cache.size};
const studio={environnement:{rgb:[220,180,120],intensite:.6,sol:true},background:'studio',solZ:-1,samples:4};
assert.deepEqual(tracerImage(cache,studio)(0,h),tracerImage(nu,studio)(0,h));
const reference=couches(ombre(0)).premier[3*centre];
assert(reference>.01);
for(const a of [.25,.5,.75,1])voisin(couches(ombre(a)).premier[3*centre],reference*(1-a));
const volets=Array.from({length:9},(_,i)=>plan(i+4,mat(blanc.rgb,.1),i+4,1));
voisin(couches(dalle([recepteur,...volets.slice(0,8)])).premier[3*centre],reference*.9**8);
assert.equal(couches(dalle([recepteur,...volets])).premier[3*centre],0);

// Les sources étendues changent uniquement la visibilité. Les cœurs et atténuations restent photométriques.
const point={type:'point',rgb:soleil.rgb,intensite:2,position:[60,0,60]};
const spot={...point,type:'spot',cible:[0,0,0],interieur:15,exterieur:40};
for(const [source,champ,valeur] of [[soleil,'angle',24],[point,'rayon',36],[spot,'rayon',36]]){
  const images=(m,v)=>tracerImage(m,{lumieres:[{...source,[champ]:v}],samples:12});
  const libre=dalle([recepteur]);
  assert.deepEqual(images(libre,valeur)(0,h),images(libre,0)(0,h));
  const opaque=ombre(1), net=images(opaque,0)(0,h),bande=images(opaque,valeur), doux=bande(0,h);
  assert.deepEqual(Buffer.concat([Buffer.from(bande(0,5)),Buffer.from(bande(5,h))]),Buffer.from(doux));
  assert.deepEqual(images(opaque,valeur)(0,h),doux);
  assert(doux[4*centre]>net[4*centre]&&doux[4*centre]<images(libre,0)(0,h)[4*centre]);
}
console.log('Pénombres, transmission de huit couches, transparence, passes et bandes OK');
