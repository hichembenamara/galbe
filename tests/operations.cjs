const assert=require('node:assert/strict');
const vm=require('node:vm');
const lire=nom=>require('node:fs').readFileSync(__dirname+'/../studio/'+nom,'utf8');
const operations="'use strict';\n"+lire('operations.js');
const {preparer,editerFaces}=vm.runInNewContext(lire('rendu.js')+'\n'+operations+'\n({preparer,editerFaces})');

// Le module n'ajoute que la fonction du contrat.
const globaux={};
vm.runInNewContext(operations,globaux);
assert.deepEqual(Object.keys(globaux),['editerFaces']);

// Faces 0-1 : dessous. 2-3 : dessus. 4-5 : y=0. 6-7 : y max. 8-9 : x=0. 10-11 : x max.
const pave=(x,y,z,decalage=0)=>({
  pos:Float64Array.from({length:24},(_,i)=>[x,y,z][i%3]*((i/3|0)>>i%3&1)+decalage),
  faces:Uint32Array.from([0,2,3,0,3,1,4,5,7,4,7,6,0,1,5,0,5,4,2,7,3,2,6,7,0,4,6,0,6,2,1,3,7,1,7,5])});
const unir=(a,b)=>({pos:Float64Array.from([...a.pos,...b.pos]),
  faces:Uint32Array.from([...a.faces,...Array.from(b.faces,i=>i+a.pos.length/3)])});
const volume=({pos,faces})=>{
  let v=0;
  for(let i=0;i<faces.length;i+=3){
    const [a,b,c]=[0,1,2].map(k=>[0,1,2].map(j=>pos[3*faces[i+k]+j]));
    v+=a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]);
  }
  return v/6;
};
// Chaque arête orientée a son opposée, une seule fois : surface fermée, orientée, sans couture.
const fermee=({faces})=>{
  const aretes=new Set();
  for(let i=0;i<faces.length;i+=3) for(let k=0;k<3;k++){
    const cle=faces[i+k]+'>'+faces[i+(k+1)%3];
    assert(!aretes.has(cle));
    aretes.add(cle);
  }
  for(const cle of aretes) assert(aretes.has(cle.split('>').reverse().join('>')));
};
const liste=t=>Array.from(t);
const tous=n=>Array.from({length:n},(_,i)=>i);
const proche=(a,b)=>assert(Math.abs(a-b)<1e-9*Math.max(1,Math.abs(b)),a+' ≠ '+b);
// Rien n'est muté, rien n'est partagé avec l'entrée.
const editer=(mesh,selection,operation,valeur)=>{
  const avant=[liste(mesh.pos),liste(mesh.faces),selection.slice()];
  const r=editerFaces(mesh,selection,operation,valeur);
  assert.deepEqual([liste(mesh.pos),liste(mesh.faces),selection],avant);
  assert(r.pos!==mesh.pos && r.faces!==mesh.faces && r.selection!==selection);
  assert.equal(Object.prototype.toString.call(r.pos),'[object Float64Array]');
  assert.equal(Object.prototype.toString.call(r.faces),'[object Uint32Array]');
  assert.equal(r.pos.buffer===mesh.pos.buffer || r.faces.buffer===mesh.faces.buffer,false);
  return r;
};
const inchange=(mesh,r)=>assert.deepEqual([liste(r.pos),liste(r.faces)],[liste(mesh.pos),liste(mesh.faces)]);

const cube=pave(10,20,30), ilots=unir(cube,pave(5,5,5,50));

// Couronnes sur le cube.
let r=editer(cube,[2],'etendre');
inchange(cube,r);
assert.deepEqual(liste(r.selection),[2,3,4,5,6,7,8,10,11]);
assert.deepEqual(liste(editer(cube,r.selection,'reduire').selection),[2]);
assert.deepEqual(liste(editer(cube,r.selection,'etendre').selection),tous(12));
assert.deepEqual(liste(editer(cube,tous(12),'reduire').selection),tous(12));
assert.deepEqual(liste(editer(cube,[2],'reduire').selection),[]);
// Doublons fondus, ordre croissant.
assert.deepEqual(liste(editer(cube,[3,2,3],'inverser').selection),[2,3]);

// Sélections vides : rien ne change, quelle que soit l'opération.
for(const op of ['etendre','reduire','liees','coplanaires','extruder','supprimer','inverser']){
  r=editer(ilots,[],op,5);
  inchange(ilots,r);
  assert.deepEqual(liste(r.selection),[]);
}

// Îlots : rien ne passe de l'un à l'autre.
assert.deepEqual(liste(editer(ilots,[0],'liees').selection),tous(12));
assert.deepEqual(liste(editer(ilots,[17],'liees').selection),tous(12).map(i=>i+12));
assert.deepEqual(liste(editer(ilots,[0,23],'liees').selection),tous(24));
r={selection:[5]};
for(let i=0;i<4;i++) r=editer(ilots,liste(r.selection),'etendre');
assert.deepEqual(liste(r.selection),tous(12));
assert.deepEqual(liste(editer(ilots,[2],'coplanaires',90).selection),[2,3,4,5,6,7,8,9,10,11]);
// Deux tétraèdres joints par un seul sommet sont liés.
const noeud={pos:Float64Array.from([0,0,0, 1,0,-1, 0,1,-1, -1,-1,-1, 1,0,1, 0,1,1, -1,-1,1]),
  faces:Uint32Array.from([0,2,1, 0,3,2, 0,1,3, 1,2,3, 0,4,5, 0,5,6, 0,6,4, 4,6,5])};
fermee(noeud);
assert.deepEqual(liste(editer(noeud,[3],'liees').selection),tous(8));
assert.deepEqual(liste(editer({pos:new Float64Array(15),faces:Uint32Array.of(0,1,2,3,4,2)},[0],'liees').selection),[0,1]);

// Coplanaires : la tolérance se mesure contre la face de départ.
assert.deepEqual(liste(editer(cube,[2],'coplanaires',0).selection),[2,3]);
assert.deepEqual(liste(editer(cube,[2],'coplanaires',89).selection),[2,3]);
assert.deepEqual(liste(editer(cube,[2,9],'coplanaires',1).selection),[2,3,8,9]);
assert.deepEqual(liste(editer(cube,[2],'coplanaires',90).selection),[2,3,4,5,6,7,8,9,10,11]);
for(const tolerance of [-1,91,NaN,'5',undefined]) assert.throws(()=>editerFaces(cube,[2],'coplanaires',tolerance),/0 à 90 degrés/);
// Une face sans aire reste choisie et n'entraîne rien, même à 90 degrés.
const plat={pos:cube.pos,faces:Uint32Array.from([...cube.faces,4,5,5])};
assert.deepEqual(liste(editer(plat,[12],'coplanaires',90).selection),[12]);
assert.deepEqual(liste(editer(plat,[2],'coplanaires',90).selection),[2,3,4,5,6,7,8,9,10,11]);

// Extrusion du dessus : volume, fermeture, indices conservés, reste immobile.
r=editer(cube,[2,3],'extruder',5);
assert.deepEqual([r.pos.length/3,r.faces.length/3,liste(r.selection)],[12,20,[2,3]]);
proche(volume(r),6000+5*200);
fermee(r);
preparer(r.pos,r.faces);
assert.deepEqual(liste(r.pos.slice(0,24)),liste(cube.pos));
for(const i of liste(r.faces.slice(6,12))) assert.equal(r.pos[3*i+2],35);
assert.deepEqual(liste(r.faces.slice(0,6)),liste(cube.faces.slice(0,6)));
// En creux.
r=editer(cube,[2,3],'extruder',-5);
proche(volume(r),6000-5*200);
fermee(r);
// Un seul triangle : trois murs.
r=editer(cube,[2],'extruder',4);
assert.deepEqual([r.pos.length/3,r.faces.length/3],[11,18]);
proche(volume(r),6000+4*100);
fermee(r);
// Région pliée sur une arête : la normale moyenne est en biais, le volume suit le flux.
r=editer(cube,[2,3,10,11],'extruder',3);
proche(volume(r),6000+3*Math.hypot(200,600));
fermee(r);
preparer(r.pos,r.faces);
// Extrusions enchaînées sur la même sélection.
r=editer(editer(cube,[2,3],'extruder',5),[2,3],'extruder',5);
proche(volume(r),8000);
fermee(r);
// Distance nulle : rien. Région fermée : pas de direction.
inchange(cube,editer(cube,[2,3],'extruder',0));
assert.throws(()=>editerFaces(cube,tous(12),'extruder',1),/Normale moyenne nulle/);
assert.throws(()=>editerFaces(plat,[12],'extruder',1),/Normale moyenne nulle/);
for(const distance of [NaN,Infinity,2e6,'1',undefined]) assert.throws(()=>editerFaces(cube,[2],'extruder',distance),/distance d’extrusion/);
// Sommet partagé par deux volumes : l'autre ne bouge pas, tout reste fermé.
r=editer(noeud,[0,1,2],'extruder',2);
assert.deepEqual([r.pos.length/3,r.faces.length/3],[11,14]);
assert.deepEqual(liste(r.pos.slice(0,21)),liste(noeud.pos));
assert.deepEqual(liste(r.faces.slice(9,24)),liste(noeud.faces.slice(9,24)));
fermee(r);
proche(volume(r),volume(noeud)+2*1.5);
// Feuille ouverte : les bords libres reçoivent aussi leur mur.
const feuille={pos:Float64Array.from([0,0,0, 1,0,0, 0,1,0]),faces:Uint32Array.from([0,1,2])};
r=editer(feuille,[0],'extruder',1);
assert.deepEqual([r.pos.length/3,r.faces.length/3,liste(r.pos.slice(9))],[6,7,[0,0,1, 1,0,1, 0,1,1]]);
// Face en double et face sans aire dans la sélection : pas d'échec.
editer({pos:cube.pos,faces:Uint32Array.from([...cube.faces,4,5,7,4,5,5])},[2,12,13],'extruder',1);

// Suppression : faces et sommets compactés, sélection vidée.
r=editer(cube,[2,3],'supprimer');
assert.deepEqual([r.pos.length/3,r.faces.length/3,liste(r.selection)],[8,10,[]]);
assert.deepEqual(liste(r.faces),[...liste(cube.faces.slice(0,6)),...liste(cube.faces.slice(12))]);
r=editer(ilots,tous(12),'supprimer');
assert.deepEqual([liste(r.pos),liste(r.faces)],[liste(ilots.pos.slice(24)),liste(cube.faces)]);
r=editer(ilots,tous(12).map(i=>i+12),'supprimer');
inchange(cube,r);
assert.throws(()=>editerFaces(cube,tous(12),'supprimer'),/toutes les faces/);

// Inversion : l'orientation seule change.
r=editer(cube,[0],'inverser');
assert.deepEqual([liste(r.faces.slice(0,6)),liste(r.selection)],[[0,3,2,0,3,1],[0]]);
r=editer(cube,tous(12),'inverser');
proche(volume(r),-6000);
fermee(r);
inchange(cube,editerFaces(r,tous(12),'inverser'));

// Validation, en français.
assert.throws(()=>editerFaces(cube,[0],'fondre'),/Opération inconnue/);
for(const s of [[12],[-1],[1.5],['0'],[,0],[NaN]]) assert.throws(()=>editerFaces(cube,s,'etendre'),/triangle absent/);
for(const s of [null,undefined,'0',new Set([0]),Uint32Array.of(0)]) assert.throws(()=>editerFaces(cube,s,'etendre'),/tableau d’indices/);
for(const m of [null,{},{pos:[0,0,0],faces:[]},{pos:new Float32Array(9),faces:new Uint32Array(3)},{pos:cube.pos,faces:Array.from(cube.faces)}])
  assert.throws(()=>editerFaces(m,[],'etendre'),/Maillage attendu/);
assert.throws(()=>editerFaces({pos:new Float64Array(8),faces:new Uint32Array(3)},[],'etendre'),/par trois/);
assert.throws(()=>editerFaces({pos:new Float64Array(9),faces:new Uint32Array(4)},[],'etendre'),/par trois/);
assert.throws(()=>editerFaces({pos:cube.pos,faces:Uint32Array.of(0,1,8)},[],'etendre'),/sommet absent/);
assert.throws(()=>editerFaces({pos:Float64Array.of(0,0,0,1,NaN,0,0,1,0),faces:Uint32Array.of(0,1,2)},[],'etendre'),/nombre fini/);

// Limites : 200000 triangles et 300000 sommets, à l'entrée comme à la sortie.
const grille=n=>{
  const pos=new Float64Array(3*(n+1)*(n+1)), faces=new Uint32Array(6*n*n);
  for(let j=0,o=0;j<=n;j++) for(let i=0;i<=n;i++,o+=3){ pos[o]=i; pos[o+1]=j; }
  for(let j=0,o=0;j<n;j++) for(let i=0;i<n;i++,o+=6){
    const a=j*(n+1)+i;
    faces.set([a,a+1,a+n+2,a,a+n+2,a+n+1],o);
  }
  return {pos,faces};
};
// Un sommet intérieur à la région se déplace sans double : aucun sommet orphelin.
r=editer(grille(2),tous(8),'extruder',1);
assert.deepEqual([r.pos.length/3,r.faces.length/3,r.pos[14]],[17,24,1]);
assert.equal(new Set(r.faces).size,17);
const pleine=grille(316), T=pleine.faces.length/3;
assert.equal(T,199712);
const debut=Date.now();
assert.equal(editerFaces(pleine,tous(T),'coplanaires',0).selection.length,T);
assert.equal(editerFaces(pleine,[0],'coplanaires',0).selection.length,T);
assert.equal(editerFaces(pleine,[0],'liees').selection.length,T);
assert.equal(editerFaces(pleine,[T-1],'etendre').selection.length,7);
assert.equal(editerFaces(pleine,tous(T),'reduire').selection.length,T);
r=editerFaces(pleine,[0],'extruder',1);
assert.deepEqual([r.faces.length/3,r.pos.length/3],[T+6,317*317+3]);
r=editerFaces(pleine,tous(100),'supprimer');
assert.deepEqual([r.faces.length/3,r.selection.length],[T-100,0]);
assert(Date.now()-debut<20000,'opérations trop lentes à la limite');
assert.throws(()=>editerFaces(pleine,tous(T),'extruder',1),/trop lourd/);
assert.throws(()=>editerFaces({pos:pleine.pos,faces:new Uint32Array(3*200001)},[],'etendre'),/trop lourd/);
assert.throws(()=>editerFaces({pos:new Float64Array(3*300001),faces:new Uint32Array(3)},[],'etendre'),/trop lourd/);
editerFaces({pos:new Float64Array(3*300000),faces:new Uint32Array(3*200000)},[0],'etendre');

console.log('operations : tout passe');
