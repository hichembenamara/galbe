const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['mouvement','scene','pilotes','pistes-pilotes']){
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});
}
const objet=id=>({id,p:[0,0,0],r:[0,0,0],s:[1,1,1],cles:[]});
function mixer(o,debut,duree,cles,options={}){
  o.mouvement={actions:[{nom:'anim',duree:1,pistes:[{canal:'p.x',cles}]}],
    bandes:[{action:'anim',debut,duree,...options}],pilotes:[]};
}
function echantillon({temps,poses},t,k,j){
  let g=0,d=temps.length;
  while(d-g>1){const m=(g+d)>>1;if(temps[m]<=t)g=m;else d=m}
  if(d===temps.length)return poses[g][k][j];
  const u=(t-temps[g])/(temps[d]-temps[g]);
  return poses[g][k][j]*(1-u)+poses[d][k][j]*u;
}
const voisin=(t,delta)=>{const a=Float32Array.of(t);new Uint32Array(a.buffer)[0]+=delta;return a[0]};
const a=objet(1),b=objet(2),c=objet(3),long=objet(4);
const pilote=(source,entree,canal,params)=>({source,entree,canal,...params});
mixer(a,.1,.4,[{t:0,v:0,mode:'bezier',sortie:68},{t:1,v:0,entree:-68}],{repetitions:2});
mixer(b,.03,.73,[{t:0,v:7,mode:'constant'},{t:.87,v:13}]);
b.pilotes=[pilote(1,'p.x','p.y',{facteur:4,decalage:-10,max:13,min:2})];
c.pilotes=[pilote(2,'p.y','r.z',{facteur:120}),pilote(2,'p.x','p.z')];
long.cles=[{...objet(1),t:1}];
const objets=[c,long,b,a],avant=JSON.stringify(objets),res=pistesPilotees(objets),vrai=compilerPilotes(objets);
assert.equal(JSON.stringify(objets),avant);
assert.deepEqual([...res.keys()].sort(),[1,2,3]);
for(const {temps,poses} of res.values()){
  assert.equal(temps[0],0);assert(temps.length<=4096);assert.equal(temps.length,poses.length);
  assert(temps.every((t,i)=>Math.fround(t)===t&&(!i||t>temps[i-1])));
  for(const t of [.2,.4])assert(temps.includes(Math.fround(t)));
}
for(let i=0;i<=4000;i++){
  const t=Math.fround(i/4000),v=vrai(t);
  for(const id of [1,2,3])for(const k of ['p','r','s'])for(let j=0;j<3;j++){
    const ecart=Math.abs(echantillon(res.get(id),t,k,j)-v.get(id)[k][j]);
    assert(ecart<(k==='r'?.01:.005),id+'/'+k+j+' à '+t+' écart '+ecart);
  }
}
const {temps,poses}=res.get(3),fin=Math.fround(.76),i=temps.indexOf(fin);
assert(i>0);assert.equal(temps[i+1],voisin(fin,1));assert.equal(poses[i].p[2],13);assert.equal(poses[i+1].p[2],0);
const saut=Math.fround(.03+.73*.87),j=temps.indexOf(saut);
assert.equal(temps[j-1],voisin(saut,-1));assert.equal(poses[j-1].p[2],7);assert.equal(poses[j].p[2],13);
assert.equal(Math.max(...poses.map(v=>v.r[2])),1560);
for(const id of [1,2])assert(temps.every(t=>res.get(id).temps.includes(t)));
assert(poses.every((v,k)=>!k||Math.abs(v.r[2]-poses[k-1].r[2])<=60));
const ligne=objet(5),butee=objet(6);
mixer(ligne,0,1,[{t:0,v:0},{t:1,v:10}]);
butee.pilotes=[pilote(5,'p.x','p.z',{min:1.234567,max:1.234569})];
const borne=pistesPilotees([ligne,butee]).get(6);
for(const seuil of [1.234567,1.234569]){
  const t=seuil/10,f=Math.fround(t);
  assert(borne.temps.includes(f)&&borne.temps.includes(voisin(f,f<t?1:-1)));
}
const fixe=objet(7);fixe.pilotes=[pilote(5,'p.x','p.z',{decalage:5})];
assert.deepEqual(pistesPilotees([objet(5),fixe]).get(7).temps,[0]);
assert.equal(pistesPilotees([ligne]).size,0);
const fondu=objet(5),contact=objet(6);
mixer(fondu,0,1,[{t:0,v:0},{t:1,v:1}],{sortie:1});
const sommet=(1+Math.sqrt(33))/16,hauteur=sommet*(1-sommet)**2*(1+2*sommet);
contact.pilotes=[pilote(5,'p.x','p.y',{facteur:1e5,decalage:.015-1e5*hauteur,min:0})];
const pic=pistesPilotees([fondu,contact]).get(6);
assert(Math.abs(echantillon(pic,sommet,'p',1)-.015)<.002);
const eclair=objet(5),roue=objet(6),t1=voisin(.5,1);
mixer(eclair,0,1,[{t:.5,v:0},{t:t1,v:1}]);
roue.pilotes=[pilote(5,'p.x','r.z',{facteur:720})];
assert.throws(()=>pistesPilotees([eclair,roue]),/trop rapide/);
eclair.mouvement.actions[0].pistes[0].cles[0].mode='constant';
const pas=pistesPilotees([eclair,roue]).get(6);
assert.equal(pas.poses[pas.temps.indexOf(t1)].r[2],720);
assert.equal(pas.poses[pas.temps.indexOf(.5)].r[2],0);
const excessif=objet(8);
mixer(ligne,0,1,Array.from({length:301},(_,i)=>({t:i/300,v:i%2?100:0})));
excessif.pilotes=[pilote(5,'p.x','r.z',{facteur:350})];
assert.throws(()=>pistesPilotees([excessif,ligne]),/4 096/);
console.log('Pistes pilotées — trois objets chaînés, extrema, butées, tours, sauts entre float32 et plafond vérifiés.');
