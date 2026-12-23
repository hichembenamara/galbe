// Exécuter avec Node.js 22+ et le chemin du programme de référence.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {execFileSync} = require('node:child_process');
const vm = require('node:vm');

const read = file => readFileSync(join(__dirname, '..', file), 'utf8');
const wasm = readFileSync(join(__dirname, '../dist/galbe.wasm'));
assert.deepEqual(WebAssembly.Module.imports(new WebAssembly.Module(wasm)), []);
const source = read('portable/moteur.js').replace('/*WASM*/', wasm.toString('base64'));
assert(read('dist/galbe.html').includes(source));
const {fabriquer,transformerPoints,calculerSurface} = vm.runInNewContext(source + '\n({fabriquer,transformerPoints,calculerSurface})', {atob, TextEncoder, TextDecoder, Float64Array, Uint32Array});
const points=new Float64Array(4100*3).fill(1),poids=Float64Array.from({length:4100},(_,i)=>(i%3)/2);
const params=[[1,2,3],[2,3,4],[0,0,90],[5,-2,1]];
const resultat=transformerPoints(points,poids,...params);
assert(points.every(x=>x===1));
for(let i=0;i<poids.length;i++)for(let j=0;j<3;j++)
  assert(Math.abs(resultat[3*i+j]-(1+poids[i]*[8,-1,-5][j]))<1e-10);
poids[4099]=1.01;
assert.throws(()=>transformerPoints(points,poids,...params));
assert.equal(fabriquer.module.transformer_bloc(2049),0);
const valid = '+ sphere 0 0 0 10';
for (const [recipe, n] of [['',36],['- sphere 0 0 0 1',36],['+ sphere 0 0 0 NaN',36],
                           ['#'+'é'.repeat(8192),36],[valid,11],[valid,97],[valid,36.5]]) {
  assert.throws(() => fabriquer(recipe,n));
}
const first = fabriquer(valid, 12);
const snapshot = first.pos.slice();
for (const model of ['noeud','bride','orbite']) {
  const input = read('examples/'+model+'.galbe');
  for (const n of [36,44]) {
    const {pos,faces} = fabriquer(input,n);
    const obj = execFileSync(process.argv[2],['obj',String(n)],{input,encoding:'utf8',maxBuffer:32*1024*1024});
    let v=0, f=0;
    for (const line of obj.trimEnd().split('\n')) {
      if(line.startsWith('#')) continue;
      const [tag,...values]=line.split(' ');
      assert.equal(values.length,3);
      if(tag==='v') for(const x of values) assert.equal(pos[v++], Number(x));
      else {
        assert.equal(tag,'f');
        for(const x of values) assert.equal(faces[f++]+1, Number(x));
      }
    }
    assert.equal(v, pos.length);
    assert.equal(f, faces.length);
    assert(f>0 && v>0);
    console.log(model,n,'—',faces.length/3,'triangles, positions et indices identiques');
  }
}
assert.deepEqual(first.pos,snapshot);
for(const input of ['vase','conduit','etrier','rotule','turbine','ressort','coque'].map(n=>read('examples/'+n+'.galbe')).concat([
  '@ ajour 3 1 evenodd 3 4 0 0 20 0 20 20 0 20 4 5 5 15 5 15 15 5 15 4 8 8 12 8 12 12 8 12',
  '@ pignon 18 2 4 5 3','@ ico 7 3','@ grille 3 6 25 41','@ tube 1 8 1 0 0 1 0 8 6 0 8\n! deplacer 3 4 5\n! miroir x -5',
  '@ extrude 2 0 0 2 0 0 1\n! transformer 1 2 3 2 3 4 12 70 90 5 -2 1'
])){
  const {pos,faces}=fabriquer(input,36);
  const obj=execFileSync(process.argv[2],['obj','36'],{input,encoding:'utf8',maxBuffer:32*1024*1024});
  let v=0,f=0;
  for(const line of obj.trimEnd().split('\n')){
    if(line.startsWith('#'))continue;
    const [tag,...xyz]=line.split(' ');
    for(const x of xyz){
      if(tag==='v')assert(Math.abs(pos[v++]-Number(x))<1e-7,line);
      else assert.equal(faces[f++]+1,Number(x));
    }
  }
  assert.equal(v,pos.length);assert.equal(f,faces.length);
}
console.log('12 recettes avancées identiques à 1e-7 mm, indices exacts');
let triangles=0;
const pieces=JSON.parse(read('examples/Turbine.json')).etapes.filter(e=>e.action==='fabriquer');
assert.equal(pieces.length,9);
for(const {nom,recette} of pieces){
  const {pos,faces}=fabriquer(recette,36);
  const stats=JSON.parse(execFileSync(process.argv[2],['stats','36'],{input:recette,encoding:'utf8'}));
  assert.equal(pos.length,3*stats.sommets,nom);
  assert.equal(faces.length,3*stats.triangles,nom);
  assert.deepEqual([stats.bords,stats.conflits,stats.degeneres],[0,0,0],nom);
  assert(stats.volumeSigneMm3>0,nom);
  triangles+=stats.triangles;
}
assert.equal(triangles,3700);
console.log('Turbine, 9 objets fermés, 3 700 triangles, volumes signés positifs.');
assert.equal(fabriquer.module.build(16385,36),0);
assert.equal(fabriquer.module.build(0,256),0);

// Parité du calcul de surface portable avec la CLI native, sur des maillages rapides.
const objTexte = m => [...Array(m.pos.length/3)].map((_,i)=>`v ${m.pos[3*i]} ${m.pos[3*i+1]} ${m.pos[3*i+2]}`)
  .concat([...Array(m.faces.length/3)].map((_,i)=>`f ${m.faces[3*i]+1} ${m.faces[3*i+1]+1} ${m.faces[3*i+2]+1}`)).join('\n')+'\n';
const lireObj = texte => {
  const pos=[],faces=[];
  for(const line of texte.trimEnd().split('\n')){
    if(line.startsWith('v '))pos.push(...line.slice(2).split(/\s+/).map(Number));
    else if(line.startsWith('f '))faces.push(...line.slice(2).split(/\s+/).map(x=>Number(x.split('/')[0])-1));
  }
  return {pos:Float64Array.from(pos),faces:Uint32Array.from(faces)};
};
const surfaceCases = [
  ['union',fabriquer('@ ico 1 1',36),fabriquer('@ ico 1 1\n! deplacer 0.6 0 0',36),[36]],
  ['intersection',fabriquer('@ ico 1 1',36),fabriquer('@ ico 1 1\n! deplacer 0.6 0 0',36),[36]],
  ['difference',fabriquer('@ ico 2 1',36),fabriquer('@ ico 1 1',36),[36]],
  ['remailler',fabriquer('@ ico 2 1',36),null,[36]],
  ['solidifier',fabriquer('@ grille 2 4 8 8',36),null,[2,-1]],
  ['reduire',fabriquer('@ ico 2 3',36),null,[200,65]],
  ['projeter',fabriquer('@ ico 2 1',36),fabriquer('@ ico 1 2',36),[1,0,1]],
];
for(const [mode,a,b,args] of surfaceCases){
  const aBefore={pos:a.pos.slice(),faces:a.faces.slice()}, bBefore=b&&{pos:b.pos.slice(),faces:b.faces.slice()};
  const portable=calculerSurface(a,b,mode,...args);
  assert(portable && portable.pos instanceof Float64Array && portable.faces instanceof Uint32Array,mode);
  assert(portable.bilan instanceof Float64Array && portable.bilan.length===5,mode);
  assert(a.pos.every((x,i)=>x===aBefore.pos[i])&&a.faces.every((x,i)=>x===aBefore.faces[i]),`${mode}: mutation de a`);
  if(b)assert(b.pos.every((x,i)=>x===bBefore.pos[i])&&b.faces.every((x,i)=>x===bBefore.faces[i]),`${mode}: mutation de b`);
  const entree=b?objTexte(a)+'---\n'+objTexte(b):objTexte(a);
  const natif=lireObj(execFileSync(process.argv[2],['obj',mode,...args.map(String)],{input:entree,encoding:'utf8',maxBuffer:32*1024*1024}));
  assert.deepEqual(portable.faces,natif.faces,`${mode}: indices natifs`);
  assert.equal(portable.pos.length,natif.pos.length,`${mode}: taille des positions`);
  for(let i=0;i<portable.pos.length;i++)assert(Math.abs(portable.pos[i]-natif.pos[i])<1e-7,`${mode}: position ${i}`);
  const ecart=calculerSurface(a,portable,'ecart');
  const stats=JSON.parse(execFileSync(process.argv[2],['stats','ecart'],{input:objTexte(a)+'---\n'+objTexte(natif),encoding:'utf8'}));
  for(const [key,index] of [['allerMm',1],['retourMm',2],['rmsMm',3],['echantillons',4]])
    assert(Math.abs(stats[key]-ecart.bilan[index])<1e-7,`${mode}: bilan ${key}`);
}
assert.throws(()=>calculerSurface(surfaceCases[0][1],surfaceCases[0][2],'inconnu'));
assert.throws(()=>calculerSurface(surfaceCases[0][1],null,'union'));
assert.throws(()=>calculerSurface(surfaceCases[3][1],surfaceCases[0][2],'remailler'));
assert.throws(()=>execFileSync(process.argv[2],['obj','solidifier'],{input:'',encoding:'utf8',stdio:'pipe'}));
console.log('Calculs de surface portables identiques à la CLI native, bilan et non-mutation vérifiés.');
