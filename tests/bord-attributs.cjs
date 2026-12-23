const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['uv','elements','attributs','propagation','bord'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});
const base={pos:Float64Array.of(0,0,0,4,0,0,4,2,0,0,2,0),faces:Uint32Array.of(0,1,2,0,2,3),
  uv:Float32Array.of(0,0,1,0,1,1,0,0,1,1,0,1),coutures:new Uint8Array(6),epingles:Uint8Array.of(0,1,0,0,0,1)};
base.attributs=creerAttributs(base);
const carte=Float64Array.from(Array.from(base.faces,(_,i)=>[1-base.uv[2*i],base.uv[2*i+1],0]).flat());
base.attributs.champs=[
  {nom:'UV:Miroir',mode:'coins',type:'vecteur',valeurs:carte},
  {nom:'Poids',mode:'sommets',type:'nombre',valeurs:Float64Array.of(1,.75,.5,.25)},
  {nom:'Repères',mode:'sommets',type:'selection',valeurs:Uint8Array.of(1,1,0,1)}
];
const avant=structuredClone(base);
for(const choix of [[4,0],[0,1,3,4]]){
  const r=extruderBord(base,choix,[0,0,4]),b=conserverEpinglesUV(base,r.base,r.correspondance);
  assert.deepEqual(base,avant);verifierAttributs(b,false,true);
  for(const mode of ['sommets','aretes','faces','coins']){
    const anciens=base.attributs[mode],ids=b.attributs[mode];
    assert.deepEqual(ids.slice(0,anciens.length),anciens);
    assert(ids.slice(anciens.length).every(v=>v>=base.attributs.prochain));
  }
  assert.deepEqual(indicesEpinglesUV(b),[1,5]);
  const [miroir,poids,reperes]=b.attributs.champs;
  assert.deepEqual([...poids.valeurs.slice(4)],choix.length===2?[.25,1,.75]:[1,.75,.5,.25]);
  assert([...reperes.valeurs.slice(4)].every(v=>v===0));
  for(let i=0;i<b.faces.length;i++){
    const u=b.uv[2*i],v=b.uv[2*i+1];
    assert.deepEqual([...miroir.valeurs.slice(3*i,3*i+3)],[i<6?1-u:u,v,b.coutures[i]]);
  }
}
console.log('Extrusion du bord avec carte miroir, poids, épingles, sélections et identifiants vérifiée.');
