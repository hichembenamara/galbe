const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['rendu','camera','animation','modificateurs','uv','scene','elements','decoupe'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});

const cube=primitiveScene('cube'),ligne=[[-20,2],[20,2]];
const carte=contourUV(projeterUV(cube,'boite'),[2,3],true);
const proche=(a,b)=>assert(Math.abs(a-b)<1e-6,a+' ≠ '+b);
const point=(m,i)=>[...m.pos.slice(3*i,3*i+3)];
function couper(m,points,plan='xy',traverser=false){
  const copie=structuredClone(m),r=decouperLibre(m,points,plan,traverser);
  assert.deepEqual(m,copie);assert.deepEqual(decouperLibre(m,points,plan,traverser),r);
  const {base:b,selection}=r,{faces:f,pos}=b,arcs=new Set(),topo=topologieElements(b);
  assert(selection.length&&selection.every((e,k)=>e>=0&&e<topo.aretes.length/2&&(!k||selection[k-1]<e)));
  assert.equal(pos.length/3-topo.aretes.length/2+f.length/3,2);
  assert.equal(new Set(f).size,pos.length/3);
  let surface=0,volume=0;
  for(let i=0;i<f.length;i+=3){
    const [a,b1,c]=[f[i],f[i+1],f[i+2]].map(j=>point(b,j));
    const u=b1.map((x,k)=>x-a[k]),v=c.map((x,k)=>x-a[k]);
    const n=[0,1,2].map(k=>u[(k+1)%3]*v[(k+2)%3]-v[(k+1)%3]*u[(k+2)%3]);
    const d=n.reduce((s,x,k)=>s+x*a[k],0);
    assert(d>0,'face aplatie ou inversée');
    surface+=Math.hypot(...n)/2;volume+=d/6;
    for(let j=i;j<i+3;j++){
      const arc=f[j]+','+f[suivantUV(j)];assert(!arcs.has(arc));arcs.add(arc);
    }
  }
  for(const arc of arcs)assert(arcs.has(arc.split(',').reverse().join(',')));
  proche(surface,5400);proche(volume,27000);
  if(m.uv){
    verifierCoutures(b);
    assert.equal(ilotsUV(b).nombre,ilotsUV(m).nombre);
    const ref=projeterUV(b,'boite');
    b.uv.forEach((v,i)=>proche(v,ref.uv[i]));
  }
  const objets=[objetScene(1,'Découpe',b)];
  const scene={galbeScene:versionScene(objets),objets,actif:1};
  assert.deepEqual(lireScene(ecrireScene(scene)),scene);
  return r;
}
const visible=couper(carte,ligne);
assert.deepEqual(visible.points,ligne);
assert.equal(visible.selection.length,2);
assert.equal(visible.base.faces.length,18*3);
for(let i=8;i<11;i++){proche(visible.base.pos[3*i+1],2);proche(visible.base.pos[3*i+2],15)}
assert.equal(visible.base.coutures.reduce((s,x)=>s+x,0),carte.coutures.reduce((s,x)=>s+x,0)+4);
const deux=couper(cube,ligne,'xy',true);
assert.equal(deux.selection.length,4);assert.equal(deux.base.faces.length,24*3);
assert.deepEqual(new Set([...deux.base.pos.slice(24)].filter((_,i)=>i%3===2).map(Math.round)),new Set([-15,15]));
for(const [plan,k,cote] of [['xz',1,-15],['yz',0,15]]){
  const r=couper(cube,ligne,plan);
  for(let i=8;i<11;i++)proche(r.base.pos[3*i+k],cote);
}
// Les extrémités intérieures, le passage par un sommet et un croisement ne créent pas de fente.
assert.equal(couper(cube,[[-12,8],[-5,7]]).selection.length,1);
couper(carte,[[-15,-15],[12,5],[0,10],[-12,-11],[13,13]]);
couper(carte,[[-10,1],[9,1],[-1,-10],[3,12]],[[1.5,.4,0],[.2,.3,2]],true);
couper(carte,[[-20,0],[20,0],[0,-12],[0,12]]);
couper(carte,[[-10,3],[8,-9],[11,7],[-10,3]]);
// Deux plans se recouvrent. Seuls les tronçons à découvert du plan inférieur sont coupés.
const plat=primitiveScene('plan');
const superposes={pos:Float64Array.from([...plat.pos,...plat.pos.map((v,i)=>i%3===2?3:v/2)]),
  faces:Uint32Array.from([...plat.faces,...plat.faces.map(v=>v+4)])};
for(const traverser of [false,true]){
  const r=decouperLibre(superposes,ligne,'xy',traverser),{aretes}=topologieElements(r.base);
  const longueurs=[0,0];
  for(const e of r.selection){
    const [a,b]=[0,1].map(k=>point(r.base,aretes[e*2+k]));
    longueurs[+!!a[2]]+=Math.abs(a[0]-b[0]);proche(a[2],b[2]);
  }
  proche(longueurs[0],traverser?30:15);proche(longueurs[1],15);
}
const aimant=preparerAccrochage(cube);
assert.deepEqual(aimant([-14,-14],2),{point:[-15,-15],type:'sommet',indice:4});
assert.deepEqual(aimant([14,2],1),{point:[15,2],type:'arete',indice:6});
assert.deepEqual(aimant([0,0],1),{point:[0,0],type:'arete',indice:7});
assert.equal(aimant([14,2],.99),null);
assert.equal(aimant([-15,-15],0),null);
const oblique=[[1.5,.4,0],[.2,.3,2]];
assert.deepEqual(preparerAccrochage(cube,oblique)([16.75,28.5],.26),{point:[16.5,28.5],type:'sommet',indice:5});
function deuxTriangles(a,b,arriere=false){
  return {pos:Float64Array.from([...a,...b]),faces:Uint32Array.from(arriere?[0,1,2,3,5,4]:[0,1,2,3,4,5])};
}
const bas=[0,0,0,10,0,0,0,10,0],haut=[-5,-10,2,20,-10,2,-5,20,2];
assert.equal(preparerAccrochage(deuxTriangles(bas,haut))([.1,.1],.2),null);
assert.equal(preparerAccrochage(deuxTriangles(bas,haut,true))([.1,.1],.2).indice,0);
const profondeur=preparerAccrochage(deuxTriangles(bas,bas.map((v,i)=>i%3===2?2:v)));
assert.equal(profondeur([.1,.1],.2).indice,3);
assert.equal(profondeur([5,.1],.2).indice,3);
const egalite=preparerAccrochage(deuxTriangles(bas,bas));
assert.equal(egalite([.1,.1],.2).indice,0);
assert.equal(egalite([5,.1],.2).indice,0);
const partiel=preparerAccrochage(deuxTriangles(bas,[-5,-10,-10,20,-10,15,-5,20,-10]));
assert.equal(partiel([6,0],.5),null);
const bordPartiel=partiel([5.1,-.1],.3);
assert.equal(bordPartiel.indice,0);assert.equal(bordPartiel.type,'arete');
proche(bordPartiel.point[0],5);assert.equal(bordPartiel.point[1],0);
const aAncrer=[[14.9,14.9],[-14.8,3]],attendu=[[15,15],[-15,3]];
for(const traverser of [false,true]){
  const r=decouperLibre(carte,aAncrer,'xy',traverser,.25);
  assert.deepEqual(r.points,attendu);
  assert.deepEqual(r,couper(carte,r.points,'xy',traverser));
}
assert.deepEqual(decouperLibre(carte,ligne,'xy',false,.01),visible);
const copieCouteau=structuredClone(carte),confondus=[[14.9,14.9],[14.8,14.9]],copieConfondus=structuredClone(confondus);
assert.throws(()=>decouperLibre(carte,confondus,'xy',false,.25),/confondus/);
assert.deepEqual(confondus,copieConfondus);assert.deepEqual(aAncrer,[[14.9,14.9],[-14.8,3]]);
for(const rayon of [-1,1e6+1,NaN,Infinity,null,'1']){
  assert.throws(()=>decouperLibre(carte,ligne,'xy',false,rayon),/Rayon d’accrochage/);
  assert.throws(()=>aimant([1,1],rayon),/Rayon d’accrochage/);
}
assert.deepEqual(carte,copieCouteau);
const couches=1200,occulteur=[-10,-10,2,11,-10,2,-10,11,2];
const recouvert={pos:Float64Array.from([...Array.from({length:couches},()=>[0,0,0,1,0,0,0,1,0]).flat(),...occulteur]),
  faces:Uint32Array.from({length:3*(couches+1)},(_,i)=>i)};
const copieRecouvert=structuredClone(recouvert);
assert.throws(()=>decouperLibre(recouvert,[[0,0],[.5,.1]],'xy',false,.1),/Accrochage trop complexe/);
assert.deepEqual(recouvert,copieRecouvert);
for(const args of [[[]],[[[0,0]]],[Array(65).fill([0,1])],[[[2,3],[2,3]]],[[[NaN,0],[2,1]]],
  [[[40,50],[55,52]]],[ligne,'zz'],[ligne,[[0,1,0],[0,2,0]]],[ligne,'xy',1]])
  assert.throws(()=>decouperLibre(cube,...args));
assert.throws(()=>decouperLibre({...cube,faces:Uint32Array.from([...cube.faces,0,1,2])},ligne),/non-manifold/);
const pos=new Float64Array(900000);pos.set(cube.pos);
assert.throws(()=>decouperLibre({...cube,pos},ligne),/300 000/);
// Sur une grille ouverte, chacun des deux bords traversés gagne une arête et le reste est raccordé.
function grille(x,y){
  const pos=new Float64Array(3*(x+1)*(y+1)),faces=new Uint32Array(6*x*y);
  for(let i=0,k=0;i<=y;i++)for(let j=0;j<=x;j++){
    const n=i*(x+1)+j;pos[3*n]=j;pos[3*n+1]=i;
    if(i<y&&j<x){faces.set([n,n+1,n+x+2,n,n+x+2,n+x+1],k);k+=6}
  }
  return {pos,faces};
}
const trait=[[-1,100.25],[401,100.25]],dense=grille(300,330),grande=decouperLibre(dense,trait);
assert.deepEqual(preparerAccrochage(dense)([18.75,100.05],.3),
  {point:[19,100],type:'sommet',indice:100*301+19});
const topo=topologieElements(grande.base),{oppose}=voisinageAretes(grande.base,topo);
assert(!oppose.includes(-2));assert.equal(oppose.filter(x=>x===-1).length,2*630+2);
assert.equal(grande.selection.length,600);assert.equal(grande.base.faces.length/3,199200);
assert.equal(grande.base.pos.length/3-topo.aretes.length/2+grande.base.faces.length/3,1);
const limite=grille(400,250),copie=structuredClone(limite);
assert.throws(()=>decouperLibre(limite,trait),/200 000/);assert.deepEqual(limite,copie);
console.log('Découpe libre OK, projection, visibilité, accrochage, rejeu, tracés, coutures, fermeture, surface et volume.');
