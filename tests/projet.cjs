// Vérifier le fichier fourni et le rejet des données mal formées avant remplacement du projet.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f));
const moteur=read('portable/moteur.js').toString().replace('/*WASM*/',read('dist/galbe.wasm').toString('base64'));
const lire=vm.runInNewContext([moteur,read('studio/rendu.js'),read('studio/projet.js'),'lireProjet'].join('\n'),
  {atob,TextEncoder,TextDecoder});
const texte=read('examples/Corolle.galbe3d').toString(), s=lire(texte);
assert.equal(s.keys.length,13);
assert.equal(s.mesh.faces.length/3,11320);
assert.deepEqual(s.mesh.faces,s.base.faces);
assert.notDeepEqual(s.mesh.pos,s.base.pos);
assert.throws(()=>lire('{'),/illisible/);
assert.throws(()=>lire(texte.replace('"zoom":0.82','"zoom":1e309')),/pose/);
for(const [modifier,erreur] of [
  [p=>p.galbe=42,/format/],
  [p=>p.source.t='#'+'é'.repeat(8192),/recette/],
  [p=>p.source.d=98,/recette/],
  [p=>p.material.rough=0,/matière/],
  [p=>p.animation.keys[1].t=0,/temps/],
  [p=>p.animation.keys[1].scale=-1,/pose/],
  [p=>p.sculpt.faces[0]=p.sculpt.pos.length/3,/triangles/],
  [p=>p.sculpt.faces[1]=p.sculpt.faces[0],/dégénéré/],
  [p=>p.output.width=1e6,/sortie/],
  [p=>p.external='essai.obj',/sommets/],
]){
  const p=JSON.parse(texte);modifier(p);
  assert.throws(()=>lire(JSON.stringify(p)),erreur);
}
const obj=JSON.parse(texte);
obj.external='objet.obj';obj.base=obj.sculpt;obj.sculpt=null;
const charge=lire(JSON.stringify(obj));
assert.equal(charge.mesh,charge.base);
assert.deepEqual(charge.mesh.pos,s.mesh.pos);
console.log('Projets Galbe OK');
