const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['rendu','animation','modificateurs','operations','uv','scene','elements','boucles','attributs','attributs-pile','trianguler','polygones','import','catmull'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});
const wasm=fs.readFileSync(process.env.GALBE_WASM||__dirname+'/../dist/galbe.wasm');
vm.runInThisContext(fs.readFileSync(__dirname+'/../portable/moteur.js','utf8').replace('/*WASM*/',wasm.toString('base64')));


const source=`v 0 0 0
v 4 0 0
v 5 2 0
v 2 1 0
v 0 3 0
v 8 0 0
v 9 0 0
v 9 1 0
v 8 1 0
f 1 2 3 4 5
f 6 7 8
f 6 8 9`;
const base=lireOBJ(source,true),matieres=Uint8Array.of(2,2,2,1,0);
base.pos[2]=0.5;
for(let n=1;n<=3;n++){
  const {base:sortie,rapport}=subdiviserCatmull(base,n,[],0,undefined,undefined,matieres);
  assert.equal(rapport.polygonesOBJ,3);
  assert.equal(rapport.ngons,1);
  assert.equal(rapport.trianglesSeuls,2);
  assert.equal(sortie.faces.length/3,22*4**(n-1));
  assert.deepEqual([...sortie.affectation],[2,1,0].flatMap((m,i)=>new Array((i?6:10)*4**(n-1)).fill(m)));
  verifierAttributs(sortie,false,true);
  assert.equal(parcourirPolygonesOBJ(sortie,({bords})=>assert.equal(bords.length,4),0,Infinity,true),
    sortie.faces.length/6);
}
const topo=quadsBoucles(base),diagonale=topo.coins[topo.oppose.findIndex((o,c)=>c<9&&o>=0)];
assert.throws(()=>subdiviserCatmull(base,1,[diagonale]),/pli/);
assert.throws(()=>subdiviserCatmull(base,1,[],0,undefined,undefined,Uint8Array.of(1,2,2,0,1)),/Matières/);
assert.throws(()=>subdiviserCatmull(base,1,[],0,{triangles:21,sommets:100}),/budget/);
const quad=lireOBJ(`v 0 0 0
v 2 0 0
v 2 2 0
v 0 2 0
vt 0 0
vt 1 0
vt 1 1
vt 0 1
f 1/1 2/2 3/3 4/4`,true);
quad.pos[2]=0.5;
const coin=quadsBoucles(quad).oppose.indexOf(-1);
quad.coutures[coin]=1;
const enfant=subdiviserCatmull(quad,1,[],1);
assert.equal(enfant.rapport.ilotsApres,1);
assert.equal(enfant.base.coutures.reduce((a,b)=>a+b),2);
const petitsEnfants=subdiviserCatmull(enfant.base,1,[],4);
assert.deepEqual(petitsEnfants.base.pos,subdiviserCatmull(quad,2,[],1).base.pos);
const epaisseur={type:'solidifier',actif:true,axe:'z',valeur:.08};
assert.throws(()=>appliquerPile(base,[epaisseur]),/plus de quatre/);
const cc={type:'catmullClark',valeur:1,actif:true,axe:'z',attendu:1};
const tole=appliquerPile(quad,[cc,epaisseur],false,undefined,Uint8Array.of(1,1));
assert.equal(tole.faces.length,16*6);
assert.equal(parcourirPolygonesOBJ(tole,({sommets})=>assert.equal(sommets.length,4)),16);
assert(tole.affectation.every(x=>x===1));
assert.equal(ilotsUV(tole).nombre,10);assert.equal(ilotsUV(tole).aplatis,0);
verifierAttributs(tole,false,true);
verifierCoutures(tole);
assert.equal(subdiviserCatmull(tole,1,[],16).base.faces.length,64*6);
const plan=primitiveScene('plan');
const separe=subdiviserCatmull(plan,1,[],0,undefined,undefined,Uint8Array.of(2,3));
assert.equal(separe.rapport.trianglesSeuls,2);
assert.deepEqual([...separe.base.affectation],[2,2,2,2,2,2,3,3,3,3,3,3]);
console.log('Catmull-Clark : contours OBJ gauchis, triangles distincts, plis, budgets et matières OK.');
