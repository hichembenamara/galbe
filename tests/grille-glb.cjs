'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const agent=path.resolve(__dirname,'../dist/galbe-agent.cjs'),recette=path.resolve(__dirname,'../examples/Capot.json');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-capot-'));
const lancer=(...args)=>JSON.parse(require('node:child_process').execFileSync(process.execPath,[agent,...args],{cwd:dir}));
function verifier(nom){
  const scene=JSON.parse(fs.readFileSync(path.join(dir,nom)));
  const [ouvert,ferme]=lancer(nom,'--requete','mesure.json').objets;
  assert.deepEqual([ouvert.bords,ouvert.triangles,ouvert.volumeSigneMm3],[20,88,null]);
  assert.deepEqual([ferme.sommets,ferme.triangles,ferme.bords,ferme.conflits,ferme.degeneres,ferme.euler],[70,136,0,0,0,2]);
  assert(Math.abs(ferme.volumeSigneMm3-15484)<.001);
  const o=scene.objets[1],{faces,pos,uv}=scene.bases[o.base],points=new Set(),raccords=new Set();
  // Le GLB regroupe les triangles par matière. Retrouver la cellule par position.
  const dx=[0,2.5,4,4.5,4,2.5,0],dy=[0,1.5,2,1.5,0];
  const cellules=new Uint8Array(24);
  for(let f=0;f<o.affectation.length;f++){
    if(!o.affectation[f])continue;
    const coords=[];
    for(let c=3*f;c<3*f+3;c++){
      const v=faces[c],[x,y,z]=pos.slice(3*v,3*v+3),i=Math.round((x+21)/7),j=Math.round((y+14)/7);
      assert(Math.abs(x-7*i+21)<1e-6&&Math.abs(y-7*j+14)<1e-6);
      assert(Math.abs(z+9+dx[i]+dy[j])<1e-6);
      assert(Math.abs(uv[2*c]-i/6)<1e-7&&Math.abs(uv[2*c+1]-(1-j/4))<1e-7);
      coords.push([i,j]);points.add(v);
      if(i===0||i===6||j===0||j===4)raccords.add(v);
    }
    const [[a,b],[c,d],[e,h]]=coords;
    assert.equal((c-a)*(h-b)-(d-b)*(e-a),-1);
    const x=Math.min(a,c,e),y=Math.min(b,d,h);
    assert.equal(o.affectation[f],1+(x+y)%2);
    cellules[6*y+x]++;
  }
  assert(cellules.every(n=>n===2));
  assert.equal(points.size,35);assert.equal(raccords.size,20);
  const flancs=new Set(faces.filter((_,c)=>!o.affectation[Math.floor(c/3)]));
  assert.deepEqual(new Set([...points].filter(v=>flancs.has(v))),raccords);
}
try{
  fs.writeFileSync(path.join(dir,'mesure.json'),JSON.stringify({action:'mesurer',temps:0}));
  const r=lancer('--requete',recette,'--sortie','Capot.galbescene');
  const g=r.etapes.find(e=>e.action==='remplirGrille');
  assert.deepEqual([g.colonnes,g.lignes,g.sommetsAjoutes,g.trianglesAjoutes,g.bordsAvant,g.bordsApres,g.ilotsAvant,g.ilotsApres],[6,4,15,48,20,0,2,3]);
  assert.deepEqual(g.ids,r.etapes.find(e=>e.action==='extruderBord').ids);
  verifier('Capot.galbescene');
  lancer('Capot.galbescene','--sortie','Capot.glb');
  lancer('Capot.glb','--sortie','Retour.galbescene');
  verifier('Retour.galbescene');
  console.log('Capot 6 × 4, vingt raccords, courbure, UV, matières et volume de 15 484 mm³ après retour GLB.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
