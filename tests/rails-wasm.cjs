// Confronter les sorties binaires du moteur portable aux coordonnées et aux indices de l’OBJ natif.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const binaire=process.argv[2]||__dirname+'/../dist/galbe';
const wasm=fs.readFileSync(process.env.GALBE_WASM||__dirname+'/../dist/galbe.wasm');
const js=fs.readFileSync(__dirname+'/../portable/moteur.js','utf8').replace('/*WASM*/',wasm.toString('base64'));
const {railRattle,moteurGalbe}=vm.runInThisContext('(()=>{'+js+'\nreturn {railRattle,moteurGalbe}})()');
const points=[[-65,10,5],[-40,10,5],[-20,20,20],[0,0,20],[20,-20,20],[40,-10,5],[65,-10,5]];
const profil=[[-3,-1],[2,-1],[2,1],[0,0],[-3,1]],axe=[0,1,0],echelles=[1.2,.7];
const texte=l=>l.map(p=>p.join(' ')+'\n').join('');
let ecart=0;
function comparer(v,u){
  assert.equal(v.length,u.length);
  v.forEach((x,i)=>{ecart=Math.max(ecart,Math.abs(x-u[i]))});
  assert(ecart<1e-7,'Écart rail '+ecart);
}
for(const [n,torsion,debut,fin] of [[81,230,0,1],[41,-90,.25,.75]]){
  const r=railRattle(points,n,axe,torsion,debut,fin,profil,echelles);
  const cli=(fmt,input)=>execFileSync(binaire,[fmt,'rail',...[n,...axe,torsion,debut,fin,...echelles].map(String)],
    {input,encoding:'utf8',timeout:60000});
  const native=JSON.parse(cli('stats',texte(points)));
  comparer([r.longueurMm],[native.longueurMm]);
  comparer(r.reperes,native.reperes.flat());
  const obj=cli('obj',texte(points)+'---\n'+texte(profil)).trim().split(/\r?\n/);
  const valeurs=tag=>obj.filter(l=>l.startsWith(tag+' ')).flatMap(l=>l.split(' ').slice(1));
  comparer(r.base.pos,valeurs('v').map(Number));
  assert.deepEqual(r.base.uv,Float32Array.from(valeurs('vt'),Number));
  assert.deepEqual([...r.base.faces],valeurs('f').map((x,i)=>{
    const [v,t]=x.split('/').map(Number);assert.equal(t,i+1);return v-1;
  }));
  assert.equal(r.base.coutures.reduce((s,x)=>s+x,0),2*(n-1+2*profil.length));
  assert.throws(()=>railRattle(points,n,axe,0,0,1,profil,[1,0]));
  assert.deepEqual(railRattle(points,n,axe,torsion,debut,fin,profil,echelles),r);
}
const m=moteurGalbe();
for(const [a,n,b] of [[194,12,4],[4,2,257],[4,-1,0],[4,1<<30,0]]){
  assert.equal(m.rail_calculer(a,n,b),0);
  assert(m.err_len()>0);assert.equal(m.pos_len(),0);assert.equal(m.idx_len(),0);
}
for(const args of [[Array(4),4],[points,2**32+2],[points,2,axe,0,0,1,[]],[points,5,[1,0,0]],[points,6,axe,0,.2,.1]])
  assert.throws(()=>railRattle(...args));
assert.equal(railRattle(points,2).reperes.length,24);
console.log('Repères, balayage, indices, UV et refus CLI / WASM OK. Écart max.',ecart);
