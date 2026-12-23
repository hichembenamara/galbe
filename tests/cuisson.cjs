const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const lire=nom=>fs.readFileSync(path.join(__dirname,'..',nom));
const moteur=lire('portable/moteur.js').toString().replace('/*WASM*/',lire('dist/galbe.wasm').toString('base64'));
const modules=['scene','uv','texture','rendu','normales','animation','elements','modificateurs','attributs','surfaces','cuisson','construction'];
const code=modules.map(m=>lire('studio/'+m+'.js')).join('\n');
const {construireScene,objetScene,primitiveScene,projeterUV,creerAttributs}=vm.runInThisContext(
  '(()=>{'+moteur+'\n'+code+'\nreturn {construireScene,objetScene,primitiveScene,projeterUV,creerAttributs}})()');
const plan=()=>projeterUV(primitiveScene('plan'),'xy');
const detail=objetScene(1,'Source',plan()),cage=objetScene(2,'Cage',plan());
for(let i=0;i<detail.base.pos.length;i+=3)detail.base.pos[i+2]=.12*detail.base.pos[i]+.16*detail.base.pos[i+1];
detail.p[2]=1;
for(let i=0;i<cage.base.uv.length;i+=2)cage.base.uv[i]=1-cage.base.uv[i];
const pixels=new Uint8Array(8*8*3);
for(let y=0;y<8;y++)for(let x=0;x<8;x++)pixels.set([15+16*x,30+19*y,175],3*(8*y+x));
detail.texture={largeur:8,hauteur:8,pixels};
detail.base.attributs=creerAttributs(detail.base);
detail.base.attributs.champs.push({nom:'Patine',mode:'coins',type:'vecteur',valeurs:Float64Array.from(
  {length:detail.base.faces.length*3},(_,i)=>i%3===2?.5:1)});
detail.couleurActive='Patine';
const scene={galbeScene:15,prochainObjet:3,actif:2,objets:[detail,cage]};
const cuisson={action:'cuireSurface',objet:2,source:1,taille:8,distanceMaxMm:8};
const faire=(e=cuisson,s=scene,sim=false)=>construireScene(s,{action:sim?'simuler':'construire',
  ...(sim?{operation:'construire'}:{}),etapes:[e]});
const sim=faire(cuisson,scene,true),fait=faire();
assert.equal(sim.scene,scene);assert.deepEqual(sim.apercu,fait.scene);assert.equal(cage.texture,undefined);assert(detail.visible);
const cible=fait.scene.objets[1],rapport=fait.rapport.etapes[0];
assert.equal(fait.scene.objets[0].visible,false);
assert.equal(cible.base,cage.base);assert.equal(rapport.texelsCouverts,64);assert.equal(rapport.texelsTouches,64);
assert.equal(rapport.texelsManques,0);assert.equal(rapport.texelsHorsUV,0);assert.equal(rapport.repere,'monde-mm');
assert(Math.abs(rapport.distanceMaxMesureeMm-(1+.28*13.125))<1e-8);
const nz=1/Math.sqrt(1+.12**2+.16**2);
const normal=[.12*nz,-.16*nz,nz].map(x=>Math.round(128+127*x));
const bleu=Math.round(255*(1.055*(.5*((175/255+.055)/1.055)**2.4)**(1/2.4)-.055));
for(let y=0;y<8;y++)for(let x=0;x<8;x++){
  const p=3*(8*y+x);
  assert.deepEqual([...cible.texture.pixels.slice(p,p+3)],[15+16*(7-x),30+19*y,bleu]);
  assert.deepEqual([...cible.carteNormale.pixels.slice(p,p+3)],normal);
}
const refaire=faire({...cuisson,remplacer:true,masquerSource:false},fait.scene);
assert.deepEqual(refaire.scene.objets[1].texture,cible.texture);
assert.throws(()=>faire(cuisson,fait.scene),/remplacer/);
assert.throws(()=>faire({...cuisson,taille:1024}),/taille/);
assert.throws(()=>faire({...cuisson,source:2}),/distincts/);
const decalage=faire({...cuisson,distanceMaxMm:.8}).rapport.etapes[0];
assert(decalage.texelsTouches>0&&decalage.texelsManques>0);
assert.equal(decalage.texelsTouches+decalage.texelsManques,64);
const muter=(objet,patch)=>({...scene,objets:scene.objets.map(o=>o===objet?{...o,...patch}:o)});
const surPlan=muter(detail,{base:{...detail.base,pos:plan().pos},carteNormale:{
  largeur:1,hauteur:1,pixels:Uint8Array.of(128,204,230)}});
const normalePeinte=faire(cuisson,surPlan).scene.objets[1].carteNormale.pixels;
assert.deepEqual([...normalePeinte.slice(0,3)],[128,204,230]);
assert.throws(()=>faire(cuisson,muter(detail,{p:[0,0,15]})),/aucun rayon/);
assert.throws(()=>faire(cuisson,muter(cage,{s:[1,2,1]})),/uniforme/);
const uv=Float32Array.from(cage.base.uv);
uv.set(uv.subarray(0,6),6);
assert.throws(()=>faire(cuisson,muter(cage,{base:{...cage.base,uv}})),/chevauchement/);
for(let i=0;i<uv.length;i++)uv[i]=.01*uv[i];
assert.throws(()=>faire(cuisson,muter(cage,{base:{...cage.base,uv}})),/chevauchement/);
const demi=Float32Array.from(cage.base.uv,x=>x*.5);
assert.equal(faire(cuisson,muter(cage,{base:{...cage.base,uv:demi}})).rapport.etapes[0].texelsHorsUV,48);
console.log('Cuisson UV : millimètres monde, albédo sRGB × couleur linéaire, tangentes miroir, simulation et refus OK.');
