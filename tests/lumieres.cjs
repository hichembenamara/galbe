'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
for(const f of ['rendu','camera','lumiere'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+f+'.js','utf8'),{filename:f+'.js'});

const w=61,h=51;
const ortho=projection(w,h,{az:0,el:Math.PI/2,zoom:1,pan:[0,0]},[0,0,0],510);
const perspective=cameraPerspective(w,h,{nom:'Plongée',position:[0,0,500],cible:[0,0,0],roulis:0,focale:32,capteur:36});
const gris={rgb:[140,140,140],metal:0,rough:.8};
const noir={rgb:[0,0,0],intensite:0,sol:false};
const soleil={nom:'Soleil',type:'soleil',rgb:[255,255,255],intensite:1000,position:[0,0,1000],cible:[0,0,0]};
const point={nom:'Lampe',type:'point',rgb:[255,255,255],intensite:1000,position:[0,0,1000]};
const spot={...point,type:'spot',position:[0,0,100],intensite:10,cible:[0,0,0],interieur:15,exterieur:45};
const sommets=[-180,-180,0,180,-180,0,180,180,0,-180,180,0], triangles=[0,1,2,0,2,3];
const dalle=preparer(Float64Array.from(sommets),Uint32Array.from(triangles),true);
function rendu(mesh,lumieres,environnement=noir,cam=ortho,options={}){
  return creerRendu(mesh,cam,{...gris,samples:1,plateau:{lumieres,environnement},...options});
}
const pixel=(img,x,y)=>Array.from(img.subarray(4*(y*w+x),4*(y*w+x)+4));
const mesurer=(mesh,lumieres,x=30,y=25,environnement=noir)=>pixel(rendu(mesh,lumieres,environnement)(0,h),x,y);

// 1 000 lx = 1 000 cd à 1 m ; à 2 m il faut quadrupler l'intensité.
const ref=mesurer(dalle,[soleil]);
assert(ref[0]>100);
assert.deepEqual(mesurer(dalle,[point]),ref);
assert.deepEqual(mesurer(dalle,[{...point,position:[0,0,2000],intensite:4000}]),ref);
assert(mesurer(dalle,[{...point,position:[0,0,2000]}])[0]<ref[0]-40);
assert.deepEqual(mesurer(dalle,[{...soleil,position:[0,0,-10]}]),[0,0,0,255]);

const rouge={...soleil,rgb:[255,0,0]}, bleu={...soleil,rgb:[0,0,255]};
assert.deepEqual(mesurer(dalle,[rouge,bleu]),[ref[0],0,ref[0],255]);
const proche={...point,position:spot.position,intensite:spot.intensite};
assert.deepEqual(mesurer(dalle,[spot],32),mesurer(dalle,[proche],32)); // 11° : cœur.
const penombre=mesurer(dalle,[spot],37)[0]; // 35° : transition.
assert(penombre>0&&penombre<mesurer(dalle,[proche],37)[0]-10);
assert.deepEqual(mesurer(dalle,[spot],42),[0,0,0,255]); // 50° : extérieur.

// Le volet intercepte la lumière qui arrive à 45° sur la dalle et sur le sol virtuel.
const volet=[15,-30,100,85,-30,100,85,30,100,15,30,100];
const double=preparer(Float64Array.from([...sommets,...volet]),Uint32Array.from([...triangles,4,5,6,4,6,7]));
const seul=preparer(Float64Array.from(volet),Uint32Array.from(triangles),true);
const oblique={...soleil,position:[100,0,100]};
assert.equal(mesurer(double,[oblique],25)[0],0);
assert(mesurer(double,[oblique],20)[0]>60);
const sol=rendu(seul,[oblique],{...noir,sol:true},ortho,{solZ:0})(0,h);
assert(pixel(sol,25,25)[0]<pixel(sol,20,25)[0]-60);
assert.equal(mesurer(seul,[oblique],20)[0],0);
assert(mesurer(double,[{...point,position:[0,0,50],intensite:4}],25)[0]>40,
  'Un obstacle derrière la source ponctuelle ne doit pas faire ombre.');

// Le matériau est choisi par triangle indépendamment de l’index objet utilisé pour la sélection.
const matieres=[{...gris,rgb:[200,0,0]},{...gris,rgb:[0,200,0]}];
const peinte={...dalle,palette:[gris],indices:Uint8Array.of(0,0),matieres,indicesMatieres:Uint16Array.of(0,1)};
const image=rendu(peinte,[soleil])(0,h);
assert(pixel(image,38,28)[0]>pixel(image,38,28)[1]+80);
assert(pixel(image,22,22)[1]>pixel(image,22,22)[0]+80);

const cobalt={rgb:[0,0,175],intensite:.6,sol:false};
const eteint={...soleil,intensite:0};
for(const [x,y] of [[30,25],[0,0]]){
  const c=mesurer(dalle,[eteint],x,y,cobalt);
  assert(c[2]>50&&c[0]===0&&c[1]===0);
  assert(mesurer(dalle,[eteint],x,y,{...cobalt,intensite:.2})[2]<c[2]-10);
}

// Le contour perspective correspond aux projections des coins à deux profondeurs.
for(const z of [0,200]){
  const mesh=preparer(Float64Array.from(sommets,(v,i)=>i%3===2?z:v*.5),Uint32Array.from(triangles),true);
  const dessiner=rendu(mesh,[rouge,bleu],cobalt,perspective,{background:'transparent',samples:4});
  const image=dessiner(0,h), x=Math.floor(perspective.projeter([90,0,z])[0]);
  assert.equal(pixel(image,x-2,25)[3],255);
  assert.equal(pixel(image,x+2,25)[3],0);
  assert.deepEqual(Buffer.concat([Buffer.from(dessiner(0,11)),Buffer.from(dessiner(11,h))]),Buffer.from(image));
}

// Un plateau sans source ni environnement conserve la softbox historique.
assert.deepEqual(rendu(dalle,[],undefined,ortho,{plateau:{lumieres:[]}})(0,h),
  creerRendu(dalle,ortho,{...gris,samples:1})(0,h));
console.log('Éclairage photométrique, ombres, matériaux, environnement et projection perspective OK');
