const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const modules=['uv','elements','attributs','scene','champs'];
const code=modules.map(m=>fs.readFileSync(__dirname+'/../studio/'+m+'.js','utf8')).join('\n');
const matrice=[1,0,0,12,0,1,0,0,0,0,1,0];
let appels=[],sortie=null;
function champRattle(a,b,param,entree,masque){
  appels.push({type:'champ',a,b,param,entree,masque});
  if(sortie)return sortie;
  const valeurs=Float64Array.from(entree??[0,.5,1],(x,i)=>x*(masque?.[i]??1));
  const pos=a.pos.slice();
  for(let i=0;i<valeurs.length;i++)pos[3*i+2]+=param[11]*valeurs[i];
  return {valeurs,pos};
}
function referenceChamp(s,o,r,compter){
  appels.push({type:'reference',r});
  compter(r.base.faces.length/3);
  return {base:r.base,matrice};
}
const construireChamp=vm.runInThisContext('(function(champRattle,referenceChamp){'+code+
  '\nreturn construireChamp})')(champRattle,referenceChamp);
const base={pos:Float64Array.of(0,0,0,1,0,0,0,1,0),faces:Uint32Array.of(0,1,2)};
const original={id:1,base,prochainElement:41},instance={id:2,base};
const point={type:'point',centre:[0,1,-1]};
const requete={action:'champ',objet:1,nom:'Poids',source:point,plage:[2,0]};
const zone={nom:'Zone',seuil:.5};
function construire(q={},o=original,reste=[instance],compter=n=>appels.push({type:'budget',n})){
  appels=[];
  return construireChamp({objets:[o,...reste]},o,{...requete,...q},compter);
}
const avant=structuredClone(original);
const {objet,rapport}=construire({selection:zone,attendu:2,amplitude:-2});
assert.deepEqual(rapport,{repere:'local-cible',nom:'Poids',min:0,max:1,sommets:3,deplacementMaxMm:2,selection:2});
assert.deepEqual(appels.map(x=>x.type),['budget','champ']);
assert.equal(appels[1].a,base);assert.equal(appels[1].b,null);
assert.deepEqual(appels[1].param,[0,0,1,-1,0,0,0,2,0,0,1,-2]);
const attributs=objet.base.attributs,[poids,choix]=attributs.champs;
assert.deepEqual(poids.valeurs,Float64Array.of(0,.5,1));
assert.deepEqual(choix.valeurs,Uint8Array.of(0,1,1));
assert.deepEqual(attributs.sommets,Uint32Array.of(41,42,43));
assert(!Object.hasOwn(objet,'prochainElement'));assert.equal(objet.base.faces,base.faces);
assert.deepEqual(original,avant);assert.deepEqual(instance.base,avant.base);

const copie=structuredClone(objet);
const remplacement=construire({source:{type:'attribut',nom:'Poids'},masque:'Poids',profil:'onde',cycles:128,
  remplacer:true,selection:zone,attendu:1},objet);
const appel=appels.at(-1);
assert.deepEqual(appel.param,[4,0,0,0,0,0,0,2,0,2,128,0]);
assert.equal(appel.entree,poids.valeurs);assert.equal(appel.masque,poids.valeurs);
assert.deepEqual(remplacement.objet.base.attributs.champs.map(c=>[c.nom,...c.valeurs]),[['Poids',0,.25,1],['Zone',0,0,1]]);
assert.equal(remplacement.objet.base.attributs.sommets,attributs.sommets);
assert.deepEqual(objet,copie);
for(const [source,mode] of [[{type:'plan',centre:[1,2,3],direction:[0,-2,0]},1],
  [{type:'normale',direction:[0,0,1]},2],[{type:'surface',objet:2},3],[{type:'surface',objet:2,signee:true},5]]){
  const res=construire({source,profil:'lisse'});
  const appel=appels.at(-1);
  assert.deepEqual(appel.param,[mode,...source.centre??[0,0,0],...source.direction??[0,0,0],2,0,1,1,0]);
  assert.equal(appel.b,source.objet?instance.base:null);
  assert.deepEqual(res.rapport.matrice,source.objet?matrice:undefined);
  if(source.objet){
    assert.deepEqual(appels.map(x=>x.type),['budget','reference','budget','budget','champ']);
    assert.equal(appels[1].r,instance);
  }
  assert(!Object.hasOwn(res.rapport,'selection'));
}
const nul=structuredClone(objet);nul.base.attributs.champs[0].valeurs.fill(0);
assert.equal(construire({profil:'onde',selection:{nom:'Vide',seuil:1},masque:'Poids',nom:'Autre',attendu:0},nul).rapport.selection,0);
for(const q of [{action:'autre'},{objet:'1'},{extra:1},{nom:''},{source:null},{source:{type:'vide'}},
  {source:{type:'point'}},{source:{...point,direction:[0,0,1]}},{source:{...point,centre:[0,1,1e6+1]}},
  {source:{type:'normale',direction:[0,0,0]}},{source:{type:'plan',centre:[0,0,1],direction:[1,2]}},
  {source:{type:'surface',objet:1}},{source:{type:'surface',objet:'2'}},{source:{type:'surface',objet:3}},
  {source:{type:'surface',objet:2,signee:null}},{source:{type:'attribut',nom:'Absent'}},{masque:'Absent'},
  {plage:[1,1]},{plage:[0,1e10]},{plage:[NaN,1]},{profil:'sinus'},{cycles:1},{profil:'onde',cycles:129},
  {profil:'onde',cycles:1.5},{amplitude:-1e7},{remplacer:1},{selection:{}},{selection:{...zone,extra:1}},
  {selection:{...zone,seuil:1.1}},{selection:{...zone,nom:'Poids'}},{attendu:0},{selection:zone,attendu:-1}]){
  assert.throws(()=>construire(q));
  assert(!appels.some(x=>x.type==='champ'));
}
for(const q of [{},{nom:'Autre',selection:zone},{nom:'Zone',remplacer:true},{selection:{nom:'Poids',seuil:0},nom:'Autre',remplacer:true},
  {nom:'Autre',source:{type:'attribut',nom:'Zone'}},{nom:'Autre',masque:'Zone'}]){
  assert.throws(()=>construire(q,objet));assert(!appels.some(x=>x.type==='champ'));
}
for(const v of [-.01,NaN,1.01]){
  const o=structuredClone(objet);o.base.attributs.champs[0].valeurs[0]=v;
  assert.throws(()=>construire({masque:'Poids',nom:'Autre'},o),/scalaire/);
}
assert.throws(()=>construire({selection:zone,attendu:0}),/Effectif/);
assert.deepEqual(original,avant);
assert.throws(()=>construire({},original,[instance],()=>{throw Error('budget')}),/budget/);
assert.equal(appels.length,0);
let comptes=0;
assert.throws(()=>construire({source:{type:'surface',objet:2}},original,[instance],()=>{
  if(++comptes===3)throw Error('budget surface');
}),/budget surface/);
assert.deepEqual(appels.map(x=>x.type),['reference']);
const plein=structuredClone(objet);
plein.base.attributs.champs=Array.from({length:31},(_,i)=>({...poids,nom:'Poids'+i}));
assert.throws(()=>construire({selection:zone},plein),/32 attributs/);
assert(!appels.some(x=>x.type==='champ'));
const n=70000,sommets=new Uint32Array(n),valeurs=new Float64Array(n);
const dense={id:2,base:{...base,pos:new Float64Array(3*n),attributs:{...attributs,sommets,prochain:n+1,
  champs:Array.from({length:30},(_,i)=>({...poids,nom:'D'+i,valeurs}))}}};
assert.throws(()=>construire({},original,[dense]),/16 Mio/);
assert(!appels.some(x=>x.type==='champ'));
for(sortie of [{pos:base.pos,valeurs:Float64Array.of(0,.5,1.1)},{pos:base.pos,valeurs:new Float32Array(3)},
  {pos:Float64Array.of(0,0,0,1,0,0,2,0,0),valeurs:poids.valeurs},
  {pos:Float64Array.of(NaN,0,0,1,0,0,0,1,0),valeurs:poids.valeurs}]){
  assert.throws(()=>construire());assert.deepEqual(original,avant);
}
console.log('Champs V7 OK, cinq sources, signature Rattle, sélections, remplacement, instances, budgets et refus atomiques.');
