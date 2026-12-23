'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const lire=nom=>fs.readFileSync(__dirname+'/../'+nom);
vm.runInThisContext(lire('portable/moteur.js').toString().replace('/*WASM*/',lire('dist/galbe.wasm').toString('base64')));
for(const nom of ['rendu','uv','elements','attributs','propagation','trianguler','polygones','import','bord'])
  vm.runInThisContext(lire('studio/'+nom+'.js').toString(),{filename:nom+'.js'});

const base=lireOBJ(lire('examples/Equerre.obj').toString(),true),a=base.attributs,m=base.faces.length;
base.epingles=Uint8Array.from(base.faces,(_,i)=>+(i===1||i===12||i===21));
a.champs.push(
  {nom:'UV:Patron',mode:'coins',type:'vecteur',valeurs:Float64Array.from(
    Array.from(base.faces,(_,i)=>[1-base.uv[2*i],base.uv[2*i+1],base.coutures[i]]).flat())},
  {nom:'Pli',mode:'aretes',type:'nombre',valeurs:Float64Array.from(a.aretes,i=>i/100)},
  {nom:'Poids',mode:'sommets',type:'nombre',valeurs:Float64Array.from(a.sommets,i=>i/20)},
  {nom:'Dessus',mode:'faces',type:'selection',valeurs:Uint8Array.from(a.faces,(_,i)=>+(i>=4&&i<8))});
const avant=structuredClone(base),delta=[.5,-1,2],{base:b,rapport}=extruderPolygone(base,2,delta);
assert.deepEqual(base,avant);
assert.deepEqual(rapport,{polygone:2,delta,flancs:[10,11,12,13,14,15]});
verifierAttributs(b,false,true);verifierCoutures(b);verifierEpinglesUV(b);verifierTopologieRattle(b,true);
assert.deepEqual(indicesEpinglesUV(b),[1,12,21]);
assert.deepEqual(b.uv.slice(0,2*m),base.uv);
for(const mode of ['faces','coins','sommets']){
  const ids=b.attributs[mode];
  assert.deepEqual(ids.slice(0,a[mode].length),a[mode]);
  assert(ids.slice(a[mode].length).every(v=>v>=a.prochain));
}
const valeurs=(nom,mode)=>champAttribut(b,nom,mode).valeurs;
assert.deepEqual(valeurs('Poids','sommets').slice(12),champAttribut(base,'Poids','sommets').valeurs.slice(6));
assert.deepEqual([...valeurs('Dessus','faces').keys()].filter(i=>valeurs('Dessus','faces')[i]),[4,5,6,7]);
const carte=valeurs('UV:Patron','coins');
for(let i=0;i<b.faces.length;i++)
  assert.deepEqual([...carte.slice(3*i,3*i+3)],[i<m?1-b.uv[2*i]:b.uv[2*i],b.uv[2*i+1],b.coutures[i]]);
const topo=topologieElements(b),pli=valeurs('Pli','aretes');
assert(!voisinageAretes(b,topo).oppose.some(i=>i<0));
for(const id of a.aretes){
  const k=b.attributs.aretes.indexOf(id);
  assert(k>=0);assert.equal(pli[k],id/100);
}
assert.equal(parcourirPolygonesOBJ(b,({id,sommets,bords})=>{
  if(id<10)return;
  const i=id-10,j=(i+1)%6;
  assert.deepEqual(sommets,[6+i,6+j,12+j,12+i]);
  assert(bords.every(c=>b.coutures[c]));
  assert.deepEqual(bords.map(c=>[b.uv[2*c],b.uv[2*c+1]]),[[0,0],[1,0],[1,1],[0,1]]);
}),15);
const etage=extruderPolygone(b,2,[0,0,1]);
assert.deepEqual(etage.rapport.flancs,[16,17,18,19,20,21]);
verifierTopologieRattle(etage.base,true);
assert.deepEqual(extruderPolygone(etage.base,10,[0,-1,0]).rapport.flancs,[22,23,24,25]);

// À l’angle rentrant du L, une extrusion normale recouvrirait la paroi voisine.
assert.throws(()=>extruderPolygone(base,5,[0,1,0]),/intersection/);
assert.throws(()=>extruderPolygone(base,6,[1,0,0]),/intersection/);
const directions=[[0,0,-1],[0,0,1],[0,-1,0],[1,0,0],[.5,1,0],[1,.5,0],[0,1,0],[-1,0,0],[-1,0,0]];
for(const [i,d] of directions.entries()){
  const {base:piece,rapport}=extruderPolygone(base,i+1,d);
  assert.equal(rapport.flancs.length,[6,6,4,4,4,4,4,3,3][i]);
  verifierAttributs(piece,false,true);verifierTopologieRattle(piece,true);
}

// Un contour libre reste libre au pied des flancs, dans les deux sens de parcours.
for(const n of [4,5,16,64])for(const sens of [1,-1]){
  const angles=Array.from({length:n},(_,i)=>sens*i*2*Math.PI/n);
  const obj=angles.map(t=>'v '+Math.cos(t)+' '+Math.sin(t)+' 0').join('\n')+'\nf '+angles.map((_,i)=>i+1).join(' ');
  const p=lireOBJ(obj,true),r=extruderPolygone(p,1,[.1,0,sens]).base;
  assert.equal(r.uv,undefined);assert.equal(r.faces.length/3,3*n-2);
  assert.equal(voisinageAretes(r,topologieElements(r)).oppose.filter(i=>i===-1).length,n);
  assert.equal(parcourirPolygonesOBJ(r,()=>{}),1+n);
}
for(const id of [0,1.5,'2',10,200001])assert.throws(()=>extruderPolygone(base,id,delta));
for(const d of [null,[0,1],['0',1,2],[0,1,NaN],[0,0,0],[0,0,999999],[1,1,0]])
  assert.throws(()=>extruderPolygone(base,2,d));
assert.throws(()=>extruderPolygone(base,2,[0,0,-1]),/intersection/);
const obstacle=lireOBJ('v 0 0 0\nv 4 0 0\nv 4 4 0\nv 0 4 0\nv 1 1 2\nv 2 1 2\nv 2 2 2\nf 1 2 3 4\nf 5 6 7',true);
assert.throws(()=>extruderPolygone(obstacle,1,[0,0,2]),/intersection/);
const invalide=structuredClone(base);
champAttribut(invalide,'OBJ:face','faces').valeurs[m/3-1]=200000;
assert.throws(()=>extruderPolygone(invalide,2,delta),/Limite/);
assert.deepEqual(base,avant);
console.log('Extrusion du contour, flancs ordonnés, UV et épingles, attributs, répétition, bords et intersections vérifiés.');
