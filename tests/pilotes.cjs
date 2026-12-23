const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['mouvement','scene','pilotes']){
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});
}
const objet=id=>({id,p:[0,0,0],r:[0,0,0],s:[1,1,1],cles:[]});
const pilote=(source,entree,canal,options)=>({source,entree,canal,...options});
const cle=(t,p)=>({t,p:[p,0,0],r:[0,0,0],s:[1,1,1]});
const a=objet(1),b=objet(2),c=objet(3),isole=objet(4);
assert.deepEqual(compilerPilotes([a,b])(0),new Map());
a.cles=[cle(0,0),cle(1,8)];
a.formes=[{poids:.25}];a.squelette={os:[{cles:[{t:0,r:[15,0,0]}]}]};
a.mouvement={actions:[],bandes:[],pilotes:[{source:'p.x',canal:'r.z',facteur:2}]};
b.pilotes=[pilote(1,'r.z','p.z',{facteur:3,decalage:-2,min:1,max:32})];
b.cles=[cle(0,10),cle(1,20)];
b.mouvement={actions:[{nom:'avance',duree:1,pistes:[{canal:'p.z',cles:[{t:0,v:100}]}]}],
  bandes:[{action:'avance',debut:0,duree:1}],pilotes:[]};
c.pilotes=[pilote(2,'p.z','r.y')];
a.pilotes=[pilote(3,'r.y','p.y')];
const objets=[a,c,b,isole],avant=JSON.stringify(objets),lire=compilerPilotes(objets);
for(const [t,attendu] of [[0,1],[.5,22],[1,32],[.5,22]]){
  const poses=lire(t);
  assert.equal(poses.size,3);assert(!poses.has(4));
  assert.equal(poses.get(3).r[1],attendu);assert.equal(poses.get(1).p[1],attendu);
  assert.deepEqual(poses.get(1).os,[[15,0,0]]);assert.deepEqual(poses.get(1).formes,[.25]);
  if(t===.5)assert.equal(poses.get(2).p[0],15);
  for(const pose of poses.values()){pose.p.fill(200);pose.r.fill(300);pose.s.fill(400)}
  poses.get(1).os[0][0]=42;poses.get(1).formes[0]=1;
}
assert.equal(JSON.stringify(objets),avant);
const base=[objet(1),objet(2)];
base[0].cles=[cle(0,1),cle(1,3)];
base[1].pilotes=[pilote(1,'p.x','p.y')];
const copie=JSON.stringify(base),lecture=compilerPilotes(base);
assert.equal(lecture(.25).get(2).p[1],1.3125);
lecture(0).get(1).p[0]=5;lecture(1).get(2).s[0]=5;
assert.equal(JSON.stringify(base),copie);
function refuse(modifier){
  const [s,d]=structuredClone(base);
  modifier(d,d.pilotes[0],s);
  assert.throws(()=>compilerPilotes([s,d]),/Pilote entre objets invalide/);
}
for(const valeur of [null,{},[],Array(10).fill(base[1].pilotes[0])])refuse(d=>{d.pilotes=valeur});
for(const k of ['source','entree','canal'])refuse((d,p)=>{delete p[k]});
for(const valeur of [0,2,12,'1',null])refuse((d,p)=>{p.source=valeur});
for(const k of ['entree','canal'])for(const valeur of ['r.q','p.x\n','os.0.x','forme.0',null,1]){
  refuse((d,p)=>{p[k]=valeur});
}
for(const k of ['facteur','decalage','min','max'])for(const valeur of [null,Infinity,NaN,1e9+1,'2']){
  refuse((d,p)=>{p[k]=valeur});
}
refuse((d,p)=>{p.code='inconnu'});refuse((d,p)=>{p.min=2;p.max=1});
refuse((d,p)=>{d.pilotes.push({...p})});
refuse((d,p,s)=>{s.pilotes=[pilote(2,'p.y','p.x')]});
for(const p of [{source:'p.y',canal:'r.x'},{source:'r.x',canal:'p.y'}]){
  refuse(d=>{d.mouvement={actions:[],bandes:[],pilotes:[p]}});
}
for(const [canal,v] of [['p.x',1e6],['r.y',-36000],['s.z',.001],['s.y',1000]]){
  const d=objet(2),s=objet(1);
  d.pilotes=[pilote(1,'p.x',canal,{facteur:0,decalage:v})];
  assert.equal(compilerPilotes([d,s])(0).get(2)[canal[0]]['xyz'.indexOf(canal[2])],v);
  d.pilotes[0].decalage+=v===.001||v<0?-1:1;
  assert.throws(()=>compilerPilotes([d,s])(0),/valeur hors limites/);
}
console.log('Pilotes entre objets — chaînes, croisements, mixage local, poses indépendantes, bornes et refus.');
