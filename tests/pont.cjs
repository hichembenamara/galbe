const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['uv','elements','pont'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});

const arete=(base,a,b)=>{
  const {aretes}=topologieElements(base);
  for(let e=0;e<aretes.length/2;e++)if(aretes[2*e]===Math.min(a,b)&&aretes[2*e+1]===Math.max(a,b))return e;
  throw Error('arête absente '+a+'-'+b);
};
// Surface fermée et orientée : chaque arc a son inverse, une seule fois, et Euler vaut 2.
const ferme=base=>{
  const arcs=new Set();
  for(let i=0;i<base.faces.length;i++){
    const cle=base.faces[i]+','+base.faces[suivantUV(i)];
    assert(!arcs.has(cle));arcs.add(cle);
  }
  for(const arc of arcs)assert(arcs.has(arc.split(',').reverse().join(',')));
  assert.equal(base.pos.length/3-arcs.size/2+base.faces.length/3,2);
};
const volume=({pos,faces})=>{
  let v=0;
  for(let i=0;i<faces.length;i+=3){
    const [a,b,c]=[0,1,2].map(k=>[0,1,2].map(x=>pos[3*faces[i+k]+x]));
    v+=a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]);
  }
  return v/6;
};
// Deux disques en éventail qui se tournent le dos : n sommets en bas (z=-10), m en haut (z=10) tournés de `angle`.
const disques=(n,m=n,angle=0,haut=10)=>{
  const p=[],f=[];
  const disque=(k,z,a0,dessus)=>{
    const c=p.length/3;
    p.push(0,0,z);
    for(let i=0;i<k;i++)p.push(10*Math.cos(a0+2*Math.PI*i/k),10*Math.sin(a0+2*Math.PI*i/k),z);
    for(let i=0;i<k;i++){const a=c+1+i,b=c+1+(i+1)%k;dessus?f.push(c,a,b):f.push(c,b,a)}
  };
  disque(n,-10,0,false);disque(m,haut,angle,true);
  return {pos:Float64Array.from(p),faces:Uint32Array.from(f)};
};
const pont=(base,...args)=>{
  const avant=structuredClone(base),r=relierBoucles(base,...args);
  assert.deepEqual(base,avant);assert.deepEqual(relierBoucles(base,...args),r);
  for(let i=0;i<r.base.faces.length;i+=3)verifierTriangleElements(r.base.pos,...r.base.faces.slice(i,i+3));
  // Sommets, faces et arêtes d'origine gardent leurs indices.
  assert.deepEqual(r.base.pos.slice(0,base.pos.length),base.pos);
  assert.deepEqual(r.base.faces.slice(0,base.faces.length),base.faces);
  const a0=topologieElements(base).aretes;
  assert.deepEqual(topologieElements(r.base).aretes.slice(0,a0.length),a0);
  assert.deepEqual(r.selection,[...new Set(r.selection)].sort((a,b)=>a-b));
  return r;
};
const extremites=(base,e)=>{const {aretes}=topologieElements(base);return [aretes[2*e],aretes[2*e+1]].map(v=>[...base.pos.slice(3*v,3*v+3)])};

// Deux disques opposés de 8 côtés : un cylindre fermé, tourné vers l'extérieur.
const d8=disques(8),bas=arete(d8,1,2),haut=arete(d8,10,11);
const r1=pont(d8,[bas,haut]);
ferme(r1.base);
assert.equal(r1.base.pos.length,d8.pos.length);assert.equal(r1.base.faces.length/3,16+16);
assert(Math.abs(volume(r1.base)-20*8*50*Math.sin(Math.PI/4))<1e-9);
assert.equal(r1.selection.length,8);assert.equal(r1.decalage,0);
assert.deepEqual(r1.bords.map(b=>b.length),[8,8]);
assert(r1.bords[0].includes(bas)&&r1.bords[1].includes(haut));
// Arêtes longitudinales : verticales, sans les diagonales des quads.
for(const e of r1.selection){
  const [a,b]=extremites(r1.base,e);
  assert.equal(a[0],b[0]);assert.equal(a[1],b[1]);assert.equal(Math.abs(a[2]-b[2]),20);
}
// Ordre canonique : germes inversés ou boucles complètes dans le désordre donnent le même résultat.
assert.deepEqual(relierBoucles(d8,[haut,bas]),r1);
assert.deepEqual(relierBoucles(d8,[...r1.bords[1]].reverse().concat(r1.bords[0])),r1);

// Segments : anneaux intermédiaires régulièrement espacés, quads partout.
const r3=pont(d8,[bas,haut],3);
ferme(r3.base);
assert.equal(r3.base.pos.length/3,18+16);assert.equal(r3.base.faces.length/3,16+3*16);assert.equal(r3.selection.length,24);
for(let i=0;i<16;i++)assert(Math.abs(r3.base.pos[3*(18+i)+2]-(i<8?-10/3:10/3))<1e-12);
assert(Math.abs(volume(r3.base)-volume(r1.base))<1e-9);
ferme(pont(d8,[bas,haut],8).base);

// Phase : le disque du haut tourné de trois pas se réapparie au plus près, les arêtes restent verticales.
const tourne=disques(8,8,3*Math.PI/4),rt=pont(tourne,[arete(tourne,1,2),arete(tourne,10,11)]);
assert.notEqual(rt.decalage,0);ferme(rt.base);
for(const e of rt.selection){const [a,b]=extremites(rt.base,e);assert(Math.hypot(a[0]-b[0],a[1]-b[1])<1e-9)}

// Torsion : chaque pas décale la correspondance d'un sommet, un tour complet ne change rien.
const t1=pont(d8,[bas,haut],2,1),t7=pont(d8,[bas,haut],2,-1);
assert.equal(t1.decalage,1);assert.equal(t7.decalage,7);ferme(t1.base);ferme(t7.base);
assert(volume(t1.base)>0&&volume(t1.base)<volume(r1.base));
assert.deepEqual(relierBoucles(d8,[bas,haut],2,8),relierBoucles(d8,[bas,haut],2));
assert.deepEqual(relierBoucles(d8,[bas,haut],2,-9),t7);

// Boucles inégales : 8 contre 12, transition en triangles contre la petite boucle, surface toujours fermée.
const d812=disques(8,12),i1=pont(d812,[arete(d812,1,2),arete(d812,10,11)]);
ferme(i1.base);assert.equal(i1.base.faces.length/3,20+20);assert.equal(i1.selection.length,20);
const i3=pont(d812,[arete(d812,1,2),arete(d812,10,11)],3);
ferme(i3.base);assert.equal(i3.base.pos.length/3,22+24);assert.equal(i3.base.faces.length/3,20+20+24+24);
assert(volume(i3.base)>0);
const d7=disques(7,5,1),i7=pont(d7,[arete(d7,1,2),arete(d7,9,10)],2,2);
ferme(i7.base);assert(volume(i7.base)>0);

// Pont auto-intersectant sur l'exemple fourni : les arêtes longitudinales passent toutes par l'axe.
const exemple=JSON.parse(fs.readFileSync(__dirname+'/../examples/Topologie.galbescene','utf8')).objets[0].base;
const intersection=/Le pont crée une intersection de triangles/;
assert.throws(()=>relierBoucles(exemple,[1,24],1,6),intersection);

const carre=disques(4),coinsCarre=[[-10,-10],[10,-10],[10,10],[-10,10]];
for(let i=0;i<4;i++)for(let d=0;d<2;d++)carre.pos.set([...coinsCarre[i],20*d-10],3*(5*d+i+1));
const bordsCarre=[arete(carre,1,2),arete(carre,6,7)];
const ajouter=(base,points,triangles)=>({pos:Float64Array.from([...base.pos,...points.flat()]),
  faces:Uint32Array.from([...base.faces,...triangles.map(i=>i+base.pos.length/3)])});
for(const obstacle of [
  [[0,0,0],[20,0,0],[15,4,0]], // Traverse la paroi.
  [[10,-2,-1],[10,2,-1],[10,0,2]], // Triangle contenu dans la paroi.
  [[10,-20,0],[10,20,0],[10,-20,3]], // Recouvrement sans sommet inclus.
  [[10,1,1],[12,0,1],[12,2,1]] // Contact sans sommet commun.
])assert.throws(()=>relierBoucles(ajouter(carre,obstacle,[0,1,2]),bordsCarre),intersection);
const loin=ajouter(carre,[[40,0,0],[50,0,0],[40,10,0],[42,2,-3],[42,2,3],[45,3,0]],[0,1,2,3,4,5]);
assert.equal(pont(loin,bordsCarre).base.faces.length,loin.faces.length+24);

const incident=(points,autre)=>{
  const pos=Float64Array.from([0,0,0,2,0,0,0,2,0,...points.flat()]),faces=Uint32Array.from([0,1,2,...autre]);
  const base={pos,faces},{normales}=voisinageAretes(base,topologieElements(base));
  return intersectionTrianglesPont(pos,faces,normales,0,3);
};
assert.equal(incident([[1,-1,0]],[1,0,3]),false); // Contact sur l'arête commune.
assert.equal(incident([[.5,.5,0]],[1,0,3]),true); // Recouvrement malgré l'arête commune.
assert.equal(incident([[-2,-1,-1],[-2,-1,1]],[0,3,4]),false); // Contact au seul sommet commun.
assert.equal(incident([[2,1,-1],[2,1,1]],[0,3,4]),true); // Intersection au-delà du sommet commun.

// UV : ceux d'origine sont conservés, le pont forme un îlot en bande cousu sur son contour et sur une ligne.
const avecUV=projeterUV(d812,'xy');
for(const seg of [1,3]){
  const ru=pont(avecUV,[arete(d812,1,2),arete(d812,10,11)],seg),{faces,uv,coutures}=ru.base,n0=avecUV.faces.length;
  assert.deepEqual(ru.base.pos,(seg===1?i1:i3).base.pos);assert.deepEqual(faces,(seg===1?i1:i3).base.faces);
  assert.deepEqual(uv.slice(0,2*n0),avecUV.uv);
  verifierCoutures(ru.base);
  const vues=new Map();
  let marques=0;
  for(let c=n0;c<faces.length;c++){
    assert(uv[2*c]>=0&&uv[2*c]<=1&&uv[2*c+1]>=0&&uv[2*c+1]<=1);
    marques+=coutures[c];
    const cle=areteUV(faces,c),autre=vues.get(cle);
    vues.set(cle,c);
    // Hors couture, les deux faces d'une arête du pont portent les mêmes UV.
    if(autre===undefined||coutures[c])continue;
    const d=suivantUV(c),b=suivantUV(autre);
    assert.deepEqual([uv[2*c],uv[2*c+1],uv[2*d],uv[2*d+1]],[uv[2*b],uv[2*b+1],uv[2*autre],uv[2*autre+1]]);
  }
  // Contour : 8+12 arêtes côté pont. Ligne de couture : une arête par segment, vue de ses deux faces.
  assert.equal(marques,20+2*seg);
  let anciennes=0;
  for(let c=0;c<n0;c++)anciennes+=coutures[c];
  assert.equal(anciennes,20);
  // Aucun triangle UV retourné ou écrasé dans la bande.
  for(let c=n0;c<faces.length;c+=3)
    assert((uv[2*c+2]-uv[2*c])*(uv[2*c+5]-uv[2*c+1])-(uv[2*c+4]-uv[2*c])*(uv[2*c+3]-uv[2*c+1])!==0);
}
assert.equal(pont(d8,[bas,haut]).base.uv,undefined);

// Refus.
assert.throws(()=>relierBoucles(d8,[bas,haut],0),/1 et 8/);
assert.throws(()=>relierBoucles(d8,[bas,haut],9),/1 et 8/);
assert.throws(()=>relierBoucles(d8,[bas,haut],1.5),/1 et 8/);
assert.throws(()=>relierBoucles(d8,[bas,haut],1,.5),/Torsion/);
assert.throws(()=>relierBoucles(d8,[bas],1),/inconnue/);
assert.throws(()=>relierBoucles(d8,[bas,9999]),/inconnue/);
assert.throws(()=>relierBoucles(d8,[bas,bas]),/répétée/);
assert.throws(()=>relierBoucles(d8,[bas,arete(d8,0,1)]),/intérieure/);
assert.throws(()=>relierBoucles(d8,[bas,arete(d8,2,3)]),/seule boucle/);
assert.throws(()=>relierBoucles(d8,r1.bords[0]),/seule boucle/);
assert.throws(()=>relierBoucles(d8,[bas,arete(d8,2,3),haut]),/ambiguë/);
assert.throws(()=>relierBoucles(d8,[...r1.bords[0],...r1.bords[1].slice(1)]),/ambiguë/);
// Disques confondus : triangles écrasés.
assert.throws(()=>relierBoucles(disques(8,8,0,-10),[bas,haut]),/aplati/);
// Déjà relié : le tube ouvert a deux bords, un second pont doublerait ses arêtes.
const tube={pos:r1.base.pos,faces:r1.base.faces.slice(d8.faces.length)};
assert.throws(()=>relierBoucles(tube,[arete(tube,1,2),arete(tube,10,11)]),/recouvre/);
// Pince : deux triangles joints par un seul sommet.
const pince={pos:Float64Array.from([0,0,0, 1,0,0, 0,1,0, -1,0,0, 0,-1,0, 0,0,5, 1,0,5, 0,1,5]),faces:Uint32Array.from([0,1,2, 0,3,4, 5,6,7])};
assert.throws(()=>relierBoucles(pince,[arete(pince,1,2),arete(pince,5,6)]),/pincé/);
// Non-manifold : trois faces sur une arête.
const aile={pos:Float64Array.from([0,0,0, 1,0,0, 0,1,0, 0,-1,0, 0,0,1, 0,0,5, 1,0,5, 0,1,5]),faces:Uint32Array.from([0,1,2, 1,0,3, 0,1,4, 5,6,7])};
assert.throws(()=>relierBoucles(aile,[arete(aile,0,1),arete(aile,5,6)]),/non-manifold/);
assert.throws(()=>relierBoucles(aile,[arete(aile,1,2),arete(aile,5,6)]),/non-manifold/);
// Budget : refusé avant tout calcul de phase, et l'entrée déjà trop lourde aussi.
const gros=disques(40000);
assert.throws(()=>relierBoucles(gros,[arete(gros,1,2),arete(gros,40002,40003)],8),/trop lourd/);
assert.throws(()=>relierBoucles({pos:new Float64Array(9),faces:new Uint32Array(600003)},[0,1]),/trop lourd/);
// Des boîtes très chevauchantes peuvent épuiser le budget sans intersection avec le pont.
const dense=ajouter(disques(1024),[[-10,30,0],[30,-10,0],[30,30,0]],Array.from({length:3072},(_,i)=>i%3));
assert.throws(()=>relierBoucles(dense,[arete(dense,1,2),arete(dense,1026,1027)]),/Contrôle des intersections du pont trop lourd/);
// Coût borné : deux boucles de 40000 sommets se relient en phase échantillonnée.
const debut=Date.now(),rg=relierBoucles(gros,[arete(gros,1,2),arete(gros,40002,40003)]);
assert.equal(rg.decalage,0);assert.equal(rg.selection.length,40000);
assert(Date.now()-debut<20000);

console.log('pont : ok');
