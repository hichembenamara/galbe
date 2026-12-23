const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const contexte={TextDecoder};
for(const fichier of ['uv','glb','conteneur-glb','geometrie-glb'])
  vm.runInNewContext(fs.readFileSync(__dirname+'/../studio/'+fichier+'.js','utf8'),contexte);
const {exporterGLB,lireConteneurGLB,lireGeometrieGLB}=contexte;

// Un carré dont les UV divergent d'un côté, partagé en deux primitives de matériaux différents.
const carre={nom:'Carré',pos:Float64Array.of(0,0,0,1000,0,0,0,1000,0,1000,1000,0),
  faces:Uint32Array.of(0,1,2,1,3,2),uv:Float32Array.of(0,0,1,0,0,1, 1,0,.75,1,1,1),
  rgb:[128,26,255],rough:.4,metal:.7,matieres:[{nom:'Cuivre',rgb:[225,56,1],rough:.65,metal:.8}],affectation:Uint8Array.of(0,1)};
const octets=exporterGLB([carre]);
const lire=()=>lireConteneurGLB(octets);
const g=lireGeometrieGLB(lire(),0);
assert.deepEqual([...g.base.pos], [...carre.pos]);
assert.deepEqual([...g.base.faces], [...carre.faces]);
assert.deepEqual([...g.base.uv], [...carre.uv]);
assert.deepEqual([...g.base.coutures],[0,1,0,0,0,1]);
assert.deepEqual([...g.rgb],carre.rgb);
assert.equal(g.metal,carre.metal);assert.equal(g.rough,carre.rough);
assert.deepEqual(JSON.parse(JSON.stringify(g.matieres)),carre.matieres);
assert.deepEqual([...g.affectation],[0,1]);

// Une primitive sans indices ni matériau emploie les sommets dans l'ordre et le PBR glTF par défaut.
const simple=()=>{
  const points=Float32Array.of(0,.25,0,1,.25,0,0,.25,1);
  return {doc:{accessors:[{count:3,type:'VEC3',componentType:5126}],meshes:[{primitives:[{attributes:{POSITION:0}}]}]},acces:()=>points};
};
const defaut=lireGeometrieGLB(simple(),0);
assert.deepEqual([...defaut.base.pos],[0,0,250,1000,0,250,0,-1000,250]);
assert.deepEqual([...defaut.base.faces],[0,1,2]);
assert.deepEqual([...defaut.rgb],[255,255,255]);
assert.equal(defaut.rough,1);assert.equal(defaut.metal,1);
assert.deepEqual(Object.keys(defaut.base),['pos','faces']);

function rejeter(modifier,motif){
  const c=lire(),m=c.doc.meshes[0],p=m.primitives[0];
  modifier(c,m,p);
  assert.throws(()=>lireGeometrieGLB(c,0),motif);
}
rejeter((c,m,p)=>{p.mode=5},/TRIANGLES/);
rejeter((c,m,p)=>{p.targets=[]},/morph/);
rejeter((c,m,p)=>{p.attributes.JOINTS_0=0},/skin/);
rejeter((c,m,p)=>{p.attributes.COLOR_0=0},/COLOR_0/);
rejeter((c,m,p)=>{p.extensions={KHR_materials_variants:{}}},/extension/);
rejeter((c,m,p)=>{p.indices=-1},/accessor/);
rejeter((c,m,p)=>{c.acces(p.indices,'SCALAR',[5123])[0]=65535},/indice/);
rejeter((c,m,p)=>{c.acces(p.indices,'SCALAR',[5123])[0]=1},/dégénéré/);
rejeter((c,m,p)=>{c.acces(p.attributes.POSITION,'VEC3',[5126])[0]=Infinity},/position/);
rejeter((c,m,p)=>{c.acces(p.attributes.TEXCOORD_0,'VEC2',[5126])[0]=-1025},/UV/);
rejeter((c,m,p)=>{c.doc.accessors[p.attributes.NORMAL].count--},/incohérent/);
rejeter((c,m,p)=>{c.doc.materials[0].pbrMetallicRoughness.roughnessFactor=0},/rugosité/);
rejeter((c,m,p)=>{c.doc.materials[0].alphaMode='MASK'},/transparence/);
rejeter((c,m,p)=>{p.material=null},/matière/);
rejeter((c,m,p)=>{c.doc.materials[0].normalTexture={index:0}},/textures/);
rejeter((c,m,p)=>{c.doc.materials[1].normalTexture={index:0};c.cartes=()=>({})},/textures/);
rejeter((c,m,p)=>{delete p.attributes.TEXCOORD_0;c.doc.materials[0].normalTexture={index:0};c.cartes=()=>({})},/sans coordonnées UV/);
for(const [n,nf] of [[150001,3],[3,300003]]){
  const c=simple();
  c.acces=()=>assert.fail('Allocation avant le contrôle du cumul');
  c.doc.accessors[0].count=n;c.doc.accessors.push({count:nf});
  const p={attributes:{POSITION:0},indices:1};
  c.doc.meshes[0].primitives=[p,p];
  assert.throws(()=>lireGeometrieGLB(c,0),/limite/);
}
const fixtures={Orion:[23,4496],Helice:[4,1708],Optique:[24,18468]};
for(const [nom,[nombre,triangles]] of Object.entries(fixtures)){
  const c=lireConteneurGLB(fs.readFileSync(__dirname+'/../dist/'+nom+'.glb'));
  assert.equal(c.doc.meshes.length,nombre);
  let total=0,multiples=0,textures=0;
  for(let i=0;i<nombre;i++){
    const m=c.doc.meshes[i];
    let resultat;
    if(nom==='Orion'&&m.name==='Ouïe'){
      assert.throws(()=>lireGeometrieGLB(c,i),/textures/);
      const carte={largeur:1,hauteur:1,pixels:Uint8Array.of(127,127,255)};
      resultat=lireGeometrieGLB({...c,cartes:materiau=>{
        assert.equal(materiau,c.doc.materials[m.primitives[0].material]);
        assert.equal(materiau.normalTexture.index,0);
        return {carteNormale:carte};
      }},i);
      assert.equal(resultat.carteNormale,carte);
      assert.equal(resultat.base.uv.length,2*resultat.base.faces.length);
      textures++;
    }else resultat=lireGeometrieGLB(c,i);
    total+=resultat.base.faces.length/3;
    if(resultat.matieres){
      assert.equal(nom,'Optique');
      const premiere=c.doc.accessors[m.primitives[0].indices].count/3;
      assert(resultat.affectation.subarray(0,premiere).every(v=>v===0));
      assert(resultat.affectation.subarray(premiere).every(v=>v===1));
      assert.equal(resultat.matieres[0].nom,c.doc.materials[m.primitives[1].material].name);
      multiples++;
    }
  }
  assert.equal(total,triangles);assert.equal(multiples,nom==='Optique'?2:0);assert.equal(textures,nom==='Orion'?1:0);
}
console.log('Géométrie GLB : repère, indices, soudure, UV, PBR et budgets vérifiés. Orion 4 496, Hélice 1 708, Optique 18 468 triangles.');
