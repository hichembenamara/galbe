const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const lire=nom=>fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8');
const globaux={};
vm.runInNewContext(lire('propagation'),globaux);
assert.deepEqual(Object.keys(globaux),['propagerAttributs']);
const {editerFaces,primitiveScene,topologieElements,propagerAttributs}=vm.runInNewContext(
  ['operations','scene','elements','uv','attributs','propagation'].map(lire).join('\n')+'\n({editerFaces,primitiveScene,topologieElements,propagerAttributs})');
const suite=n=>Array.from({length:n},(_,i)=>i);
const modes=['sommets','aretes','faces','coins'];
const cube=primitiveScene('cube');
cube.attributs={prochain:37,champs:[]};
for(const [j,mode] of modes.entries()){
  const n=[8,18,12,36][j];
  cube.attributs[mode]=Uint32Array.from(suite(n),i=>i+1);
  for(const type of ['selection','nombre','vecteur']){
    const valeurs=type==='selection'?new Uint8Array(n).fill(1):
      Float64Array.from(suite((type==='vecteur'?3:1)*n),i=>-(i+.5));
    cube.attributs.champs.push({nom:mode+'_'+type,mode,type,valeurs});
  }
}
const avant=JSON.stringify(cube);

function verifier(base,modifie,sommets,coins){
  const a=base.attributs,cartes=JSON.stringify(modifie.correspondance);
  const b=propagerAttributs(base,modifie,modifie.correspondance);
  const originaux=sommets.map((s,i)=>i>=a.sommets.length?-1:s);
  const paires=(mesh,ids)=>{
    const {aretes}=topologieElements(mesh);
    return suite(aretes.length/2).map(i=>[ids[aretes[2*i]],ids[aretes[2*i+1]]].sort((a,b)=>a-b).join(','));
  };
  const anciennes=paires(base,suite(a.sommets.length));
  const sources={sommets:originaux,aretes:paires(modifie,originaux).map(p=>anciennes.indexOf(p)),
    faces:coins.filter((_,i)=>i%3===0).map(i=>Math.floor(i/3)),coins};
  const neufs=[];
  for(const mode of modes){
    assert.equal(b[mode].length,sources[mode].length);
    assert.equal(new Set(b[mode]).size,b[mode].length);
    assert.notEqual(b[mode].buffer,a[mode].buffer);
    for(const [i,s] of sources[mode].entries()){
      if(s>=0)assert.equal(b[mode][i],a[mode][s]);
      else neufs.push(b[mode][i]);
    }
  }
  assert.deepEqual(neufs.sort((a,b)=>a-b),suite(neufs.length).map(i=>i+a.prochain));
  assert.equal(b.prochain,a.prochain+neufs.length);
  assert.equal(b.champs.length,a.champs.length);
  for(const [j,{nom,mode,type,valeurs}] of b.champs.entries()){
    const c=a.champs[j],largeur=type==='vecteur'?3:1;
    assert.deepEqual([nom,mode,type],[c.nom,c.mode,c.type]);
    assert.equal(Object.prototype.toString.call(valeurs),Object.prototype.toString.call(c.valeurs));
    assert.notEqual(valeurs.buffer,c.valeurs.buffer);
    const origines=mode==='sommets'&&type!=='selection'?sommets:sources[mode];
    assert.deepEqual([...valeurs],origines.flatMap(s=>s<0?Array(largeur).fill(0):[...c.valeurs.slice(s*largeur,(s+1)*largeur)]));
  }
  assert.equal(JSON.stringify(modifie.correspondance),cartes);
  return b;
}

const extrusion=editerFaces(cube,[2,3],'extruder',2);
const extrudes=verifier(cube,extrusion,[...suite(8),4,5,6,7],[...suite(36),...Array(24).fill(-1)]);
assert.equal(extrudes.prochain,37+49);
const dessus=[2,3],autres=suite(12).filter(t=>!dessus.includes(t));
verifier(cube,editerFaces(cube,autres,'supprimer'),[4,5,6,7],suite(6).map(i=>i+6));
// Les identifiants créés à la première extrusion survivent à la compaction suivante.
const eleve={...extrusion,attributs:extrudes};
verifier(eleve,editerFaces(eleve,suite(20).filter(t=>!dessus.includes(t)),'supprimer'),[8,9,10,11],suite(6).map(i=>i+6));
const inversion=editerFaces(cube,[0],'inverser'),permutes=[0,2,1,...suite(36).slice(3)];
verifier(cube,inversion,suite(8),permutes);
const renumerotes=suite(8).reverse();
const permute={pos:Float64Array.from(renumerotes.flatMap(s=>[...cube.pos.slice(3*s,3*s+3)])),faces:cube.faces.map(s=>7-s),
  correspondance:{sommets:Int32Array.from(renumerotes),coins:Int32Array.from(suite(36))}};
verifier(cube,permute,renumerotes,suite(36));

const carte=inversion.correspondance;
function refus(c){assert.throws(()=>propagerAttributs(cube,inversion,c),/Correspondance/);}
refus(null);
refus({...carte,sommets:[...carte.sommets]});
refus({...carte,sommets:carte.sommets.slice(1)});
refus({...carte,coins:carte.coins.slice(1)});
for(const [domaine,i,x] of [['sommets',0,8],['sommets',0,-1],['sommets',2,1],
  ['coins',1,-2],['coins',1,36],['coins',1,0],['coins',1,-1],['coins',1,4],['coins',1,1]]){
  const mal={...carte,[domaine]:carte[domaine].slice()};mal[domaine][i]=x;refus(mal);
}
const limite={...cube,attributs:{...cube.attributs,prochain:1e9-48}};
assert.throws(()=>propagerAttributs(limite,extrusion,extrusion.correspondance),/Limite d’identifiants/);
limite.attributs.prochain--;
assert.equal(propagerAttributs(limite,extrusion,extrusion.correspondance).prochain,1e9);
assert.equal(JSON.stringify(cube),avant);
console.log('Propagation vérifiée sur les quatre domaines du cube.');
