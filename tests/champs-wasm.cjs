// Relire les poids et la géométrie par deux ponts indépendants du même noyau.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const chemin=process.argv[2]||__dirname+'/../dist/galbe';
const wasm=fs.readFileSync(process.env.GALBE_WASM||__dirname+'/../dist/galbe.wasm');
const js=fs.readFileSync(__dirname+'/../portable/moteur.js','utf8').replace('/*WASM*/',wasm.toString('base64'));
const {champRattle,fabriquer}=vm.runInThisContext('(()=>{'+js+'\nreturn {champRattle,fabriquer}})()');
const a=fabriquer('@ grille 19 17 42 39',24),b=fabriquer('@ tour 24 0 -3 8 -3 8 3 0 3',24);
const n=a.pos.length/3,masque=Float64Array.from({length:n},(_,i)=>(i%7)/6);
function obj(m){
  let s='';
  for(let i=0;i<m.pos.length;i+=3)s+='v '+m.pos.subarray(i,i+3).join(' ')+'\n';
  for(let i=0;i<m.faces.length;i+=3)s+='f '+m.faces.subarray(i,i+3).map(v=>v+1).join(' ')+'\n';
  return s;
}
let ecart=0;
function comparer(v,u){
  assert.equal(v.length,u.length);
  v.forEach((x,i)=>{ecart=Math.max(ecart,Math.abs(x-u[i]))});
  assert(ecart<1e-10,'Écart champ '+ecart);
}
const p=[0,1,2,-1,.3,0,2,0,30,0,1,1.25];
for(const mode of [0,1,2,3,4,5,6]){
  const source=mode===4?Float64Array.from(masque,x=>x*20):mode===6?Float64Array.from(masque,x=>1-x):null;
  const ref=mode===3||mode===5?b:null;
  const param=[...p];param[0]=mode;param[7]=mode===5?-4:0;param[9]=mode%3;
  if(mode===6){param[1]=.5;param[8]=1}
  if(param[9]===2)param[10]=6;
  const r=champRattle(a,ref,param,source,masque);
  const input=obj(a)+(source?'#champ '+source.join(' ')+'\n':'')+'#masque '+masque.join(' ')+'\n'+(ref?'---\n'+obj(ref):'');
  const cli=fmt=>execFileSync(chemin,[fmt,'champ',...param.map(String)],{input,encoding:'utf8',timeout:60000});
  comparer(r.valeurs,JSON.parse(cli('stats')).valeurs);
  const lignes=cli('obj').trim().split(/\r?\n/);
  comparer(r.pos,lignes.filter(l=>l.startsWith('v ')).flatMap(l=>l.split(' ').slice(1).map(Number)));
  assert.deepEqual([...a.faces],lignes.filter(l=>l.startsWith('f ')).flatMap(l=>l.split(' ').slice(1).map(v=>Number(v)-1)));
}
const rejeter=(base,param,m)=>assert.throws(()=>champRattle(base,null,param,null,m));
rejeter(a,p.with(7,NaN),null);rejeter(a,p.with(8,0),null);
rejeter(a,p,masque.slice(1));rejeter(a,p,masque.with(0,2));
rejeter({...a,faces:a.faces.with(0,a.faces[1])},p,null);
assert.equal(champRattle(a,null,p,null,null).valeurs.length,n);
console.log('Champs CLI et WASM, sept modes, topologie, masques et reprise OK. Écart maximal',ecart);
