const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['rendu','animation','modificateurs','uv','texture','elements','attributs','propagation','operations','plateau','scene','separation'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});

const base={
  pos:Float64Array.of(0,0,0,-1,-1,0,1,-1,0,1,1,0,-1,1,0),
  faces:Uint32Array.of(0,1,2,0,2,3,0,3,4,0,4,1),
  uv:Float32Array.from({length:24},(_,i)=>i/32),
  coutures:Uint8Array.of(1,0,0,0,0,1,1,0,0,0,1,1),
  epingles:Uint8Array.of(0,1,0,1,0,0,0,0,0,1,0,0)
};
const a=base.attributs=creerAttributs(base,101);
const sourceAretes=topologieElements(base).aretes;
for(const [nom,mode,type] of [
  ['poids','sommets','nombre'],['plis','aretes','nombre'],['surface','faces','selection'],
  ['pigment','coins','vecteur'],['UV:seconde','coins','vecteur']
]){
  const n=a[mode].length,valeurs=type==='selection'?Uint8Array.from({length:n},(_,i)=>i%2):
    Float64Array.from({length:n*(type==='vecteur'?3:1)},(_,i)=>nom==='UV:seconde'&&i%3===2?0:(i+1)/64);
  a.champs.push({nom,mode,type,valeurs});
}
const palette=['Rouge','Bleu','Vert'].map((nom,i)=>({nom,rgb:[25,12,100*i],metal:0,rough:.4}));
const o={...objetScene(1,'Disque',base),couleurActive:'pigment',matieres:palette,
  affectation:Uint8Array.of(3,0,1,2),texture:{largeur:1,hauteur:1,pixels:Uint8Array.of(3,4,5)}};
o.p=[5,6,7];
const original=structuredClone(o),demande=Object.freeze([3,0]);
const {reste,extrait,rapport}=separerFaces(o,demande);
assert.deepEqual(rapport,{faces:2,restantes:2,sommetsPartages:3});

function valeursSources(tableau,indices,largeur){
  return indices.flatMap(i=>[...tableau.subarray(largeur*i,largeur*(i+1))]);
}

function verifier(objet,sommets,faces,matieres,affectation){
  const b=objet.base,coins=faces.flatMap(t=>[3*t,3*t+1,3*t+2]);
  assert.deepEqual([...b.pos],valeursSources(base.pos,sommets,3));
  assert.deepEqual([...b.faces],coins.map(i=>sommets.indexOf(base.faces[i])));
  assert.deepEqual([...b.uv],valeursSources(base.uv,coins,2));
  for(const cle of ['epingles','coutures'])assert.deepEqual([...b[cle]],coins.map(i=>base[cle][i]));
  const aretes=[],paires=topologieElements(b).aretes;
  for(let i=0;i<paires.length;i+=2){
    const j=sourceAretes.findIndex((v,k)=>k%2===0&&v===sommets[paires[i]]&&sourceAretes[k+1]===sommets[paires[i+1]]);
    assert(j>=0);
    aretes.push(j/2);
  }
  const sources={sommets,aretes,faces,coins};
  for(const [mode,indices] of Object.entries(sources))assert.deepEqual([...b.attributs[mode]],indices.map(i=>a[mode][i]));
  assert.equal(b.attributs.prochain,a.prochain);
  assert.equal(b.attributs.champs.length,a.champs.length);
  for(const [i,c] of b.attributs.champs.entries()){
    const {valeurs,...definition}=a.champs[i],{valeurs:sortie,...copie}=c;
    assert.deepEqual(copie,definition);
    assert.deepEqual([...sortie],valeursSources(valeurs,sources[c.mode],c.type==='vecteur'?3:1));
    assert.notEqual(sortie.buffer,valeurs.buffer);
  }
  assert.deepEqual(objet.matieres,matieres);
  assert.deepEqual([...objet.affectation],affectation);
  assert.equal(objet.couleurActive,'pigment');
  assert.equal(objet.texture,o.texture);
  assert.deepEqual([objet.id,objet.nom,objet.p],[o.id,o.nom,o.p]);
}
verifier(extrait,[0,1,2,4],[0,3],[palette[1],palette[2]],[2,1]);
verifier(reste,[0,2,3,4],[1,2],[palette[0]],[0,1]);
assert.notEqual(reste.base.pos.buffer,extrait.base.pos.buffer);
const objets=[reste,{...extrait,id:2,nom:'Partie'}],scene={galbeScene:versionScene(objets,3),prochainObjet:3,actif:2,objets};
assert.deepEqual(lireScene(ecrireScene(scene)),scene);

// Une base sans attributs peut porter des épingles, et la matière zéro est celle de l’objet.
const plan=objetScene(2,'Plan',epinglerUV(projeterUV(primitiveScene('plan'),'xy'),[4],true));
const simple=separerFaces({...plan,matieres:[palette[0]],affectation:Uint8Array.of(1,0)},[0]);
assert.deepEqual([...simple.reste.base.epingles],[0,1,0]);
assert(!('epingles' in simple.extrait.base));
assert(!('matieres' in simple.reste));
assert(!('affectation' in simple.reste));

const isoles=objetScene(3,'Triangles',{pos:Float64Array.of(0,0,0,1,0,0,1,1,0,2,0,0,3,0,0,3,1,0),
  faces:Uint32Array.of(3,4,5,0,1,2)});
assert.equal(separerFaces(isoles,[1]).rapport.sommetsPartages,0);
for(const choix of [[],[0,1,2,3],[0,0],[-1],[4],[.5],['0'],[NaN],new Uint32Array([0]),null])
  assert.throws(()=>separerFaces(o,choix));
assert.throws(()=>separerFaces({...o,base:{...base,pos:Float64Array.of(...base.pos,4,5,6)}},[0]),/sans face/);
assert.throws(()=>separerFaces({...o,affectation:Uint8Array.of(4,0,1,2)},[1]),/palette/);
assert.deepEqual(o,original);
console.log('Séparation vérifiée sur les deux objets, les quatre domaines, les UV, les matières et le cycle de scène.');
