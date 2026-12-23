const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['rendu','animation','modificateurs','operations','uv','scene','elements','boucles'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});

const arete=(base,a,b)=>{
  const {aretes}=topologieElements(base);
  for(let e=0;e<aretes.length/2;e++)if(aretes[2*e]===Math.min(a,b)&&aretes[2*e+1]===Math.max(a,b))return e;
  throw Error('arête absente '+a+'-'+b);
};
const paires=(base,ids)=>{const {aretes}=topologieElements(base);return ids.map(e=>aretes[2*e]+'-'+aretes[2*e+1]).sort()};
// Surface fermée et orientée : chaque arc a son inverse, une seule fois.
const ferme=base=>{
  const arcs=new Set();
  for(let i=0;i<base.faces.length;i++){
    const cle=base.faces[i]+','+base.faces[suivantUV(i)];
    assert(!arcs.has(cle));arcs.add(cle);
  }
  for(const arc of arcs)assert(arcs.has(arc.split(',').reverse().join(',')));
  assert.equal(base.pos.length/3-arcs.size/2+base.faces.length/3,2);
};
const coupe=(base,...args)=>{
  const avant=structuredClone(base),r=couperBoucle(base,...args);
  assert.deepEqual(base,avant);assert.deepEqual(couperBoucle(base,...args),r);
  for(let i=0;i<r.base.faces.length;i+=3)verifierTriangleElements(r.base.pos,...r.base.faces.slice(i,i+3));
  return r;
};

// Cube : l'anneau fait le tour par les quatre arêtes parallèles, la boucle s'arrête aux coins à trois arêtes.
const cube=primitiveScene('cube'),vertical=arete(cube,0,4);
assert.deepEqual(paires(cube,selectionBoucle(cube,vertical,'anneau')),['0-4','1-5','2-6','3-7']);
assert.deepEqual(selectionBoucle(cube,vertical,'boucle'),[vertical]);
assert.throws(()=>selectionBoucle(cube,arete(cube,4,6),'anneau'),/diagonale/);
assert.throws(()=>couperBoucle(cube,arete(cube,4,6)),/diagonale/);
const c1=coupe(cube,vertical,1,.25);
assert.equal(c1.base.pos.length,36);assert.equal(c1.base.faces.length,60);assert.equal(c1.selection.length,4);
ferme(c1.base);
for(let i=8;i<12;i++)assert.equal(c1.base.pos[3*i+2],-7.5);
// La sélection rendue est une boucle fermée reconnue comme telle après coupe.
assert.deepEqual(selectionBoucle(c1.base,c1.selection[0],'boucle'),c1.selection);
// Recoupe du résultat : l'anneau transversal passe par l'arête neuve et compte toujours quatre quads par tour.
const c2=coupe(c1.base,arete(c1.base,0,1),3);
assert.equal(c2.selection.length,3*6);assert.equal(c2.base.faces.length/3,20+2*3*6);ferme(c2.base);
const c3=coupe(c1.base,arete(c1.base,0,8),2);
assert.equal(c3.selection.length,8);ferme(c3.base);
for(const i of [12,14,16,18])assert.equal(c3.base.pos[3*i+2],-12.5);

// Plan : anneau de bord à bord, boucle sur le contour, coupe mesurée depuis le sommet de plus petit indice.
const plan=primitiveScene('plan'),bas=arete(plan,0,1);
assert.deepEqual(paires(plan,selectionBoucle(plan,bas,'anneau')),['0-1','2-3']);
assert.equal(selectionBoucle(plan,bas,'boucle').length,4);
const p1=coupe(plan,bas,1,.25);
assert.deepEqual([...p1.base.pos.slice(12)],[-7.5,-15,0,-7.5,15,0]);
assert.deepEqual(paires(p1.base,p1.selection),['4-5']);
// Grille plane 2×2 : tout est coplanaire, les diagonales se retrouvent par leur longueur.
const p2=coupe(p1.base,p1.selection[0]);
assert.equal(p2.base.faces.length,24);assert.equal(p2.selection.length,2);
assert.deepEqual(selectionBoucle(p2.base,p2.selection[0],'boucle'),p2.selection);
assert.deepEqual(selectionBoucle(p2.base,arete(p2.base,4,6),'boucle'),[arete(p2.base,4,6),arete(p2.base,5,6)].sort((a,b)=>a-b));
assert.equal(selectionBoucle(p2.base,arete(p2.base,0,4),'boucle').length,8);
assert.equal(selectionBoucle(p2.base,arete(p2.base,0,4),'anneau').length,3);

// Cylindre : anneau des génératrices, boucle du bord, refus quand l'anneau bute sur les éventails.
const cyl=primitiveScene('cylindre',8),generatrice=arete(cyl,0,9),bord=arete(cyl,0,1);
assert.equal(selectionBoucle(cyl,generatrice,'anneau').length,8);
assert.deepEqual(selectionBoucle(cyl,generatrice,'boucle'),[generatrice]);
assert.deepEqual(paires(cyl,selectionBoucle(cyl,bord,'boucle')),['0-1','0-7','1-2','2-3','3-4','4-5','5-6','6-7']);
assert.deepEqual(paires(cyl,selectionBoucle(cyl,arete(cyl,8,0),'boucle')),['0-8','4-8']);
assert.deepEqual(paires(cyl,selectionBoucle(cyl,bord,'anneau')),['0-1','9-10']);
assert.throws(()=>couperBoucle(cyl,bord),/pas un quad/);
assert.throws(()=>couperBoucle(cyl,arete(cyl,8,0)),/Aucun quad|pas un quad/);
const y=coupe(cyl,generatrice,2);
assert.equal(y.base.pos.length/3,18+16);assert.equal(y.base.faces.length/3,32+32);assert.equal(y.selection.length,16);ferme(y.base);
const tour=selectionBoucle(y.base,y.selection[0],'boucle');
assert.equal(tour.length,8);assert(tour.every(e=>y.selection.includes(e)));
assert.equal(selectionBoucle(y.base,arete(y.base,0,18),'boucle').length,3);
const grand=primitiveScene('cylindre',128);
assert.equal(couperBoucle(grand,arete(grand,0,129),8).selection.length,8*128);

// UV par coin et coutures : interpolation exacte d'une carte affine, coutures héritées par les moitiés.
const carte={...plan,uv:Float32Array.from([...plan.faces].flatMap(i=>[(plan.pos[3*i]+15)/30,(plan.pos[3*i+1]+15)/30])),coutures:new Uint8Array([1,0,0,0,0,0])};
const u1=coupe(carte,bas,1,.25),u2=coupe(u1.base,u1.selection[0],3);
for(const {base} of [u1,u2]){
  assert(base.uv instanceof Float32Array);assert.equal(base.uv.length,2*base.faces.length);
  for(let i=0;i<base.faces.length;i++)for(let k=0;k<2;k++)
    assert(Math.abs(base.uv[2*i+k]-(base.pos[3*base.faces[i]+k]+15)/30)<1e-6);
  verifierCoutures(base);
}
assert.equal(u1.base.coutures.reduce((a,b)=>a+b),2);assert.equal(u2.base.coutures.reduce((a,b)=>a+b),2);
// Carte fendue le long de la diagonale : refus plutôt qu'une interpolation arbitraire.
const fendue={...carte,uv:carte.uv.map((v,i)=>i<6?v:v+.25)};
assert.throws(()=>couperBoucle(fendue,bas),/UV discontinus/);
// Cube déplié en boîte : les coins portent des UV distincts par face, la coupe les garde face par face.
const boite=projeterUV(cube,'boite'),b1=coupe(boite,vertical);
assert.equal(b1.base.uv.length,2*b1.base.faces.length);verifierCoutures(b1.base);

// Refus explicites.
assert.throws(()=>selectionBoucle(cube,vertical,'tour'),/Type/);
for(const i of [-1,18,1.5,'0',undefined])assert.throws(()=>selectionBoucle(cube,i,'boucle'),/Arête inconnue/);
assert.throws(()=>couperBoucle(cube,99),/Arête inconnue/);
for(const n of [0,9,1.5,'2'])assert.throws(()=>couperBoucle(cube,vertical,n),/Entre 1 et 8/);
for(const p of [0,1,-1,NaN,'0.5'])assert.throws(()=>couperBoucle(cube,vertical,1,p),/Position/);
assert.throws(()=>couperBoucle(cube,vertical,2,.3),/0,5/);
// Triangle seul et arête partagée par trois faces.
const tri={pos:new Float64Array([0,0,0,1,0,0,0,1,0]),faces:new Uint32Array([0,1,2])};
assert.deepEqual(selectionBoucle(tri,0,'anneau'),[0]);assert.throws(()=>couperBoucle(tri,0),/pas un quad/);
assert.equal(selectionBoucle(tri,0,'boucle').length,3);
// Sur un bord libre, passer d’un quad à un triangle ne crée pas de bifurcation.
const mixte={pos:Float64Array.of(0,0,0,1,0,0,1,1,0,0,1,0,2,.5,1),faces:Uint32Array.of(0,1,2,0,2,3,2,1,4)};
for(const e of [arete(mixte,0,1),arete(mixte,1,4)])
  assert.deepEqual(paires(mixte,selectionBoucle(mixte,e,'boucle')),['0-1','0-3','1-4','2-3','2-4']);
const aile={pos:new Float64Array([0,0,0,1,0,0,0,1,0,0,0,1,0,-1,0]),faces:new Uint32Array([0,1,2,0,1,3,0,1,4])};
assert.throws(()=>selectionBoucle(aile,0,'anneau'),/non-manifold/);
assert.throws(()=>couperBoucle(aile,0),/non-manifold/);
// Limite de 200000 triangles : un ruban de 99999 quads ne peut pas être coupé dans sa longueur.
const N=99999,rp=new Float64Array(6*(N+1)),rf=new Uint32Array(6*N);
for(let i=0;i<=N;i++){rp[6*i]=rp[6*i+3]=i;rp[6*i+4]=1}
for(let i=0;i<N;i++)rf.set([2*i,2*i+2,2*i+3,2*i,2*i+3,2*i+1],6*i);
const ruban={pos:rp,faces:rf};
assert.throws(()=>couperBoucle(ruban,arete(ruban,0,1)),/trop lourd/);
assert.equal(couperBoucle(ruban,arete(ruban,0,2)).base.faces.length/3,200000);
console.log('boucles : ok');
