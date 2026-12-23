'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=['rendu','camera','animation','modificateurs','uv','texture','scene','elements','commande','construction']
  .map(n=>fs.readFileSync(__dirname+'/../studio/'+n+'.js','utf8')).join('\n');
const {primitiveScene,objetScene,appliquerTexture,ecrireScene,lireScene,construireScene,historiqueScene,commandeMaillage}=
  vm.runInThisContext('(()=>{'+source+
    '\nreturn {primitiveScene,objetScene,appliquerTexture,ecrireScene,lireScene,construireScene,historiqueScene,commandeMaillage}})()');
const image={largeur:1,hauteur:1,pixels:Uint8Array.of(42,128,255)};
const a=appliquerTexture(objetScene(7,'Roue',primitiveScene('cube')),image),b={...a,id:9,parent:7};
const lien=(origine,objet,propres=[])=>({origine,objet,propres});
const actif={id:7,source:'Roue-1.galbescene',version:12,empreinte:'de'.repeat(32),etat:'07'.repeat(32),
  liens:[lien(1,7,['nom','rgb']),lien(2,9)]};
const scene={galbeScene:13,actif:9,prochainObjet:10,objets:[a,b],actifs:[actif]};
const relire=s=>lireScene(ecrireScene(s));
const construire=(s,...etapes)=>construireScene(s,{action:'construire',etapes}).scene;
const json=ecrireScene(scene),s=lireScene(json);
assert.deepEqual(s.actifs,scene.actifs);
assert.equal(s.objets[0].base,s.objets[1].base);
assert.equal(s.objets[0].texture,s.objets[1].texture);
assert.deepEqual(s.objets[0].texture,image);
assert.equal(ecrireScene(s),json);
const h=historiqueScene(s);
const nouveau=construire(s,{action:'regler',objet:7,nom:'Roue bis'},{action:'dupliquer',objet:9});
assert.equal(nouveau.galbeScene,13);
assert.equal(nouveau.objets[2].id,10);
h.changer(nouveau);h.annuler();assert.equal(h.scene,s);
h.retablir();assert.deepEqual(relire(h.scene).actifs,s.actifs);
assert.throws(()=>construire(nouveau,{action:'supprimer',objet:9}),/objet lié/);
assert.equal(construire(nouveau,{action:'supprimer',objet:10}).objets.length,2);
const retire=commandeMaillage(s,{action:'texturer',objet:7,source:null}).scene;
assert.deepEqual(relire(retire).actifs,s.actifs);
const deplace=commandeMaillage(s,{action:'deplacer',objet:7,mode:'sommets',indices:[0],delta:[1,0,0]}).scene;
assert.deepEqual(relire(deplace).actifs,s.actifs);
assert.equal(s.objets[0].nom,'Roue');
assert.equal(ecrireScene(s),json);

const autre={...actif,id:9,source:'Roue.GLB',version:0,liens:[lien(1,9)]};
const deux={...scene,actifs:[{...actif,liens:[lien(1,7)]},autre]};
assert.deepEqual(relire(deux).actifs,deux.actifs);
const invalide=f=>{
  const doc=JSON.parse(json);f(doc,doc.actifs[0],doc.actifs[0].liens[0]);assert.throws(()=>lireScene(JSON.stringify(doc)));
};
for(const f of [
  d=>delete d.actifs,d=>d.galbeScene=12,d=>d.actifs={},d=>d.actifs=null,d=>d.actifs=[],d=>d.actifs.push(d.actifs[0]),
  (d,a)=>a.id=9,(d,a)=>a.empreinte='AA'.repeat(32),(d,a)=>a.etat='f'.repeat(63),
  (d,a)=>delete a.etat,(d,a)=>a.champ=0,(d,a)=>a.liens=[],
  (d,a)=>a.liens[1].origine=1,(d,a)=>a.liens[1].objet=7,(d,a)=>a.liens[1].objet=8,
  (d,a,l)=>l.champ=1,(d,a,l)=>delete l.propres,(d,a,l)=>l.origine=1e9+1,
  (d,a,l)=>l.propres=['nom','nom'],(d,a,l)=>l.propres=['base'],(d,a,l)=>l.propres='nom',
  (d,a)=>a.version=0,(d,a)=>a.version=13,(d,a)=>a.source='Roue.glb',
  ...['../a.glb','a b.galbescene','CON.galbescene','LPT1.GLB','a.obj','a.glb\n','a'.repeat(101)+'.glb']
    .map(n=>(d,a)=>{a.source=n;a.version=0})
])invalide(f);
for(const [version,objet] of [[4,a],[8,b],[12,{...b,opacite:.5}]]){
  const legacy={galbeScene:version,actif:7,objets:[{...objet,id:7,parent:0}]};
  if(version>=8)legacy.prochainObjet=8;
  assert.equal(relire(legacy).galbeScene,version);
  assert.throws(()=>relire({...legacy,actifs:[]}),/actifs/);
}
// À 1 024 octets du plafond, la base partagée tient seule, le manifeste fait retirer la plus vieille scène.
const tailles=[...Array(5).fill([2048,2048]),[1365,1024]];
const historiques=[historiqueScene(),historiqueScene()];
for(const [largeur,hauteur] of tailles){
  const texture={largeur,hauteur,pixels:new Uint8Array(largeur*hauteur*3)};
  const objets=scene.objets.map(o=>({...o,texture}));
  historiques[0].changer({galbeScene:8,actif:7,prochainObjet:10,objets});
  historiques[1].changer({...scene,objets});
}
const comptes=historiques.map(h=>{
  let n=0;while(h.peutAnnuler){h.annuler();n++}
  return n;
});
assert.deepEqual(comptes,[6,4]);
console.log('Scène V13 : manifeste, textures partagées, éditions, historique et refus vérifiés.');
