'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const agent=path.resolve(__dirname,'../dist/galbe-agent.cjs'),recette=path.resolve(__dirname,'../examples/Panneau.json');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-panneau-'));
const lancer=(...args)=>JSON.parse(require('node:child_process').execFileSync(process.execPath,[agent,...args],{cwd:dir}));
const points=[[-15,-15],[15,-15],[9,11],[-15,15]];
function verifier(nom){
  const scene=JSON.parse(fs.readFileSync(path.join(dir,nom)));
  assert.equal(scene.objets.length,2);
  for(const [index,o] of scene.objets.entries()){
    const {faces,pos,uv}=scene.bases[o.base],contour=new Set();
    assert.equal(pos.length,12);assert.equal(faces.length,6);assert.equal(uv.length,12);
    // Le GLB réordonne les sommets à la première utilisation.
    const ids=faces.map((v,i)=>{
      const [x,y,z]=pos.slice(3*v,3*v+3);
      const id=points.findIndex(([a,b])=>Math.hypot(a-x,b-y,z)<1e-6);
      assert(id>=0);
      const [a,b]=points[id];
      assert(Math.abs(uv[2*i]-(a+15)/30)<1e-7&&Math.abs(uv[2*i+1]-(b+15)/30)<1e-7);
      return id;
    });
    const diagonale=index?'1-3':'0-2';
    let aire=0;
    for(let i=0;i<6;i+=3){
      for(let j=0;j<3;j++){
        const a=ids[i+j],b=ids[i+(j+1)%3];
        if(contour.delete(b+'-'+a))assert.equal([a,b].sort().join('-'),diagonale);
        else contour.add(a+'-'+b);
      }
      const [[x,y],[u,v],[p,q]]=ids.slice(i,i+3).map(v=>points[v]);
      const double=(u-x)*(q-y)-(v-y)*(p-x);
      assert(double>0);aire+=double/2;
    }
    assert.equal(aire,750);assert.deepEqual(contour,new Set(['0-1','1-2','2-3','3-0']));
  }
}
try{
  const r=lancer('--requete',recette,'--sortie','Panneau.galbescene');
  const etape=r.etapes.find(e=>e.action==='tournerArete');
  assert.deepEqual([etape.diagonaleAvant,etape.diagonaleApres],[[0,2],[1,3]]);
  verifier('Panneau.galbescene');
  lancer('Panneau.galbescene','--sortie','Panneau.glb');
  lancer('Panneau.glb','--sortie','Retour.galbescene');
  verifier('Retour.galbescene');
  console.log('Panneau avant et après rotation, projet et retour GLB, 750 mm², quatre bords orientés et UV vérifiés.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
