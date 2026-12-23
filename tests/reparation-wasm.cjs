const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const binaire=process.argv[2]||__dirname+'/../dist/galbe';
const wasm=fs.readFileSync(process.env.GALBE_WASM||__dirname+'/../dist/galbe.wasm');
const js=fs.readFileSync(__dirname+'/../portable/moteur.js','utf8').replace('/*WASM*/',wasm.toString('base64'));
const {calculerSurface}=vm.runInThisContext('(()=>{'+js+'\nreturn {calculerSurface}})()');
const options=[16,100,0.0001];
const cubeFaces=[[0,2,3],[0,3,1],[4,5,7],[4,7,6],[0,1,5],[0,5,4],
  [2,6,7],[2,7,3],[0,4,6],[0,6,2],[1,3,7],[1,7,5]];
function cube(lo=[0,0,0],size=2,faces=cubeFaces){
  const pos=Array.from({length:8},(_,i)=>[0,1,2].map(k=>lo[k]+size*((i>>k)&1)));
  return {pos:new Float64Array(pos.flat()),faces:new Uint32Array(faces.flat())};
}
function inverse(mesh){
  const faces=mesh.faces.slice();
  for(let i=0;i<faces.length;i+=3)[faces[i+1],faces[i+2]]=[faces[i+2],faces[i+1]];
  return {pos:mesh.pos.slice(),faces};
}
function joindre(a,b){
  const offset=a.pos.length/3;
  return {pos:new Float64Array([...a.pos,...b.pos]),faces:new Uint32Array([...a.faces,...Array.from(b.faces,i=>i+offset)])};
}
function obj(mesh){
  let out='';
  for(let i=0;i<mesh.pos.length;i+=3)out+=`v ${mesh.pos[i]} ${mesh.pos[i+1]} ${mesh.pos[i+2]}\n`;
  for(let i=0;i<mesh.faces.length;i+=3)out+=`f ${mesh.faces[i]+1} ${mesh.faces[i+1]+1} ${mesh.faces[i+2]+1}\n`;
  return out;
}
function lireObj(texte){
  const pos=[],faces=[];
  for(const line of texte.trimEnd().split('\n')){
    if(line.startsWith('v '))pos.push(...line.slice(2).trim().split(/\s+/).map(Number));
    else if(line.startsWith('f '))faces.push(...line.slice(2).trim().split(/\s+/).map(x=>Number(x.split('/')[0])-1));
  }
  return {pos:Float64Array.from(pos),faces:Uint32Array.from(faces)};
}
function cli(fmt,mesh,args=options){
  return execFileSync(binaire,[fmt,'reparer',...args.map(String)],{input:obj(mesh),encoding:'utf8',stdio:'pipe',maxBuffer:32*1024*1024});
}
function comparer(nom,mesh,args=options,attendu={}){
  const natif=JSON.parse(cli('stats',mesh,args));
  assert(natif.reparation,`${nom}: champ reparation absent`);
  const portable=calculerSurface(mesh,null,'reparer',...args);
  assert(portable.pos instanceof Float64Array&&portable.faces instanceof Uint32Array,`${nom}: types de sortie`);
  assert(portable.bilan instanceof Float64Array&&portable.bilan.length===5,`${nom}: bilan WASM`);
  const bilan=[natif.reparation.trous,natif.reparation.trianglesAjoutes,
    natif.reparation.trianglesRetournes,natif.reparation.coquesRetournees,natif.reparation.cavites];
  assert.deepEqual(Array.from(portable.bilan),bilan,`${nom}: ordre du bilan`);
  for(const [cle,valeur] of Object.entries(attendu))assert.equal(natif.reparation[cle],valeur,`${nom}: ${cle}`);
  const reparé=lireObj(cli('obj',mesh,args));
  assert.deepEqual(portable.faces,reparé.faces,`${nom}: indices OBJ`);
  assert.equal(portable.pos.length,reparé.pos.length,`${nom}: nombre de coordonnées`);
  for(let i=0;i<portable.pos.length;i++)assert(Math.abs(portable.pos[i]-reparé.pos[i])<1e-7,`${nom}: coordonnée ${i}`);
  return {portable,natif};
}
const cubeOuvert=cube([0,0,0],2,cubeFaces.slice(0,10));
const faceInverse=cube([0,0,0],2,cubeFaces.map((f,i)=>i===0?[f[0],f[2],f[1]]:f));
const cubeInverse=inverse(cube());
const coquesImbriquees=joindre(cube([0,0,0],4),inverse(cube([1,1,1],2)));
comparer('cube ouvert',cubeOuvert,options,{trous:1,trianglesAjoutes:2});
comparer('face inversée',faceInverse,options,{trianglesRetournes:1});
comparer('cube fermé inversé',cubeInverse,options,{trianglesRetournes:12,coquesRetournees:1});
comparer('coques imbriquées',coquesImbriquees,options,{coquesRetournees:0,cavites:1,trianglesRetournes:0});
comparer('cavité inversée',joindre(cube([0,0,0],4),cube([1,1,1],2)),options,
  {coquesRetournees:1,cavites:1,trianglesRetournes:12});
for(const args of [[3,100,0],[256,4e6,1]])comparer('limite acceptée',cube(),args);
for(const args of [[2,100,0.0001],[3.5,100,0.0001],[257,100,0.0001],[16,0,0.0001],[16,-1,0.0001],
                   [16,4000000.1,0.0001],[16,100,-0.0001],[16,100,1.0001]]){
  assert.throws(()=>calculerSurface(cube(),null,'reparer',...args),`WASM accepte ${args}`);
  assert.throws(()=>cli('stats',cube(),args),`CLI accepte ${args}`);
}
console.log('Réparation OBJ/CLI/WASM, bilans, cas topologiques et limites vérifiés.');
