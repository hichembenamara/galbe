const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const lire=nom=>fs.readFileSync(path.join(__dirname,'..',nom));
const moteur=lire('portable/moteur.js').toString().replace('/*WASM*/',lire('dist/galbe.wasm').toString('base64'));
const modules=['scene','uv','texture','rendu','normales','animation','elements','modificateurs','attributs','surfaces','cuisson','construction'];
const code=modules.map(m=>lire('studio/'+m+'.js')).join('\n');
const {construireScene,objetScene,primitiveScene,projeterUV}=vm.runInThisContext(
  '(()=>{'+moteur+'\n'+code+'\nreturn {construireScene,objetScene,primitiveScene,projeterUV}})()');
const plan=()=>projeterUV(primitiveScene('plan'),'xy');

const occlusion={rayonMm:1,echantillons:16};
const source=objetScene(1,'Patine',plan()),cage=objetScene(2,'Disque',plan());
source.rgb=[255,255,255];cage.p[2]=.1;cage.s=[.2,.2,.2];
const scene={galbeScene:8,prochainObjet:3,actif:2,objets:[source,cage]};
const faire=(options,sim=false)=>construireScene(scene,{action:sim?'simuler':'construire',
  ...(sim?{operation:'construire'}:{}),etapes:[{action:'cuireSurface',objet:2,source:1,taille:16,distanceMaxMm:.2,...options}]});
const piece=r=>r.scene.objets[1],bilan=r=>r.rapport.etapes[0];
assert.deepEqual(faire({occlusion}).scene,faire({}).scene);
// Plafond à mi-rayon. La fraction de ciel visible pondérée par le cosinus vaut (1/2)².
const sol=source.base;
source.base={pos:Float64Array.of(...sol.pos,...sol.pos.map((v,i)=>i%3===2?.5:v)),
  faces:Uint32Array.of(...sol.faces,...sol.faces.map(f=>f+4))};
const ombre=faire({occlusion}),simulation=faire({occlusion},true);
assert.equal(simulation.scene,scene);assert.deepEqual(simulation.apercu,ombre.scene);
assert.deepEqual(bilan(ombre).occlusion,{...occlusion,intensite:1,rayons:4096,visibiliteMin:.25,visibiliteMoyenne:.25});
assert(piece(ombre).texture.pixels.every(x=>x===137));
assert.deepEqual(faire({occlusion:{...occlusion,intensite:0}}).scene,faire({}).scene);
const avant=JSON.stringify(scene);
assert.throws(()=>faire({occlusion:{}}));
for(const o of [null, {rayonMm:0},{echantillons:3},{echantillons:65},{echantillons:4.5},{intensite:-1},{intensite:1.1},{extra:true}])
  assert.throws(()=>faire({occlusion:o===null?null:{...occlusion,...o}}));
for(const margePx of [-1,.5,33,null])assert.throws(()=>faire({margePx}),/marge/);
assert.throws(()=>faire({taille:512,occlusion:{...occlusion,echantillons:17}}),/Budget/);
assert.equal(JSON.stringify(scene),avant);
// Deux îlots séparés par trois colonnes. À distance égale, le premier texel l'emporte.
source.base=sol;
source.texture={largeur:2,hauteur:1,pixels:Uint8Array.of(255,10,5,20,5,255)};
for(let i=0;i<sol.pos.length;i+=3)sol.pos[i+2]=.005*sol.pos[i];
const a=plan(),ilot=(dx)=>a.uv.map((v,i)=>(4*v+(i%2?6:dx))/16);
cage.base={pos:Float64Array.of(...a.pos.map((v,i)=>i%3?v:v-24),...a.pos.map((v,i)=>i%3?v:v+24)),
  faces:Uint32Array.of(...a.faces,...a.faces.map(f=>f+4)),uv:Float32Array.of(...ilot(2),...ilot(9)),coutures:Uint8Array.of(...a.coutures,...a.coutures)};
const brut=faire({}),dilate=faire({margePx:3});
assert.deepEqual(dilate,faire({margePx:3}));
const ids=Array.from({length:256},(_,p)=>p),zone=ids.filter(p=>p>=96&&p<160&&
  ((p%16>=2&&p%16<6)||(p%16>=9&&p%16<13)));
assert.equal(bilan(brut).texelsCouverts,zone.length);assert.equal(bilan(dilate).texelsTouches,zone.length);
let copies=0;
const pixel=(r,canal,p)=>piece(r)[canal].pixels.slice(3*p,3*p+3);
assert.notDeepEqual(pixel(brut,'texture',98),pixel(brut,'texture',105));
for(const p of ids){
  const dist=q=>(p%16-q%16)**2+((p>>4)-(q>>4))**2;
  const q=zone.reduce((x,y)=>dist(y)<dist(x)?y:x);
  if(p!==q&&dist(q)<=9)copies++;
  for(const canal of ['texture','carteNormale'])
    assert.deepEqual(pixel(dilate,canal,p),pixel(brut,canal,dist(q)<=9?q:p));
}
assert.equal(bilan(dilate).texelsDilates,copies);
console.log('Occlusion analytique, deux îlots, marges et refus atomiques OK.');
