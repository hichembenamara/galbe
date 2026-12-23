const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=['rendu','camera','animation','modificateurs','uv','scene','plateau'].map(n=>
  fs.readFileSync(__dirname+'/../studio/'+n+'.js','utf8')).join('\n');
const {cameraPerspective,mesurerCadrage,primitiveScene,objetScene,versionScene}=vm.runInThisContext(
  '(()=>{'+source+'\nreturn {cameraPerspective,mesurerCadrage,primitiveScene,objetScene,versionScene}})()');
const proche=(a,b)=>assert(Math.abs(a-b)<1e-8,`${a} au lieu de ${b}`);
const vecteur=(a,b)=>{assert.equal(a.length,b.length);a.forEach((v,i)=>proche(v,b[i]))};
const camera={nom:'Face',position:[0,-100,0],cible:[0,0,0],focale:36,capteur:36,roulis:0};
for(const position of [[0,-100,0],[34,19,27],[0,0,40],[0,0,-40],[1e-12,0,-40]]){
  for(const roulis of [0,90,-17])for(const focale of [24,80]){
    const c=cameraPerspective(320,240,{...camera,position,roulis,focale});
    assert.equal(c.perspective,true);
    vecteur(c.projeter(camera.cible),[160,120,Math.hypot(...position)]);
    for(const [x,y] of [[0,0],[160,120],[302.4,116.5]]){
      const {origine,direction}=c.rayon(x,y);
      vecteur(origine,position);proche(Math.hypot(...direction),1);
      const p=origine.map((v,i)=>v+52*direction[i]),[u,v,d]=c.projeter(p);
      vecteur([u,v],[x,y]);assert(d>0&&d<=52+1e-10);
    }
  }
}
const face=cameraPerspective(320,240,camera);
vecteur(face.droite,[1,0,0]);vecteur(face.haut,[0,0,1]);vecteur(face.avant,[0,-1,0]);
vecteur(face.projeter([50,0,0]),[320,120,100]);
vecteur(face.projeter([50,100,0]),[240,120,200]);
vecteur(face.projeter([0,-110,0]),[160,120,-10]);
assert.deepEqual(face.projeter(camera.position),[null,null,0]);
vecteur(cameraPerspective(320,240,{...camera,roulis:90}).projeter([10,0,0]),[160,152,100]);
vecteur(cameraPerspective(320,240,{...camera,focale:72}).projeter([50,100,0]),[320,120,200]);
for(const z of [-1,1]){
  const c=cameraPerspective(320,240,{...camera,position:[0,0,z]});
  vecteur(c.droite,[1,0,0]);vecteur(c.haut,[0,z,0]);
}
for(const modif of [{position:camera.cible},{position:[1,NaN,2]},{cible:[1,0]},{focale:0},{capteur:-1},{roulis:null}]){
  assert.throws(()=>cameraPerspective(320,240,{...camera,...modif}));
}
assert.throws(()=>cameraPerspective(0,240,camera));

const parent=objetScene(1,'Parent caché',primitiveScene('plan'));
parent.visible=false;
parent.cles=[0,2].map(t=>({t,p:[t*5,0,0],r:[0,0,0],s:[1,1,1]}));
const cube=objetScene(2,'Cube',primitiveScene('cube'));cube.parent=1;
const objets=[parent,cube],plateau={camera,lumieres:[]};
const scene={galbeScene:versionScene(objets,3,plateau),actif:2,prochainObjet:3,objets,plateau};
const initiale=structuredClone(scene);
const mesurer=(q={},s=scene)=>mesurerCadrage(s,{action:'mesurerCadrage',...q});
const {rapport,scene:originale}=mesurer({largeur:320,temps:2,margePx:60,
  points:[[0,0,0],[51,0,0],[0,-110,0],[0,-100,0]]});
assert.equal(originale,scene);assert.deepEqual(scene,initiale);
assert.deepEqual([rapport.camera,rapport.largeur,rapport.hauteur,rapport.temps],['Face',320,240,2]);
const [m]=rapport.objets;assert.equal(rapport.objets.length,1);
assert.deepEqual([m.id,m.sommets,m.horsCadre,m.derriere],[2,8,0,0]);
assert.deepEqual(m.profondeursMm,[85,115]);
vecteur(m.bornesPx.min,[160-320*5/85,120-320*15/85]);
vecteur(m.bornesPx.max,[160+320*25/85,120+320*15/85]);
assert.deepEqual(rapport.points.map(p=>p.dansCadre),[true,false,false,false]);
assert.deepEqual(rapport.points.map(p=>p.ecran?.[0]??null),[160,323.2,null,null]);
assert.deepEqual(rapport.points.map(p=>p.profondeurMm),[100,100,-10,0]);
assert.deepEqual(JSON.parse(JSON.stringify(rapport)),rapport);
assert.equal(mesurer().rapport.hauteur,480);assert.equal(mesurer({largeur:19}).rapport.hauteur,14);
assert.throws(()=>mesurer({largeur:320,temps:2,margePx:70}),/marge/);
for(const [y,derriere] of [[-100,4],[-150,8]]){
  const derriereScene={...scene,objets:[parent,{...cube,p:[0,y,0]}]};
  const [m]=mesurer({},derriereScene).rapport.objets;
  assert.equal(m.derriere,derriere);assert.equal(m.horsCadre,8);
  assert.equal(m.bornesPx===null,derriere===8);assert(m.profondeursMm[0]<0);
  assert.throws(()=>mesurer({margePx:0},derriereScene),/marge/);
  assert.deepEqual(JSON.parse(JSON.stringify(m)),m);
}
for(const q of [{largeur:15},{largeur:4097},{largeur:36.5},{temps:-.1},{temps:11},{temps:null},
  {margePx:-1},{margePx:Infinity},{points:null},{points:Array(129).fill([0,0,0])},
  {points:[[0,Infinity,0]]},{points:[[1,2]]},{supprimer:true},{action:'autre'}])assert.throws(()=>mesurer(q));
assert.throws(()=>mesurer({}, {...scene,plateau:undefined}),/Caméra/);
console.log('Caméra perspective et mesure de cadrage OK — rayons, profondeurs, roulis, pôles, optiques, animation et marges.');
