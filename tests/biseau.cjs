const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const charger=nom=>vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});
['rendu','animation','modificateurs','operations','uv','scene','elements'].forEach(charger);

// Auxiliaires indépendants du biseau : tout se retrouve par les positions, jamais par l'ordre de sortie.
const cle=(p,i)=>[0,1,2].map(k=>+p[3*i+k].toFixed(6)+0).join(',');
const points=b=>Array.from({length:b.pos.length/3},(_,i)=>cle(b.pos,i)).sort();
const sommet=(b,...p)=>{
  const i=Array.from({length:b.pos.length/3},(_,i)=>cle(b.pos,i)).indexOf(cle(p,0));
  assert(i>=0,'sommet absent '+p);return i;
};
const arete=(b,p,q)=>{
  const {aretes}=topologieElements(b),i=sommet(b,...p),j=sommet(b,...q);
  for(let e=0;e<aretes.length;e+=2)if(aretes[e]===Math.min(i,j)&&aretes[e+1]===Math.max(i,j))return e/2;
  assert.fail('arête absente');
};
const point=(p,i)=>[p[3*i],p[3*i+1],p[3*i+2]];
const volume=({pos,faces})=>{
  let v=0;
  for(let i=0;i<faces.length;i+=3){
    const [a,b,c]=[0,1,2].map(k=>point(pos,faces[i+k]));
    v+=a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]);
  }
  return v/6;
};
// Surface fermée, orientée de façon cohérente, sans sommet orphelin ni triangle aplati. Rend le volume.
const solide=b=>{
  const {pos,faces}=b,n=pos.length/3,arcs=new Set();
  assert(pos instanceof Float64Array&&faces instanceof Uint32Array&&pos.length%3===0&&faces.length%3===0);
  assert(pos.every(Number.isFinite)&&faces.every(i=>i<n));
  for(let i=0;i<faces.length;i+=3)verifierTriangleElements(pos,faces[i],faces[i+1],faces[i+2]);
  for(let i=0;i<faces.length;i++){
    const a=faces[i]+','+faces[suivantUV(i)];
    assert(!arcs.has(a),'arc en double');arcs.add(a);
  }
  for(const a of arcs)assert(arcs.has(a.split(',').reverse().join(',')),'surface ouverte');
  assert.equal(new Set(faces).size,n,'sommet orphelin');
  assert.equal(new Set(points(b)).size,n,'sommets superposés');
  assert.equal(n-arcs.size/2+faces.length/3,2,'Euler');
  return volume(b);
};
// Chaque face regarde vers l'extérieur d'un solide convexe.
const convexe=({pos,faces})=>{
  for(let i=0;i<faces.length;i+=3){
    const [a,b,c]=[0,1,2].map(k=>point(pos,faces[i+k])),u=b.map((x,k)=>x-a[k]),v=c.map((x,k)=>x-a[k]);
    const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],l=Math.hypot(...n);
    for(let j=0;j<pos.length/3;j++)
      assert(n.reduce((s,x,k)=>s+x*(pos[3*j+k]-a[k]),0)<=1e-6*l,'face rentrante ou retournée');
  }
};
const ecart=(p,[a,b])=>{
  const d=b.map((x,k)=>x-a[k]),t=Math.max(0,Math.min(1,d.reduce((s,x,k)=>s+x*(p[k]-a[k]),0)/d.reduce((s,x)=>s+x*x,0)));
  return Math.hypot(...d.map((x,k)=>a[k]+t*x-p[k]));
};
// Sélection rendue : arêtes valides de la nouvelle base, toutes dans la bande des arêtes biseautées.
const bande=({base,selection},segments,largeur)=>{
  const {aretes}=topologieElements(base),ids=Array.from(selection);
  assert(ids.length>0&&new Set(ids).size===ids.length);
  for(const e of ids){
    assert(Number.isInteger(e)&&e>=0&&e<aretes.length/2);
    for(const s of [aretes[2*e],aretes[2*e+1]])
      assert(Math.min(...segments.map(g=>ecart(point(base.pos,s),g)))<=largeur+1e-6,'arête hors de la bande');
  }
};
const relue=base=>{
  const objets=[objetScene(1,'Biseau',base)];
  return lireScene(ecrireScene({galbeScene:versionScene(objets),actif:1,objets})).objets[0].base;
};

const cube=primitiveScene('cube'),H=[[-15,-15,15],[15,-15,15],[15,15,15],[-15,15,15]];
const cotes=H.map((p,i)=>[p,H[(i+1)%4]]),ids=(b,segs)=>segs.map(([p,q])=>arete(b,p,q));
assert.equal(solide(cube),27000);convexe(cube);
assert.equal(arete(cube,H[0],H[1]),arete(cube,H[1],H[0]));
assert.equal(ecart([0,-11,15],cotes[0]),4);assert.equal(ecart([18,-19,15],cotes[0]),5);
assert.throws(()=>solide({pos:cube.pos,faces:cube.faces.slice(3)}),/ouverte/);
assert.throws(()=>convexe({pos:cube.pos,faces:cube.faces.map((s,i)=>i===1?cube.faces[2]:i===2?cube.faces[1]:s)}));

charger('biseau');
const biseau=(b,segs,...reste)=>{
  const avant=structuredClone(b),choix=ids(b,segs),copie=choix.slice();
  const r=biseauterAretes(b,choix,...reste);
  assert.deepEqual(b,avant);assert.deepEqual(choix,copie);
  assert.deepEqual(biseauterAretes(b,choix,...reste),r);
  assert.deepEqual(relue(r.base),r.base);
  bande(r,segs,reste[0]);
  return {...r,volume:solide(r.base)};
};
const proche=(a,b)=>assert(Math.abs(a-b)<1e-6,a+' ≠ '+b);

// Arête isolée, 1 segment : les deux coins sont remplacés par leurs décalages sur les faces voisines.
const un=biseau(cube,[cotes[0]],4);
assert.deepEqual(points(un.base),points({pos:[-15,-15,-15,15,-15,-15,15,15,-15,-15,15,-15,15,15,15,-15,15,15,
  ...[-15,15].flatMap(x=>[x,-11,15,x,-15,11])]}));
proche(un.volume,27000-4*4/2*30);convexe(un.base);
assert.deepEqual(Object.keys(un.base),['pos','faces']);
assert.deepEqual(biseauterAretes(cube,ids(cube,[cotes[0]]),4,1).base,un.base);

// 3 segments : mêmes décalages, profil intermédiaire bombé et symétrique, identique aux deux bouts.
const trois=biseau(cube,[cotes[0]],4,3),p1=new Set(points(un.base));
assert.equal(trois.base.pos.length,42);convexe(trois.base);
assert(points(un.base).every(p=>points(trois.base).includes(p)));
assert(trois.volume>un.volume+1&&trois.volume<27000-1);
const profil=x=>points(trois.base).filter(p=>!p1.has(p)).map(p=>p.split(',').map(Number)).filter(p=>p[0]===x)
  .map(([,y,z])=>[y+15,15-z].map(d=>+d.toFixed(5)));
for(const x of [-15,15]){
  assert.equal(profil(x).length,2);
  for(const [dy,dz] of profil(x)){
    assert(dy>0&&dz>0&&dy+dz<4);
    assert(profil(x).some(([a,b])=>a===dz&&b===dy));
  }
}
assert.deepEqual(profil(-15).sort(),profil(15).sort());

// Deux arêtes adjacentes : les deux chanfreins se rejoignent en onglet, sans trou ni recouvrement.
const deux=biseau(cube,cotes.slice(0,2),3);
proche(deux.volume,27000-2*3*3/2*30+3**3/3);convexe(deux.base);
const deux3=biseau(cube,cotes.slice(0,2),3,3);
assert(deux3.volume>deux.volume+1&&deux3.volume<27000-1);

// Contour complet du haut : tronc de pyramide de hauteur 3 entre les carrés de 30 et de 24.
const tour=biseau(cube,cotes,3);
proche(tour.volume,27000-900*3+3/3*(900+576+720));convexe(tour.base);
assert.equal(points(tour.base).filter(p=>p.endsWith(',15')).length,4);
const tour3=biseau(cube,cotes,3,3);
assert(tour3.volume>tour.volume+1&&tour3.volume<27000-1);
biseau(cube,cotes,14,8);

// UV par coin et coutures : tailles, cohérence des deux côtés, triangles intacts inchangés.
const carte=contourUV(projeterUV(cube,'boite'),[2,3],1),avecUV=biseau(carte,[cotes[0]],4,2).base;
assert.deepEqual(Object.keys(avecUV),['pos','faces','uv','coutures']);
assert(avecUV.uv instanceof Float32Array&&avecUV.uv.length===2*avecUV.faces.length);
assert(avecUV.uv.every(x=>Number.isFinite(x)&&Math.abs(x)<=1024));
assert(avecUV.coutures instanceof Uint8Array&&avecUV.coutures.length===avecUV.faces.length);
assert(avecUV.coutures.every(x=>x<2));verifierCoutures(avecUV);
let intacts=0;
const coin=(b,i)=>[cle(b.pos,b.faces[i]),b.uv[2*i],b.uv[2*i+1],b.coutures[i]];
for(let i=0;i<avecUV.faces.length;i+=3)for(let j=0;j<carte.faces.length;j+=3)for(let r=0;r<3;r++){
  const tourne=k=>j+(k+r)%3;
  if(![0,1,2].every(k=>cle(avecUV.pos,avecUV.faces[i+k])===cle(carte.pos,carte.faces[tourne(k)])))continue;
  intacts++;
  for(let k=0;k<3;k++)assert.deepEqual(coin(avecUV,i+k),coin(carte,tourne(k)));
}
// Le dessous et la face arrière (dont la couture du contour haut) ne touchent pas l'arête biseautée.
assert(intacts>=4);
const dos=arete(avecUV,H[2],H[3]),{coins}=topologieElements(avecUV);
assert.equal(avecUV.coutures.filter((c,i)=>c&&coins[i]===dos).length,2);

// Refus.
const plan=primitiveScene('plan'),e=arete(cube,H[0],H[1]),refuse=(...a)=>assert.throws(()=>biseauterAretes(...a));
refuse(plan,[arete(plan,[-15,-15,0],[15,-15,0])],2);
refuse(cube,[arete(cube,H[0],H[2])],2);
for(const largeur of [0,-1,NaN,Infinity,'2',null,undefined,1e7])refuse(cube,[e],largeur);
for(const segments of [0,9,-1,1.5,'2',NaN,null])refuse(cube,[e],2,segments);
for(const largeur of [15,16,30])for(const segments of [1,3])refuse(cube,ids(cube,cotes),largeur,segments);
for(const choix of [[-1],[18],[.5],['0'],[e,18],[,],'0',e,null])refuse(cube,choix,2);
const tordu={pos:cube.pos,faces:cube.faces.slice()};
assert.deepEqual([...tordu.faces.slice(6,9)],[4,5,6]);
tordu.faces[7]=6;tordu.faces[8]=5;
refuse(tordu,[arete(tordu,H[0],H[1])],2);
refuse(cube,[],2);
const t=topologieElements(cube),vives=[];
const {plat}=voisinageAretes(cube,t);
for(let e=0;e<plat.length;e++)if(!plat[e])vives.push(e);
assert.equal(vives.length,12);
for(const segments of [1,3,8]){
  const tout=biseauterAretes(carte,vives,2,segments);
  const vol=solide(tout.base);
  assert(vol>24000&&vol<27000);
  assert.equal(tout.selection.length,12*(segments+1));verifierCoutures(tout.base);
  assert.deepEqual(tout,biseauterAretes(carte,[...vives].reverse(),2,segments));
}
const cyl=primitiveScene('cylindre'),haut=[];
const tc=topologieElements(cyl),ac=tc.aretes,plans=voisinageAretes(cyl,tc).plat;
for(let k=0;k<ac.length;k+=2)if(!plans[k/2]&&cyl.pos[3*ac[k]+2]===15&&cyl.pos[3*ac[k+1]+2]===15)haut.push(k/2);
assert.equal(haut.length,32);
assert(solide(biseauterAretes(cyl,haut,2,3).base)<volume(cyl));
// Pli convexe puis rentrant, ouvert aux deux bouts. Le biseau ne ferme pas la pièce.
for(const z of [-5,5]){
  const pli={pos:Float64Array.of(0,0,0,10,0,0,10,5,0,0,5,0,0,0,z,10,0,z),
    faces:Uint32Array.of(0,1,2,0,2,3,1,0,4,1,4,5)};
  const bord=biseauterAretes(pli,[0],1,3).base;
  const voisins=voisinageAretes(bord,topologieElements(bord));
  assert.equal(voisins.oppose.filter(i=>i===-1).length,12);
  assert(!voisins.oppose.includes(-2));
  assert.equal(bord.faces.length,30);
  sommet(bord,0,1,0);sommet(bord,10,0,Math.sign(z));
}
const plein=new Float64Array(300000*3);plein.set(cube.pos);
assert.throws(()=>biseauterAretes({...cube,pos:plein},[e],2),/300 000/);
assert.throws(()=>biseauterAretes({...cube,faces:new Uint32Array(600000)},[0],2),/200 000/);
console.log('biseau : ok');
