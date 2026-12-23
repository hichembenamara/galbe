const assert=require('node:assert/strict');
const vm=require('node:vm');
const code=require('node:fs').readFileSync(__dirname+'/../studio/sculpture.js','utf8');
const {sculpter,piquer}=vm.runInNewContext(code+'\n({sculpter,piquer})');
const dessus=(mesh,x,y)=>piquer(mesh,{origine:[x,y,10],direction:[0,0,-1]});

// Une bosse sur une grille permet d'exercer aussi le lissage et l'aplatissement.
const points=[], triangles=[];
for(let y=0;y<5;y++) for(let x=0;x<5;x++){
  points.push(x-2,y-2,x===2 && y===2 ? .4 : -0);
  const v=5*y+x;
  if(x<4 && y<4) triangles.push(v,v+1,v+6,v,v+6,v+5);
}
const mesh={pos:Float64Array.from(points),faces:Uint32Array.from(triangles),mid:[0,0,0]};
const impact=dessus(mesh,.65,.15), V=points.length/3, rayon=2.3;
const ouvert=new Uint8Array(V), ferme=new Uint8Array(V).fill(1);
const partiel=Float64Array.from({length:V},(_,i)=>[1,.25,0][i%3]);
const poidsInitiaux=partiel.slice();
for(const mode of ['relief','creux','pincer','lisser','aplatir','gonfler','pli']) for(const miroir of [false,true]){
  const touche=masque=>sculpter(mesh,impact,rayon,.15,mode,miroir,masque);
  const libre=touche(), filtre=touche(partiel);
  assert(libre && filtre,mode);
  assert.equal(touche(ferme),null);
  assert.deepEqual(touche(ouvert),libre);
  const actifs=new Set();
  for(let i=0;i<points.length;i++){
    const poids=partiel[Math.floor(i/3)], deplacement=libre[i]-points[i];
    if(deplacement!==0) actifs.add(poids);
    if(poids===1) assert(Object.is(filtre[i],points[i]),'coordonnée protégée identique');
    else assert(Math.abs(filtre[i]-(points[i]+(1-poids)*deplacement))<1e-14,mode);
  }
  assert.equal(actifs.size,3,mode);
}
assert.deepEqual(Array.from(mesh.pos),points);
assert.deepEqual(Array.from(mesh.faces),triangles);
assert.deepEqual(partiel,poidsInitiaux);

for(const masque of [null,Array(V).fill(0),new Float32Array(V),new Int8Array(V),new Uint8Array(V-1),
  new Uint8Array(V).fill(2),...[-.01,1.01,NaN,Infinity,-Infinity].map(x=>new Float64Array(V).fill(x))]){
  assert.throws(()=>sculpter(mesh,impact,rayon,1,'relief',false,masque),/masque invalide/i);
}

// Pincer le seul sommet mobile vers le triangle voisin retournerait le premier triangle.
// La distance à l'arête impose une touche adoucie, puis le refus de tout pas admissible.
for(const largeur of [.1,.01]){
  const bande={pos:Float64Array.of(0,0,0,largeur,-1,0,largeur,1,0,2,0,0),faces:Uint32Array.of(0,1,2,1,3,2)};
  const args=[bande,dessus(bande,1,0),10,1,'pincer',false];
  assert(sculpter(...args)[0]>largeur);
  const sortie=sculpter(...args,Uint8Array.of(0,1,1,1));
  if(largeur===.01) assert.equal(sortie,null);
  else {
    assert(sortie[0]>0 && sortie[0]<largeur);
    assert.deepEqual(Array.from(sortie.slice(3)),Array.from(bande.pos.slice(3)));
  }
}
console.log('Masques de sculpture OK (7 modes, miroir, protection partielle, refus de retournement).');
