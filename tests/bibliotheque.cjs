// Une source révisée dans deux scènes animées, avec et sans réutilisation des maillages.
'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const binome=require('../examples/Binome.cjs');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-binome-'));
try{
  const racine=path.join(tmp,'essai'),rapports=binome(racine,96);
  const lire=(n,rep='revision')=>fs.readFileSync(path.join(racine,rep,n));
  for(const [j,{nom,actifs}] of rapports.entries()){
    const n=j+1,projet=nom+'.galbescene',s=JSON.parse(lire(projet)),initial=JSON.parse(lire(projet,'initial'));
    assert.equal(s.galbeScene,13);assert.equal(s.plateau.camera.nom,nom);
    assert.equal(s.objets.length,23*n);assert.equal(s.bases.length,23);assert.equal(s.textures.length,1);
    assert.equal(s.actifs.length,n);assert.equal(actifs.length,n);
    assert.deepEqual(lire(nom+'-retabli.galbescene'),lire(projet));
    assert.deepEqual(lire(nom+'-annule.galbescene'),lire(projet,'initial'));
    const glb=lire(nom+'.glb'),g=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)));
    assert.equal(g.animations[0].channels.length,4*n);
    assert.equal(g.meshes.length,n===1?23:30);
    assert.equal(lire(nom+'.png').readUInt32BE(16),96);
    for(let i=0;i<n;i++){
      const index=i*23,bras=s.objets[index],socle=s.objets[index+4],roue=s.objets[index+9];
      assert(!actifs[i].modifie);assert.equal(actifs[i].empreinte,s.actifs[i].empreinte);
      assert.notEqual(s.actifs[i].empreinte,initial.actifs[i].empreinte);
      assert.deepEqual(s.actifs[i].liens,initial.actifs[i].liens);
      assert.equal(bras.parent,socle.id);assert.equal(bras.cles.length,121);
      assert.deepEqual(bras.cles,initial.objets[index].cles);
      assert.deepEqual(socle.p,[n===1?0:i?60:-60,0,0]);assert.equal(socle.r[2],i?180:0);
      assert.deepEqual(roue.rgb,n===1?[231,64,74]:i?[247,119,38]:[22,191,173]);
      assert.equal(initial.bases[initial.objets[index+9].base].faces.length,4608);
      assert.equal(s.bases[roue.base].faces.length,6144);assert.equal(roue.base,s.objets[9].base);
      assert.equal(g.accessors[g.meshes[g.nodes[index+9].mesh].primitives[0].indices].count,6144);
      assert.equal(g.nodes[index+1].mesh,g.nodes[1].mesh);
      assert(g.nodes[index+4].children.includes(index));
    }
  }
  console.log('Binôme et Relais OK, pignons révisés, poses, variantes, partage, historique et GLB.');
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
