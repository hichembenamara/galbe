const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['operations','scene','elements','uv','attributs','propagation','biseau'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'));
const cube=projeterUV(primitiveScene('cube'),'boite'),topo=topologieElements(cube);
const liste=n=>Array.from({length:n},(_,i)=>i);
const vives=liste(topo.aretes.length/2).filter(e=>!voisinageAretes(cube,topo).plat[e]);
const haut=vives.filter(e=>[0,1].every(k=>cube.pos[3*topo.aretes[2*e+k]+2]===15));
assert.equal(vives.length,12);assert.equal(haut.length,4);
const modes=['sommets','aretes','faces','coins'],a=creerAttributs(cube);
for(const mode of modes){
  const n=a[mode].length;
  for(const type of ['selection','nombre','vecteur']){
    const valeurs=type==='selection'?Uint8Array.from(liste(n),i=>mode==='aretes'?haut.includes(i):i%2):
      Float64Array.from(liste((type==='vecteur'?3:1)*n),i=>i+.25);
    a.champs.push({nom:mode+'_'+type,mode,type,valeurs});
  }
}
const carte={nom:'UV:cube',mode:'coins',type:'vecteur',valeurs:Float64Array.from(liste(3*cube.faces.length),j=>
  j%3===2?cube.coutures[Math.floor(j/3)]:cube.uv[2*Math.floor(j/3)+j%3])};
a.champs.push(carte);
const base={...cube,attributs:a},avant=structuredClone(base);
const coinCube=(pos,i)=>liste(8).find(j=>[0,1,2].every(k=>Math.sign(pos[3*i+k])===Math.sign(cube.pos[3*j+k])));
for(const choix of [haut,vives])for(const segments of [1,3]){
  const sans=biseauterAretes(cube,choix,2,segments);
  assert.deepEqual(Object.keys(sans),['base','selection']);
  const r=biseauterAretes(base,choix,2,segments);
  assert.deepEqual(r.base,sans.base);assert.deepEqual(r.selection,sans.selection);
  const b=conserverEpinglesUV(base,r.base,r.correspondance),sortie=b.attributs;
  verifierAttributs(b,false,true);
  const sommets=liste(b.pos.length/3).map(i=>coinCube(b.pos,i));
  const sources={sommets,faces:[],coins:[],aretes:[]};
  const apres=topologieElements(b),rails=new Set(r.selection);
  // Les parents des triangles de surface se retrouvent par les octants de leurs trois sommets.
  for(let i=0;i<b.faces.length;i+=3){
    const triangle=[...b.faces.slice(i,i+3)].map(v=>sommets[v]);
    const face=new Set(triangle).size===3?liste(12).find(t=>triangle.every(v=>cube.faces.slice(3*t,3*t+3).includes(v))):-1;
    assert.notEqual(face,undefined);
    sources.faces.push(face);
    for(const v of triangle)sources.coins.push(face<0?-1:3*face+cube.faces.slice(3*face,3*face+3).indexOf(v));
  }
  for(let e=0;e<apres.aretes.length/2;e++){
    const [u,v]=[...apres.aretes.slice(2*e,2*e+2)].map(i=>sommets[i]).sort((a,b)=>a-b);
    const ancien=liste(topo.aretes.length/2).find(j=>topo.aretes[2*j]===u&&topo.aretes[2*j+1]===v)??-1;
    sources.aretes.push(choix.includes(ancien)&&!rails.has(e)?-1:ancien);
  }
  assert.equal(rails.size,choix.length*(1+segments));
  assert.equal(sources.faces.filter(f=>f>=0).length,12);
  for(const mode of modes){
    const parents=sources[mode];
    for(const [i,s] of parents.entries()){
      const stable=mode==='sommets'?i<8:s>=0&&parents.indexOf(s)===parents.lastIndexOf(s);
      if(stable)assert.equal(sortie[mode][i],a[mode][s]);
      else assert(sortie[mode][i]>=a.prochain);
    }
    for(const c of sortie.champs.filter(c=>c.mode===mode&&c.nom!==carte.nom)){
      const entree=a.champs.find(o=>o.nom===c.nom),largeur=c.type==='vecteur'?3:1;
      assert.deepEqual([...c.valeurs],parents.flatMap(s=>s<0?Array(largeur).fill(0):[...entree.valeurs.slice(s*largeur,(s+1)*largeur)]));
    }
  }
  const ajoutes=modes.flatMap(mode=>[...sortie[mode]].filter(id=>id>=a.prochain));
  assert.deepEqual(ajoutes,liste(ajoutes.length).map(i=>a.prochain+i));
  assert.equal(sortie.prochain,a.prochain+ajoutes.length);
  const uv=sortie.champs.find(c=>c.nom===carte.nom).valeurs;
  for(let i=0;i<b.faces.length;i++)assert.deepEqual([...uv.slice(3*i,3*i+3)],[b.uv[2*i],b.uv[2*i+1],b.coutures[i]]);
}
// Extrémités d'une arête isolée : les faces retriangulées héritent du champ sans ID dupliqué.
const isolé=biseauterAretes(base,[haut[0]],2,3);
const fin=conserverEpinglesUV(base,isolé.base,isolé.correspondance);
verifierAttributs(fin,false,true);
assert(fin.attributs.champs.find(c=>c.nom==='faces_nombre').valeurs.filter(v=>v>0).length>12);
const divergente=structuredClone(base);
divergente.attributs.champs.at(-1).valeurs[0]+=.1;
assert.throws(()=>conserverEpinglesUV(divergente,isolé.base,isolé.correspondance),/ambigu.*carte UV nommée/);
for(const b of [cube,base]){
  const epingle=epinglerUV(b,[0],true);
  const r=biseauterAretes(epingle,haut,2,3);
  assert.equal(r.correspondance,undefined);
  assert.throws(()=>conserverEpinglesUV(epingle,r.base,r.correspondance),/épingles|correspondance/);
}
assert.deepEqual(base,avant);
console.log('Biseau V7 vérifié sur les quatre domaines, rails, extrémités, cartes nommées et épingles.');
