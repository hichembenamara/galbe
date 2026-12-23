const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const lire=nom=>fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8');
const editer=vm.runInNewContext(lire('operations')+'\nediterFaces');
const appliquer=vm.runInNewContext(lire('modificateurs')+'\nappliquerPile');

const pos=Float64Array.of(0,0,0, 2,0,0, 2,2,0, 0,2,0);
const faces=Uint32Array.of(0,1,2, 0,2,3);
const uv=Float32Array.of(0,0, 2,0, 2,2, 4,4, 6,6, 4,6);
const coutures=Uint8Array.of(0,0,1, 1,0,0);
const mesh={pos,faces,uv,coutures};
const avant=Object.values(mesh).map(a=>[...a]);
const etape=(type,valeur,axe='x')=>({type,valeur,axe,actif:true});

function verifier(r, valeursUV, marques){
  assert.equal(Object.prototype.toString.call(r.uv),'[object Float32Array]');
  assert.equal(Object.prototype.toString.call(r.coutures),'[object Uint8Array]');
  assert.notEqual(r.uv.buffer,uv.buffer);
  assert.notEqual(r.coutures.buffer,coutures.buffer);
  assert.equal(r.uv.length,2*r.faces.length);
  assert.equal(r.coutures.length,r.faces.length);
  assert(r.uv.every(u=>Math.abs(u)<=1024));
  if(valeursUV) assert.deepEqual([...r.uv],[...valeursUV]);
  if(marques) assert.deepEqual([...r.coutures],[...marques]);
  const aretes=new Map();
  for(let i=0;i<r.faces.length;i++){
    const a=r.faces[i], b=r.faces[i-i%3+(i+1)%3];
    const cle=Math.min(a,b)+','+Math.max(a,b);
    const marque=r.coutures[i];
    assert(marque===0 || marque===1);
    if(aretes.has(cle)) assert.equal(marque,aretes.get(cle),cle);
    aretes.set(cle,marque);
  }
}

for(const op of ['etendre','reduire','liees','coplanaires','extruder'])
  verifier(editer(mesh,[0],op,0),uv,coutures);
verifier(editer(mesh,[0],'supprimer'),uv.slice(6),coutures.slice(3));
verifier(editer(mesh,[1],'supprimer'),uv.slice(0,6),coutures.slice(0,3));
const uInverse=[0,0, 2,2, 2,0, 4,4, 4,6, 6,6];
const cInverse=[1,0,0, 0,0,1];
verifier(editer(mesh,[0,1],'inverser'),uInverse,cInverse);
const inverse=editer(mesh,[0],'inverser');
verifier(inverse,[...uInverse.slice(0,6),...uv.slice(6)],[1,0,0,1,0,0]);
verifier(editer(inverse,[0],'inverser'),uv,coutures);

const mur=[0,0, 1,0, 1,1, 0,0, 1,1, 0,1], bord=[1,1,0,0,1,1];
for(const distance of [-3,3]){
  verifier(editer(mesh,[0],'extruder',distance),
    [...uv,...mur,...mur,...mur],[1,1,1,1,0,0,...bord,...bord,...bord]);
}
verifier(editer(mesh,[0,1],'extruder',3),
  [...uv,...mur,...mur,...mur,...mur],[1,1,1,1,1,1,...bord,...bord,...bord,...bord]);
verifier(editer({...mesh,coutures:new Uint8Array(6)},[0,1],'extruder',3),
  [...uv,...mur,...mur,...mur,...mur],[1,1,0,0,1,1,...bord,...bord,...bord,...bord]);
// Une jonction multiple conserve ses marques même après inversion d'un seul côté.
const jonction={pos,faces:Uint32Array.of(...faces,2,0,1),
  uv:Float32Array.of(...uv,8,8, 8,6, 10,6),
  coutures:Uint8Array.of(...coutures,1,0,0)};
verifier(editer(jonction,[1],'inverser'),null,[0,0,1, 0,0,1, 1,0,0]);
verifier(editer(jonction,[0,2],'extruder',3));
verifier(appliquer(jonction,[etape('subdiviser',1)]));

verifier(appliquer(mesh,[]),uv,coutures);
for(const [type,valeur] of [['lisser',1],['torsion',45],['courber',90],['effiler',15]])
  verifier(appliquer(mesh,[etape(type,valeur)]),uv,coutures);
verifier(appliquer(mesh,[etape('reseau',3)]),[...uv,...uv,...uv],[...coutures,...coutures,...coutures]);
verifier(appliquer(mesh,[etape('miroir',0)]),[...uv,...uInverse],[...coutures,...cInverse]);

const fin=appliquer(mesh,[etape('subdiviser',1)]);
verifier(fin,[
  0,0, 1,0, 1,1, 1,0, 2,0, 2,1, 1,1, 2,1, 2,2, 1,0, 2,1, 1,1,
  4,4, 5,5, 4,5, 5,5, 6,6, 5,6, 4,5, 5,6, 4,6, 5,5, 5,6, 4,5
],[0,0,1, 0,0,0, 0,0,1, 0,0,0, 1,0,0, 1,0,0, 0,0,0, 0,0,0]);
const double=appliquer(mesh,[etape('subdiviser',2)]);
verifier(double);
assert.equal(double.coutures.reduce((n,s)=>n+s,0),8);
verifier(double,appliquer(fin,[etape('subdiviser',1)]).uv);
verifier(appliquer(editer(mesh,[0],'extruder',2),[etape('miroir',0),etape('subdiviser',2)]));

assert.deepEqual(Object.values(mesh).map(a=>[...a]),avant);
for(const r of [editer({pos,faces},[0],'inverser'),appliquer({pos,faces},[etape('subdiviser',1)])]){
  assert.equal(Object.hasOwn(r,'uv'),false);
  assert.equal(Object.hasOwn(r,'coutures'),false);
}
console.log('Coins UV : sélection, édition, extrusion et pile vérifiées.');
