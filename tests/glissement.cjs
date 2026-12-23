const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['rendu','animation','modificateurs','operations','uv','scene','elements','boucles','glissement'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});

// Auxiliaires indépendants du glissement.
const arete=(base,a,b)=>{
  const {aretes}=topologieElements(base);
  for(let e=0;e<aretes.length/2;e++)if(aretes[2*e]===Math.min(a,b)&&aretes[2*e+1]===Math.max(a,b))return e;
  throw Error('arête absente '+a+'-'+b);
};
const point=(b,i)=>[...b.pos.slice(3*i,3*i+3)];
const proche=(a,b,eps=1e-6)=>{assert.equal(a.length,b.length);for(let i=0;i<a.length;i++)assert(Math.abs(a[i]-b[i])<eps,i+' : '+a[i]+' ≠ '+b[i])};
const ferme=base=>{
  const arcs=new Set();
  for(let i=0;i<base.faces.length;i++){
    const cle=base.faces[i]+','+base.faces[suivantUV(i)];
    assert(!arcs.has(cle));arcs.add(cle);
  }
  for(const arc of arcs)assert(arcs.has(arc.split(',').reverse().join(',')));
};
// Glissement contrôlé : entrée intacte, résultat répété identique, ordre inversé identique, topologie et coutures conservées,
// chaque sommet de rail posé à la fraction voulue de son rail, tous les autres immobiles.
const glisse=(base,indices,f)=>{
  const avant=structuredClone(base),r=glisserAretes(base,indices,f);
  assert.deepEqual(base,avant);
  assert.deepEqual(glisserAretes(base,indices,f),r);
  assert.deepEqual(glisserAretes(base,[...indices].reverse(),f),r);
  assert.deepEqual(r.selection,[...new Set(indices)].sort((a,b)=>a-b));
  assert.deepEqual(r.base.faces,base.faces);assert.deepEqual(r.base.coutures,base.coutures);
  assert(r.base.pos instanceof Float64Array);
  const sources=new Map(r.rails),{aretes}=topologieElements(base);
  assert.deepEqual(r.rails.map(p=>p[0]),[...new Set(indices.flatMap(e=>[aretes[2*e],aretes[2*e+1]]))].sort((a,b)=>a-b));
  for(let v=0;v<base.pos.length/3;v++){
    const w=sources.get(v),p=point(base,v);
    if(w===undefined)assert.deepEqual(point(r.base,v),p);
    else{
      arete(base,v,w);assert(!sources.has(w));
      proche(point(r.base,v),p.map((x,k)=>x+(base.pos[3*w+k]-x)*Math.abs(f)),1e-12);
    }
  }
  for(let i=0;i<base.faces.length;i+=3)verifierTriangleElements(r.base.pos,...base.faces.slice(i,i+3));
  return r;
};
// Règle de signe, recalculée sans le module : + va vers le triangle qui porte le premier coin de la plus petite arête.
const versPremier=(base,indices,r)=>{
  const e=Math.min(...indices),{coins}=topologieElements(base),c=coins.indexOf(e),t=c-c%3,[a,b]=[base.faces[c],base.faces[suivantUV(c)]];
  const tiers=[0,1,2].map(k=>base.faces[t+k]).find(v=>v!==a&&v!==b);
  let s=0;
  for(let k=0;k<3;k++)s+=(r.base.pos[3*a+k]-base.pos[3*a+k])*(base.pos[3*tiers+k]-(base.pos[3*a+k]+base.pos[3*b+k])/2);
  return Math.sign(s);
};
const deuxSignes=(base,indices,f=.5)=>{
  const plus=glisse(base,indices,f),moins=glisse(base,indices,-f);
  assert.equal(versPremier(base,indices,plus),1);assert.equal(versPremier(base,indices,moins),-1);
  const cibles=new Map(moins.rails);
  for(const [v,w] of plus.rails)assert.notEqual(cibles.get(v),w);
  return [plus,moins];
};

// Cube : coupe -> glissement -> recoupe. La boucle coupée à mi-hauteur glissée de moitié vaut une coupe au quart ou aux trois quarts.
const cube=primitiveScene('cube'),vertical=arete(cube,0,4),milieu=couperBoucle(cube,vertical);
const [haut,bas]=deuxSignes(milieu.base,milieu.selection);
ferme(haut.base);ferme(bas.base);
const quart=couperBoucle(cube,vertical,1,.25).base,trois=couperBoucle(cube,vertical,1,.75).base;
const z=r=>r.base.pos[3*8+2];
assert.deepEqual([z(haut),z(bas)].sort((a,b)=>a-b),[-7.5,7.5]);
for(const r of [haut,bas])proche(r.base.pos,z(r)<0?quart.pos:trois.pos,1e-12);
const recoupe=couperBoucle(haut.base,arete(haut.base,0,8),2);
assert.equal(recoupe.selection.length,8);ferme(recoupe.base);
assert.deepEqual(selectionBoucle(haut.base,haut.selection[0],'boucle'),haut.selection);
// Glissements enchaînés : la sélection rendue se réutilise telle quelle.
const encore=glisse(haut.base,haut.selection,-.25);
assert.deepEqual(encore.selection,haut.selection);
// Contour d'une face du cube : un seul côté porte des arêtes voisines, l'autre est refusé.
const dessus=selectionBoucle(quart,arete(quart,8,9),'boucle');
const tourFace=[...topologieElements(cube).aretes].flatMap((v,i,l)=>i%2||cube.pos[3*v+2]>0||cube.pos[3*l[i+1]+2]>0||Math.hypot(...[0,1,2].map(k=>cube.pos[3*v+k]-cube.pos[3*l[i+1]+k]))>31?[]:[i/2]);
assert.equal(tourFace.length,4);
const essais=[.5,-.5].map(f=>{try{return glisse(cube,tourFace,f)}catch(e){return e}});
assert.equal(essais.filter(r=>r instanceof Error).length,1);
assert.match(essais.find(r=>r instanceof Error).message,/ambigu au sommet/);
assert.equal(essais.find(r=>!(r instanceof Error)).rails.length,4);
assert.equal(dessus.length,4);

// Plan : arête seule de bord à bord, puis chaîne partielle d'une grille 2×2.
const plan=primitiveScene('plan'),p1=couperBoucle(plan,arete(plan,0,1));
const [pg,pd]=deuxSignes(p1.base,p1.selection);
assert.deepEqual([pg.base.pos[12],pd.base.pos[12]].sort((a,b)=>a-b),[-7.5,7.5]);
const p2=couperBoucle(p1.base,p1.selection[0]).base,demi=[arete(p2,4,6)],chaine=[arete(p2,4,6),arete(p2,5,6)];
assert.equal(glisse(p2,demi,.3).rails.length,2);
deuxSignes(p2,chaine,.9);
assert.equal(glisse(p2,[...chaine,chaine[0]],.5).selection.length,2);
// Le bord du plan n'a de face que d'un côté.
const bord=[arete(plan,0,1)],sensBord=[.5,-.5].map(f=>{try{return glisse(plan,bord,f)}catch(e){return e.message}});
assert.equal(sensBord.filter(r=>typeof r==='string').length,1);
assert.match(sensBord.find(r=>typeof r==='string'),/Pas de quad de ce côté/);

// Cylindre : boucle coupée glissée le long des génératrices, bord refusé vers l'éventail, accepté vers le flanc.
const cyl=primitiveScene('cylindre',8),y=couperBoucle(cyl,arete(cyl,0,9));
const [yh,yb]=deuxSignes(y.base,y.selection,.5);
ferme(yh.base);ferme(yb.base);assert.equal(yh.rails.length,8);
const tour=selectionBoucle(cyl,arete(cyl,0,1),'boucle'),sensTour=[.4,-.4].map(f=>{try{return glisse(cyl,tour,f)}catch(e){return e.message}});
assert.equal(sensTour.filter(r=>typeof r==='string').length,1);
assert.match(sensTour.find(r=>typeof r==='string'),/Pas de quad|ambigu/);
const recoupeCyl=couperBoucle(yh.base,arete(yh.base,...yh.rails[0]),2);
assert.equal(recoupeCyl.selection.length,16);ferme(recoupeCyl.base);

// Objet biseauté de l'exemple : dernière pièce, boucle de l'arête 13.
const scene=JSON.parse(fs.readFileSync(__dirname+'/../examples/Biseau-boucles.galbescene','utf8')).objets.at(-1).base;
const biseau={pos:Float64Array.from(scene.pos),faces:Uint32Array.from(scene.faces)},boucle=selectionBoucle(biseau,13,'boucle');
assert(boucle.length>=4&&boucle.includes(13));
const [bp,bm]=deuxSignes(biseau,boucle,.5);
assert.equal(bp.rails.length,boucle.length);assert.equal(bm.rails.length,boucle.length);
ferme(bp.base);ferme(bm.base);
assert.deepEqual(selectionBoucle(bp.base,13,'boucle'),boucle);
// Recoupe le long de la boucle glissée, par l'anneau de ses rails : même découpe qu'avant le glissement.
const railBiseau=arete(biseau,...bp.rails[0]),recoupeBiseau=couperBoucle(bp.base,railBiseau);
assert.equal(recoupeBiseau.selection.length,boucle.length);ferme(recoupeBiseau.base);
assert.deepEqual(recoupeBiseau.base.faces,couperBoucle(biseau,railBiseau).base.faces);

// UV : carte affine conservée exactement, coutures inchangées, îlots de la boîte suivis face par face.
const carte={...plan,uv:Float32Array.from([...plan.faces].flatMap(i=>[(plan.pos[3*i]+15)/30,(plan.pos[3*i+1]+15)/30])),coutures:new Uint8Array([1,0,0,0,0,0])};
const u1=couperBoucle(carte,arete(carte,0,1)),u2=couperBoucle(u1.base,u1.selection[0]).base;
for(const [b,sel] of [[u1.base,u1.selection],[u2,[arete(u2,4,6)]],[u2,[arete(u2,4,6),arete(u2,5,6)]]])for(const f of [.25,-.6]){
  const r=glisse(b,sel,f).base;
  assert(r.uv instanceof Float32Array);assert.equal(r.uv.length,2*r.faces.length);verifierCoutures(r);
  for(let i=0;i<r.faces.length;i++)for(let k=0;k<2;k++)assert(Math.abs(r.uv[2*i+k]-(r.pos[3*r.faces[i]+k]+15)/30)<1e-6);
}
const boite=projeterUV(cube,'boite'),bm5=couperBoucle(boite,vertical);
for(const f of [.5,-.5]){
  const r=glisse(bm5.base,bm5.selection,f).base,temoin=couperBoucle(boite,vertical,1,r.pos[26]<0?.25:.75).base;
  proche(r.pos,temoin.pos,1e-12);proche(r.uv,temoin.uv);
}
assert.equal(glisse(carte,[arete(carte,0,1)],sensBord.findIndex(r=>typeof r!=='string')?-.5:.5).base.uv.length,12);
// La sélection suit une frontière d'îlot : refus plutôt qu'une carte arbitraire.
const fendue={...u1.base,uv:u1.base.uv.map((v,i)=>u1.base.pos[3*u1.base.faces[i>>1]]>1e-9||u1.base.faces.slice(3*Math.floor(i/6),3*Math.floor(i/6)+3).some(s=>u1.base.pos[3*s]>1e-9)?v+.25:v)};
assert.throws(()=>glisserAretes(fendue,u1.selection,.5),/UV discontinus/);
assert.throws(()=>glisserAretes({...carte,uv:new Float32Array(4)},[arete(carte,0,1)],.5),/UV invalides/);

// Sécurité et refus explicites.
const sel=milieu.selection,m=milieu.base;
for(const f of [0,1,-1,1.5,NaN,Infinity,'0.5',undefined,null])assert.throws(()=>glisserAretes(m,sel,f),/Facteur de glissement invalide/);
for(const i of [undefined,null,'0',0,{length:1,0:0},[]])assert.throws(()=>glisserAretes(m,i,.5),/Aucune arête/);
for(const i of [-1,1e9,1.5,'0',null,undefined,NaN])assert.throws(()=>glisserAretes(m,[sel[0],i],.5),/Arête inconnue/);
assert.throws(()=>glisserAretes(cube,[arete(cube,4,6)],.5),/diagonale/);
// Croix dans la grille : trois arêtes sélectionnées au même sommet.
assert.throws(()=>glisserAretes(p2,[...chaine,arete(p2,6,7)],.5),/se ramifie/);
// Angle droit : aucune ou deux arêtes voisines selon le côté.
assert.throws(()=>glisserAretes(p2,[arete(p2,4,6),arete(p2,6,7)],.5),/ambigu/);
assert.throws(()=>glisserAretes(p2,[arete(p2,4,6),arete(p2,6,7)],-.5),/ambigu/);
// Deux boucles voisines : chacune glisserait vers l'autre.
const double=couperBoucle(cube,vertical,2);
assert.throws(()=>glisserAretes(double.base,double.selection,.5),/sommet sélectionné/);
assert.throws(()=>glisserAretes(double.base,double.selection,-.5),/sommet sélectionné/);
// Arête partagée par trois faces, triangle sans quad.
const aile={pos:new Float64Array([0,0,0,1,0,0,0,1,0,0,0,1,0,-1,0]),faces:new Uint32Array([0,1,2,0,1,3,0,1,4])};
assert.throws(()=>glisserAretes(aile,[0],.5),/non-manifold/);
const tri={pos:new Float64Array([0,0,0,1,0,0,0,1,0]),faces:new Uint32Array([0,1,2])};
assert.throws(()=>glisserAretes(tri,[0],.5),/Pas de quad/);
// Quad concave plié le long de l'arête : en glissant presque jusqu'au bout de ses rails, un triangle se retournerait.
const fleche={pos:new Float64Array([0,0,0,10,0,0,10,10,0,0,10,0,20,0,1,13,5,.3]),faces:new Uint32Array([0,1,2,0,2,3,1,4,5,1,5,2])};
const pointe=[arete(fleche,1,2)];
glisse(fleche,pointe,.1);glisse(fleche,pointe,-.1);
const forts=[.99,-.99].map(f=>{try{return glisserAretes(fleche,pointe,f)}catch(e){return e.message}});
assert.equal(forts.filter(r=>typeof r==='string').length,1);
assert.match(forts.find(r=>typeof r==='string'),/se retournerait/);

// Limites : maillage trop lourd refusé, grande boucle traitée.
const N=100001,rp=new Float64Array(6*(N+1)),rf=new Uint32Array(6*N);
for(let i=0;i<=N;i++){rp[6*i]=rp[6*i+3]=i;rp[6*i+4]=1}
for(let i=0;i<N;i++)rf.set([2*i,2*i+2,2*i+3,2*i,2*i+3,2*i+1],6*i);
assert.throws(()=>glisserAretes({pos:rp,faces:rf},[0],.5),/trop lourd/);
const grand=primitiveScene('cylindre',128),g=couperBoucle(grand,arete(grand,0,129));
assert.equal(glisse(g.base,g.selection,.999).rails.length,128);
assert.equal(glisse(g.base,g.selection,-1e-6).rails.length,128);
console.log('glissement : ok');
