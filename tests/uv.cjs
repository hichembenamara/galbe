const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['rendu','animation','modificateurs','operations','uv','elements','scene','glb'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});

const cube=primitiveScene('cube'),boite=projeterUV(cube,'boite');
const ilots=ilotsUV(boite);
assert.equal(ilots.nombre,6);assert.equal(ilots.aplatis,0);
assert.deepEqual(choisirIlots(ilots,[0,3]),[0,1,2,3]);
assert(boite.uv.every(x=>x>0&&x<1));assert(!cube.uv);
assert.equal(ilotsUV(projeterUV(cube,'xy')).aplatis,8);
for(const [mode,indices] of [['xy',[2,3]],['xz',[4,5]],['yz',[6,7]]]){
  const m=projeterUV(cube,mode,indices);
  assert.equal(ilotsUV(m).aplatis,0);
  assert.deepEqual(m.uv.slice(0,12),boite.uv.slice(0,12));
  assert.deepEqual(new Set(m.uv.slice(6*indices[0],6*indices[0]+12)),new Set([0,1]));
}
assert.throws(()=>projeterUV(cube,'inconnu'));
assert.throws(()=>projeterUV(cube,'xy',[12]));
const plan=projeterUV(primitiveScene('plan'),'xy');
assert.deepEqual([...plan.uv],[0,0,1,0,1,1,0,0,1,1,0,1]);
assert.equal(faceUV(plan.uv,.1,.9),1);assert.equal(faceUV(plan.uv,1.1,.9),-1);
assert.equal(ilotsUV(editerFaces(plan,[1],'inverser')).nombre,1);
const decoupe=contourUV(plan,[0],true);
assert.equal(ilotsUV(decoupe).marques,3);assert.equal(ilotsUV(decoupe).nombre,2);
assert.deepEqual([...decoupe.coutures],[1,1,1,1,0,0]);verifierCoutures(decoupe);
assert.deepEqual(contourUV(decoupe,[0],false),plan);
assert.equal(ilotsUV(contourUV(plan,[0,1],true)).marques,4);
const tp=topologieElements(plan),commune=tp.coins[2],couturee=couturesAretesUV(plan,tp,[commune],true);
assert.deepEqual([...couturee.coutures],[0,0,1,1,0,0]);
assert.equal(couturee.uv,plan.uv);assert.deepEqual([...plan.coutures],[0,0,0,0,0,0]);
assert.deepEqual(discontinuitesUV(plan,tp),[]);
assert.deepEqual(discontinuitesUV(couturee,tp),[]);
assert.equal(ilotsUV(couturee).nombre,2);
assert.deepEqual(couturesAretesUV(couturee,tp,[commune],false),plan);
const retournee=editerFaces(plan,[1],'inverser');
assert.deepEqual(discontinuitesUV(retournee,topologieElements(retournee)),[]);
const decalee={...plan,uv:plan.uv.slice()};for(let i=6;i<12;i++)decalee.uv[i]+=2;
assert.deepEqual(discontinuitesUV(decalee,topologieElements(decalee)),[commune]);
assert.deepEqual(discontinuitesUV(contourUV(decalee,[0],true),topologieElements(decalee)),[commune]);
const triple={...decalee,faces:Uint32Array.from([...plan.faces,0,2,1]),uv:Float32Array.from([...decalee.uv,0,0,1,1,1,0])};
assert.deepEqual(discontinuitesUV(triple,topologieElements(triple)),[]);
assert.equal(discontinuitesUV(boite,topologieElements(boite)).length,12);
const tc=topologieElements(boite),areteCube=tc.coins[0],couturesCube=couturesAretesUV(boite,tc,[areteCube],true);
assert.equal([...couturesCube.coutures].filter(Boolean).length,2);
assert.equal(couturesCube.uv,boite.uv);assert.equal(boite.coutures.some(Boolean),false);
for(const args of [[plan,tp,[],true],[plan,tp,[commune,commune],true],[plan,tp,[-1],true],
  [plan,tp,[tp.aretes.length/2],true],[plan,tp,[.5],true],[plan,tp,'0',true],[plan,tp,[commune],1],
  [{...plan,uv:undefined},tp,[commune],true]])assert.throws(()=>couturesAretesUV(...args));
assert.throws(()=>discontinuitesUV({...plan,uv:undefined},tp));
const bouge=transformerUV(plan,[0],-.25,.25,90,.5);
assert.equal(ilotsUV(bouge).nombre,2);assert.deepEqual(bouge.uv.slice(6),plan.uv.slice(6));
assert.deepEqual([...bouge.uv.slice(0,6)],[.5,.5,.5,1,0,1]);
assert.deepEqual(transformerUV(plan,[],0,0,0,1),plan);
assert.throws(()=>transformerUV(plan,[1],1024,0,0,1));
assert.throws(()=>transformerUV(plan,[],0,0,NaN,1));
assert.throws(()=>transformerUV(plan,[],0,0,0,0));
const grille=rangerUV(decoupe,ilotsUV(decoupe));
assert(grille.uv.every(x=>x>0&&x<1));
assert(Math.max(...grille.uv.slice(0,6))<Math.min(grille.uv[6],grille.uv[8],grille.uv[10]));
assert.equal(ilotsUV(contourUV(grille,[0],false)).nombre,2,'les UV séparées restent séparées');

const epingle=epinglerUV(plan,[0,5],true);
assert.deepEqual(conserverEpinglesUV(epingle,appliquerPile(epingle,[])),epingle);
assert.throws(()=>conserverEpinglesUV(epingle,appliquerPile(epingle,[{type:'subdiviser',axe:'x',actif:true,valeur:1}])),/épingles/);
assert.deepEqual([...epingle.epingles],[1,0,0,0,0,1]);
assert.equal(epingle.uv,plan.uv);assert(!Object.hasOwn(plan,'epingles'));
const libere=epinglerUV(epingle,[0],false);
assert.deepEqual([...libere.epingles],[0,0,0,0,0,1]);assert.equal(epingle.epingles[0],1);
assert.deepEqual(epinglerUV(libere,[5],false),plan);
assert.deepEqual(epinglerUV(plan,[2],false),plan);
for(const args of [[plan,[],true],[plan,[0,0],true],[plan,[-1],true],
  [plan,[6],true],[plan,[.5],true],[plan,Array(1),true],[plan,new Uint8Array([0]),true],
  [plan,['0'],true],[plan,[0],1],[plan,[0]],[cube,[0],true]])assert.throws(()=>epinglerUV(...args));
for(const m of [projeterUV(epingle,'boite'),transformerUV(epingle,[],1,1,0,1),rangerUV(epingle,ilotsUV(epingle))]){
  assert.notDeepEqual(m.uv,epingle.uv);assert.equal(m.epingles,epingle.epingles);
}

const a=objetScene(1,'Cube',cube),b=objetScene(2,'Damier',grille);
b.damier=true;b.p=[45,1,0];b.r=[0,0,30];b.parent=1;
b.pile=[{type:'subdiviser',axe:'x',actif:true,valeur:1}];
b.cles=[0,1].map(t=>({t,p:b.p,s:b.s,r:[0,0,30+10*t]}));
const s={galbeScene:2,actif:2,objets:[a,b]};
const json=ecrireScene(s);
assert.deepEqual(lireScene(json),s);assert.equal(ecrireScene(lireScene(json)),json);
const c=objetScene(2,'Épinglé',epinglerUV(grille,[0,5],true));
const v3={...s,galbeScene:versionScene([a,c]),objets:[a,c]},json3=ecrireScene(v3);
assert.equal(v3.galbeScene,3);assert.deepEqual(lireScene(json3),v3);
assert.equal(ecrireScene(lireScene(json3)),json3);
for(const masque of [null,{},[],[1],[1,0,0,0,0,0,0],[0,0,0,0,0,0],
  [1,2,0,0,0,0],[1,256,0,0,0,0],[1,0,-1,0,0,0],[1,.5,0,0,0,0],
  [1,null,0,0,0,0],[1,'0',0,0,0,0],[1,true,0,0,0,0]]){
  const mauvais=JSON.parse(json3);mauvais.objets[1].base.epingles=masque;
  assert.throws(()=>lireScene(JSON.stringify(mauvais)),/Épingles UV invalides/);
}
for(const corrompre of [s=>s.galbeScene=1,s=>s.galbeScene=2,s=>delete s.objets[1].base.epingles,
  s=>s.objets[0].base.epingles=Array(36).fill(1)]){
  const mauvais=JSON.parse(json3);corrompre(mauvais);
  assert.throws(()=>lireScene(JSON.stringify(mauvais)));
}
for(const mauvais of [{...c.base,epingles:[...c.base.epingles]},
  {...c.base,epingles:Uint8Array.of(1)}, {...c.base,epingles:new Uint8Array(6)},
  {...c.base,epingles:Uint8Array.of(1,2,0,0,0,0)}, {...c.base,uv:undefined}]){
  assert.throws(()=>baseScene(mauvais));
  const scene={...v3,objets:[a,{...c,base:mauvais}]};
  assert.throws(()=>ecrireScene(scene));assert.throws(()=>historiqueScene().changer(scene));
}
for(const corrompre of [o=>o.base.uv.pop(),o=>o.base.uv[0]=null,o=>o.base.uv[2]=1025,
  o=>o.base.coutures.pop(),o=>o.base.coutures[2]=0,o=>o.base.coutures[2]=256,
  o=>delete o.base.uv,o=>o.damier=1,o=>o.base.surprise=true]){
  const mauvaise=JSON.parse(json);corrompre(mauvaise.objets[1]);
  assert.throws(()=>lireScene(JSON.stringify(mauvaise)));
}
assert.throws(()=>lireScene(json.replace('"galbeScene":2','"galbeScene":1')));
const h=historiqueScene();
const ancien=lireScene(fs.readFileSync(__dirname+'/../examples/Aster.galbescene','utf8'));
assert.equal(ancien.galbeScene,1);assert.equal(ancien.objets.length,53);
h.changer(ancien);h.changer(s);
const objets=h.evaluer(.3),joint=reunirScene(objets);
assert.equal(objets[1].uv.length,48);assert.equal(h.evaluer(.3,2)[1].uv.length,12);
assert.deepEqual(joint.uv.slice(72),objets[1].uv);assert.deepEqual(joint.coutures.slice(36),objets[1].coutures);
assert.deepEqual(baseScene(objets[1]).uv,appliquerPile(grille,b.pile).uv);
verifierCoutures(joint);
h.annuler();assert.equal(h.scene,ancien);h.retablir();assert.equal(h.scene,s);
h.changer(v3);
const sansEpingles={...c,base:epinglerUV(c.base,[0,5],false)},objetsLibres=[a,sansEpingles];
h.changer({...v3,galbeScene:versionScene(objetsLibres),objets:objetsLibres});
assert.equal(h.scene.galbeScene,2);assert(!Object.hasOwn(h.scene.objets[1].base,'epingles'));
h.annuler();assert.equal(h.scene,v3);h.retablir();assert.equal(h.scene.galbeScene,2);
for(const bytes of [exporterGLB(objets),exporterSceneAnimee(s)]){
  const glb=Buffer.from(bytes),g=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)));
  assert.equal(g.meshes[0].primitives[0].attributes.TEXCOORD_0,undefined);
  const accessor=g.meshes[1].primitives[0].attributes.TEXCOORD_0;
  assert.equal(g.accessors[accessor].type,'VEC2');assert.equal(g.images.length,1);
}
console.log('UV OK, projections, îlots, coutures, épingles, historique, validation, Aster v1 et scènes v2/v3.');
