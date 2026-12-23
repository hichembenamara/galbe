const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['rendu','camera','animation','modificateurs','uv','scene','elements','decoupe'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});

const cube=primitiveScene('cube'),carte=contourUV(projeterUV(cube,'boite'),[2,3],true);
const copie=structuredClone(carte);
const proche=(a,b,tol=1e-10)=>assert(Math.abs(a-b)<tol,a+' ≠ '+b);
const horsAxes=[[-7,-1],[-1,3],[1,8]],avant=structuredClone(horsAxes);
const r=decouperLibre(carte,horsAxes,'xy',true,0,45);
assert.deepEqual(r.points[0],horsAxes[0]);
for(let i=1;i<horsAxes.length;i++){
  const [x,y]=r.points[i-1],longueur=Math.hypot(horsAxes[i][0]-x,horsAxes[i][1]-y);
  proche(r.points[i][0]-x,longueur/Math.SQRT2);
  proche(r.points[i][1]-y,longueur/Math.SQRT2);
}
assert.deepEqual(horsAxes,avant);
assert.deepEqual(decouperLibre(carte,r.points,'xy',true),r);
assert.deepEqual(decouperLibre(carte,horsAxes,'xy',true).points,horsAxes);

// Le premier clic est aimanté au coin, puis le segment prend la direction −30°.
const aimante=decouperLibre(carte,[[-14.9,14.9],[-8,10]],'xy',false,.2,30);
assert.deepEqual(aimante.points[0],[-15,15]);
proche(aimante.points[1][0],-15+Math.hypot(7,5)*Math.cos(Math.PI/6));
proche(aimante.points[1][1],15-Math.hypot(7,5)/2);

const bord=decouperLibre(carte,[[2,1],[-14.99,10]],'xy',false,.1,30);
proche(bord.points[1][0],2-Math.hypot(17,9)*Math.cos(Math.PI/6));
proche(bord.points[1][1],1+Math.hypot(17,9)/2);
const oblique=[[.8,.4,0],[.1,1.3,0]];
const projete=decouperLibre(carte,horsAxes,oblique,false,0,45);
assert.deepEqual(projete.points,r.points);
assert.deepEqual(projete,decouperLibre(carte,r.points,oblique));

const losange=[[-6,0],[0,6],[6,0],[0,-6],[-6,0]];
const trou=decouperLibre(carte,losange,'xy',true,0,45);
assert.deepEqual(trou.points,losange);
const {aretes}=topologieElements(trou.base),adj=new Map(),longueurs=new Map();
const xyz=i=>trou.base.pos.slice(3*i,3*i+3);
for(const e of trou.selection){
  const [a,b]=aretes.slice(2*e,2*e+2),[x,y,z]=xyz(a),[u,v,w]=xyz(b);
  proche(z,w);proche(Math.abs(x+u)+Math.abs(y+v),12);
  for(const [i,j] of [[a,b],[b,a]]){
    if(!adj.has(i))adj.set(i,[]);
    adj.get(i).push(j);
  }
  longueurs.set(z,(longueurs.get(z)||0)+Math.hypot(x-u,y-v));
}
assert.deepEqual([...longueurs.keys()].sort((a,b)=>a-b),[-15,15]);
for(const l of longueurs.values())proche(l,24*Math.SQRT2);
const vus=new Set();
let circuits=0;
for(const [sommet,voisins] of adj){
  assert.equal(voisins.length,2);
  if(vus.has(sommet))continue;
  circuits++;
  const pile=[sommet];
  while(pile.length){
    const i=pile.pop();
    if(vus.has(i))continue;
    vus.add(i);pile.push(...adj.get(i));
  }
}
assert.equal(circuits,2);
verifierCoutures(trou.base);
assert.equal(ilotsUV(trou.base).nombre,ilotsUV(carte).nombre);
const uv=projeterUV(trou.base,'boite').uv;
trou.base.uv.forEach((v,i)=>proche(v,uv[i],1e-6));
assert.throws(()=>decouperLibre(carte,[[-6,0],[0,6],[6,0],[0,-5],[-6,0]],'xy',true,0,45),/Fermeture/);
const presque=[[1,4],[1+1e-11,4]];
assert.throws(()=>decouperLibre(carte,presque,'xy',true,0,30),/confondus/);
for(const pas of [0,-5,1.5,7,181,360,'45',null,Infinity,NaN])
  assert.throws(()=>decouperLibre(carte,horsAxes,'xy',false,0,pas),/Pas angulaire/);
for(const pas of [1,180])assert.deepEqual(decouperLibre(carte,[[-3,1],[7,1]],'xy',false,0,pas).points,[[-3,1],[7,1]]);
assert.deepEqual(carte,copie);

// Le trait partiel suit trois diagonales existantes et raccorde ses deux nouveaux sommets.
const pos=[],faces=[];
for(let y=0;y<4;y++)for(let x=0;x<4;x++){
  const n=y*4+x;pos.push(x,y,0);
  if(x<3&&y<3)faces.push(n,n+1,n+5,n,n+5,n+4);
}
const grille={pos:Float64Array.from(pos),faces:Uint32Array.from(faces)},initiale=structuredClone(grille);
const partiel=decouperLibre(grille,[[.25,.25],[2.65,2.8]],'xy',false,0,45);
assert.equal(partiel.selection.length,3);
assert.equal(partiel.base.pos.length,grille.pos.length+6);
const topo=topologieElements(partiel.base);
assert(!voisinageAretes(partiel.base,topo).oppose.includes(-2));
for(const e of partiel.selection)for(const i of topo.aretes.slice(2*e,2*e+2))
  proche(partiel.base.pos[3*i],partiel.base.pos[3*i+1]);
assert.throws(()=>decouperLibre(grille,[[0,0],[3,3]],'xy',false,0,45),/aucune arête/);
assert.deepEqual(grille,initiale);
console.log('Pas angulaire OK, fermeture, deux circuits continus, diagonale de grille, UV et non-mutation.');
