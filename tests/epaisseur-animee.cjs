const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['rendu','animation','modificateurs','operations','uv','scene','elements','boucles','catmull','attributs-pile','mouvement','formes','epaisseur'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});
const wasm=fs.readFileSync(process.env.GALBE_WASM||__dirname+'/../dist/galbe.wasm');
vm.runInThisContext(fs.readFileSync(__dirname+'/../portable/moteur.js','utf8').replace('/*WASM*/',wasm.toString('base64')));


const base=projeterUV({pos:Float64Array.of(-20,0,0,0,0,10,20,0,0,-20,20,0,0,20,10,20,20,0),
  faces:Uint32Array.of(0,1,4,0,4,3,1,2,5,1,5,4)},'xy');
const o=objetScene(1,'Tôle',base);
const cintrer={type:'courber',actif:true,axe:'x',valeur:24};
const cles=[{t:.5,valeur:1},{t:1.75,valeur:6},{t:2,valeur:3}];
const coque={type:'solidifier',actif:true,axe:'z',decalage:-1,valeur:4};
o.pile=[cintrer,{...coque,cles},{...cintrer,actif:false}];
o.affectation=Uint8Array.of(0,0,1,1);
const squelette={os:[{cles:[]}],indices:new Uint8Array(24),poids:Float32Array.from({length:24},(_,i)=>+(i%4===0))};
o.cles=[{t:0,p:[0,0,0],r:[0,0,0],s:[1,1,1]},{t:4,p:[4,0,0],r:[0,0,0],s:[1,1,1]}];
o.mouvement={actions:[{nom:'Épaisseur',duree:4,pistes:[{canal:'p.y',cles:[{t:0,v:1},{t:4,v:3}]}]}],
  bandes:[{action:'Épaisseur',debut:0,duree:4}],pilotes:[]};
const initial=structuredClone(o),r=cuireEpaisseur(o);
assert.deepEqual(r,cuireEpaisseur(o));assert.deepEqual(o,initial);
assert.deepEqual(r.pile,[]);assert.deepEqual(r.cles,o.cles);
assert.equal(r.mouvement.actions.length,2);
assert.equal(r.formes[0].indices.length,base.pos.length/3);

for(const [t,valeur] of [[0,4],[.25,2.5],[.5,1],[1.125,3.5],[1.75,6],[1.875,4.5],[2,3],[4,3]]){
  const direct=appliquerPile(base,[cintrer,{...coque,valeur}],false,o.squelette,o.affectation);
  const pose=evaluerCanaux(r,t),f=r.formes[0],positions=r.base.pos.slice();
  assert.deepEqual(pose.p,evaluerCanaux(o,t).p);
  f.indices.forEach((v,i)=>{for(let k=0;k<3;k++)positions[3*v+k]+=pose.formes[0]*f.delta[3*i+k]});
  assert.ok(positions.every((v,i)=>Math.abs(v-direct.pos[i])<1e-10));
  for(const k of ['faces','uv','coutures'])assert.deepEqual(r.base[k],direct[k]);
  assert.deepEqual(r.affectation,direct.affectation);
}
const rig=cuireEpaisseur({...o,squelette,pile:[{...coque,cles}]});
assert.deepEqual(rig.squelette.os,squelette.os);
assert.deepEqual([...rig.squelette.poids],[...squelette.poids,...squelette.poids]);
const fixe=cuireEpaisseur({...o,pile:[{...coque,cles:[{t:2,valeur:4}]}]});
assert.equal(fixe.formes,undefined);assert.deepEqual(fixe.mouvement,o.mouvement);
assert.deepEqual(fixe.base.pos,appliquerPile(base,[coque]).pos);
assert.deepEqual(o,initial);
console.log('Épaisseur animée : cuisson cintrée, interpolation, maintien final et conservation des animations OK.');
