const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['uv','elements','attributs','propagation','bord'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});
const bas={pos:Float64Array.of(0,0,0,1,0,0,2,0,0,2,1,0,2,2,0,1,2,0,0,2,0,0,1,0,1,1,0),
  faces:Uint32Array.from(Array.from({length:8},(_,i)=>[i,(i+1)%8,8]).flat())};
bas.uv=Float32Array.from([...bas.faces].flatMap(i=>[bas.pos[i*3]/2,bas.pos[i*3+1]/2]));
const {base,selection}=extruderBord(bas,[0,3,5,7,9,11,13,15],[0,0,-1]);
base.epingles=new Uint8Array(base.faces.length);base.epingles[1]=base.epingles[50]=1;
base.attributs=creerAttributs(base);
const carte=Float64Array.from(Array.from(base.faces,(_,i)=>[1-base.uv[2*i],base.uv[2*i+1],base.coutures[i]]).flat());
base.attributs.champs=[
  {nom:'UV:Miroir',mode:'coins',type:'vecteur',valeurs:carte},
  {nom:'Poids',mode:'sommets',type:'nombre',valeurs:new Float64Array(17).fill(.75)},
  {nom:'Repères',mode:'aretes',type:'selection',valeurs:Uint8Array.from(base.attributs.aretes,(_,i)=>Number(selection.includes(i)))}
];
const avant=structuredClone(base),r=remplirGrille(base,selection),b=conserverEpinglesUV(base,r.base,r.correspondance);
assert.deepEqual(base,avant);verifierAttributs(b,false,true);
for(const mode of ['sommets','aretes','faces','coins']){
  const anciens=base.attributs[mode],ids=b.attributs[mode];
  assert.deepEqual(ids.slice(0,anciens.length),anciens);
  assert(ids.slice(anciens.length).every(v=>v>=base.attributs.prochain));
}
assert.deepEqual(indicesEpinglesUV(b),[1,50]);
const [miroir,poids,reperes]=b.attributs.champs;
assert.deepEqual([...poids.valeurs],[...Array(17).fill(.75),0]);
assert.deepEqual([...reperes.valeurs].flatMap((v,i)=>v?[i]:[]),selection);
for(let i=0;i<b.faces.length;i++){
  const u=b.uv[2*i],v=b.uv[2*i+1];
  assert.deepEqual([...miroir.valeurs.slice(3*i,3*i+3)],[i<base.faces.length?1-u:u,v,b.coutures[i]]);
}
console.log('Grille, carte miroir, poids du centre, contour nommé, épingles et identifiants vérifiés.');
