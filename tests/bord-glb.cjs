'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const agent=path.resolve(__dirname,'../dist/galbe-agent.cjs'),recette=path.resolve(__dirname,'../examples/Levre.json');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-levre-'));
const lancer=(...args)=>JSON.parse(require('node:child_process').execFileSync(process.execPath,[agent,...args],{cwd:dir}));
function verifier(nom){
  const scene=JSON.parse(fs.readFileSync(path.join(dir,nom)));
  const mesures=lancer(nom,'--requete','mesure.json').objets;
  assert.equal(scene.objets.length,2);
  return scene.objets.map((o,i)=>{
    const {faces,pos,uv}=scene.bases[o.base],m=mesures[i];
    assert.deepEqual([m.sommets,m.triangles,m.bords,m.conflits,m.degeneres,m.euler],[12,i?18:16,i?4:6,0,0,1]);
    assert(Math.abs(m.aireMm2-(i?3984:3720))<1e-4);
    assert.equal(uv.length,2*faces.length);
    // Chaque paire de triangles de la lèvre regarde vers l’extérieur du carter.
    const cotes=new Set();
    for(let k=30;k<faces.length;k+=3){
      const [a,b,c]=faces.slice(k,k+3).map(v=>pos.slice(3*v,3*v+3));
      const x=(b[1]-a[1])*(c[2]-a[2])-(b[2]-a[2])*(c[1]-a[1]);
      const y=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);
      assert(x*a[0]+y*a[1]>0);
      assert([a,b,c].every(p=>Math.min(Math.abs(p[2]-6),Math.abs(p[2]-12))<1e-6));
      cotes.add(x?Math.sign(x):2*Math.sign(y));
      assert.equal(o.affectation[k/3],1);
    }
    assert.deepEqual(cotes,new Set(i?[-1,1,2,-2]:[-1,1,2]));
    return uv;
  });
}
try{
  fs.writeFileSync(path.join(dir,'mesure.json'),JSON.stringify({action:'mesurer',temps:0}));
  const r=lancer('--requete',recette,'--sortie','Levre.galbescene');
  const bords=r.etapes.filter(e=>e.action==='extruderBord');
  assert.deepEqual(bords.map(e=>[e.boucle,e.bordsAvant,e.bordsApres,e.indices.length,e.ilotsAvant,e.ilotsApres]),
    [[false,4,6,3,5,6],[true,4,4,4,5,6]]);
  const uv=verifier('Levre.galbescene');
  lancer('Levre.galbescene','--sortie','Levre.glb');
  lancer('Levre.glb','--sortie','Retour.galbescene');
  const retour=verifier('Retour.galbescene');
  for(const [i,carte] of uv.entries())assert(carte.every((x,j)=>Math.abs(x-retour[i][j])<1e-7));
  console.log('Carters ouverts, projet et GLB, 6 et 4 arêtes libres, flancs orientés, matières et UV vérifiés.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
