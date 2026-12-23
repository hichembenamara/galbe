const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['uv','elements','bord'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});

// Une bande ouverte dont les arcs supérieurs vont de i vers i+1, avec un îlot UV continu.
function bande(p){
  const m=p.length,f=[],u=[];
  for(let i=0;i<m;i++){
    const j=(i+1)%m;
    f.push(i,j,m+i,j,m+j,m+i);
    const a=i/m,b=(i+1)/m;
    u.push(a,1,b,1,a,0,b,1,b,0,a,0);
  }
  const pos=Float64Array.from(p.concat(p.map(([x,y,z])=>[x,y,z-3])).flat()),faces=Uint32Array.from(f);
  const base={pos,faces,uv:Float32Array.from(u),coutures:new Uint8Array(f.length),epingles:new Uint8Array(f.length)};
  base.coutures[2]=base.coutures[f.length-3]=1;base.epingles[0]=1;
  const topo=topologieElements(base),tour=p.map((_,i)=>topo.coins[6*i]);
  return {base,tour};
}
const rect=bande([[0,0,0],[1,0,0],[2,0,0],[3,0,0],[3,1,0],[3,2,0],[2,2,0],[1,2,0],[0,2,0],[0,1,0]]);
const avant=structuredClone(rect.base),r=remplirGrille(rect.base,rect.tour,3),s=r.base,debut=avant.faces.length;
assert.deepEqual(rect.base,avant);
assert.deepEqual(remplirGrille(rect.base,rect.tour.slice().reverse(),3),r);
assert.deepEqual(r.rapport,{colonnes:3,lignes:2,decalage:0,bordsAvant:20,bordsApres:10});
assert.deepEqual(r.selection,rect.tour);
assert.equal(s.faces.length,debut+36);
assert.deepEqual(s.faces.slice(0,debut),avant.faces);
assert.deepEqual(s.pos.slice(0,avant.pos.length),avant.pos);
assert.deepEqual([...s.pos.slice(-6)],[1,1,0,2,1,0]);
assert.deepEqual([...r.correspondance.sommets],Array.from({length:22},(_,i)=>i<20?i:-1));
assert.deepEqual([...r.correspondance.coins],Array.from({length:debut+36},(_,i)=>i<debut?i:-1));
assert.deepEqual(s.uv.slice(0,2*debut),avant.uv);
const t=topologieElements(s),{oppose}=voisinageAretes(s,t);
for(const [i,e] of r.selection.entries()){
  const c=6*i,d=oppose[c];
  assert(d>=debut);assert.equal(e,t.coins[d]);
  assert.equal(s.faces[c],s.faces[suivantUV(d)]);assert.equal(s.faces[suivantUV(c)],s.faces[d]);
  assert.equal(s.coutures[c],1);assert.equal(s.coutures[d],1);
}
for(let c=debut;c<s.faces.length;c++){
  const d=oppose[c];
  assert(d>=0);
  if(d>=debut){assert.equal(s.coutures[c],0);assert(areteContinueUV(s.faces,s.uv,c,d))}
  const u=s.uv[2*c],v=s.uv[2*c+1];
  assert(u>=0&&u<=1&&v>=0&&v<=1);
  if(c%3===0){
    const [x,y,a,b,h,k]=s.uv.subarray(2*c,2*c+6);
    assert((a-x)*(k-y)-(h-x)*(b-y)>0);
  }
}
verifierCoutures(s);
assert.equal(ilotsUV(s).nombre,2);
assert.equal(ilotsUV(s).aplatis,0);

const courbe=bande([[0,0,0],[2,-1,.5],[4,0,0],[5,1,1],[4,4,0],[2,5,2],[0,4,0],[-1,3,1]]);
const sansUV={pos:courbe.base.pos,faces:courbe.base.faces};
const coons=remplirGrille(sansUV,courbe.tour);
assert.deepEqual(coons.rapport,{colonnes:2,lignes:2,decalage:0,bordsAvant:16,bordsApres:8});
assert.deepEqual([...coons.base.pos.slice(-3)],[2,2,2.25]);
assert.deepEqual(Object.keys(coons.base).sort(),['faces','pos']);
assert.equal(coons.correspondance,undefined);
assert(remplirGrille({...sansUV,attributs:{}},courbe.tour).correspondance);
const rond=bande(Array.from({length:10},(_,i)=>[Math.cos(i*Math.PI/5),Math.sin(i*Math.PI/5),0]));
for(const cols of [1,2,3,4])for(const offset of [-9,-1,0,1,9]){
  const resultat=remplirGrille(rond.base,rond.tour,cols,offset);
  assert.deepEqual(resultat.selection,rond.tour.slice(offset).concat(rond.tour.slice(0,offset)));
  assert.equal(resultat.rapport.decalage,offset);
  assert.equal(resultat.base.faces.length-rond.base.faces.length,6*cols*(5-cols));
}
const inverse={pos:sansUV.pos,faces:sansUV.faces.slice()};
for(let c=0;c<inverse.faces.length;c+=3)[inverse.faces[c],inverse.faces[c+1]]=[inverse.faces[c+1],inverse.faces[c]];
const ti=topologieElements(inverse),choix=courbe.tour.map((_,i)=>ti.coins[6*i]);
assert.deepEqual(remplirGrille(inverse,choix).selection,choix.slice().reverse());
for(const sel of [[],[1,2],null,rect.tour.slice(1),[0,0,0,0],[...rect.tour.slice(0,9),-1],rect.tour.slice(0,4)])
  assert.throws(()=>remplirGrille(rect.base,sel));
for(const cols of [-1,0,null,'2',.5,5,NaN])assert.throws(()=>remplirGrille(rect.base,rect.tour,cols),/colonnes/);
for(const d of [null,'1',.5,10,-10,Infinity])assert.throws(()=>remplirGrille(rect.base,rect.tour,3,d),/Décalage/);
const tri={pos:Float64Array.of(0,0,0,1,0,0,1,1,0,0,1,0),faces:Uint32Array.of(0,1,2,0,2,3)};
assert.throws(()=>remplirGrille(tri,[0,1,3,4]),/arête existante/);
const croise=bande([[0,0,0],[2,2,0],[0,2,0],[2,0,0]]);
assert.throws(()=>remplirGrille(croise.base,croise.tour),/replie/);
const plat=bande([[0,0,0],[1,0,0],[2,0,0],[0,1,0]]);
assert.throws(()=>remplirGrille(plat.base,plat.tour),/aplati/);
const pince={pos:Float64Array.from([...sansUV.pos,-2,0,0,-1,-1,0]),faces:Uint32Array.from([...sansUV.faces,0,16,17])};
assert.throws(()=>remplirGrille(pince,courbe.tour),/pincé/);
assert.throws(()=>remplirGrille({...rect.base,pos:new Float64Array(3*299999)},rect.tour,3),/lourd/);
assert.throws(()=>remplirGrille({...rect.base,faces:new Uint32Array(3*199989)},rect.tour,3),/lourd/);
console.log('Remplissage en grille vérifié sur rectangle subdivisé, contour irrégulier gauchi, orientations, décalages, UV et refus.');
