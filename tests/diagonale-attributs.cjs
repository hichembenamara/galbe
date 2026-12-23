const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['uv','elements','attributs','propagation','diagonale'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});
const base={pos:Float64Array.of(0,0,0,4,0,0,3,2,0,0,2,0),faces:Uint32Array.of(0,1,2,0,2,3),
  uv:Float32Array.of(0,0,1,0,1,1,0,0,1,1,0,1),coutures:Uint8Array.of(1,0,0,0,0,1),epingles:Uint8Array.of(0,1,0,1,0,0)};
base.attributs=creerAttributs(base);
const carte=Float64Array.from(Array.from(base.faces,(_,i)=>[1-base.uv[2*i],base.uv[2*i+1],base.coutures[i]]).flat());
base.attributs.champs=[
  {nom:'UV:Miroir',mode:'coins',type:'vecteur',valeurs:carte},
  {nom:'Masque',mode:'coins',type:'nombre',valeurs:Float64Array.from(base.faces)},
  {nom:'Découpe',mode:'faces',type:'selection',valeurs:Uint8Array.of(0,1)}
];
function rotation(b){
  const r=tournerArete(b,[2]);
  return conserverEpinglesUV(b,r.base,r.correspondance);
}
const original=structuredClone(base),r=rotation(base);
assert.deepEqual(base,original);verifierAttributs(r,false,true);
const faux=tournerArete(base,[2]);
faux.correspondance.coins[1]=-1;
assert.throws(()=>propagerAttributs(base,faux.base,faux.correspondance),/Correspondance/);
assert.deepEqual(r.epingles,base.epingles);assert.deepEqual(r.attributs.faces,base.attributs.faces);
assert.deepEqual([...r.attributs.coins],[8,2,3,4,9,6]);
const [miroir,masque,choix]=r.attributs.champs;
assert.deepEqual([...masque.valeurs],[...r.faces]);assert.deepEqual([...choix.valeurs],[0,1]);
for(let i=0;i<6;i++)assert.deepEqual([...miroir.valeurs.slice(3*i,3*i+3)],[1-r.uv[2*i],r.uv[2*i+1],r.coutures[i]]);
for(const [modifier,motif] of [
  [b=>b.epingles[0]=1,/épingles/],
  [b=>b.attributs.champs[0].valeurs[8]=1,/Couture/],
  [b=>b.attributs.champs[0].valeurs[0]=.5,/discontinues/],
  [b=>b.attributs.champs[1].valeurs[4]=10,/discontinues/]
]){
  const b=structuredClone(base);modifier(b);const avant=structuredClone(b);
  assert.throws(()=>rotation(b),motif);assert.deepEqual(b,avant);
}
console.log('Rotation avec carte UV miroir, épingles, identifiants et champs par coin et par face vérifiée.');
