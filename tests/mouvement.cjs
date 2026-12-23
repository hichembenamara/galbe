const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const fichier=nom=>fs.readFileSync(__dirname+'/../'+nom,'utf8');
for(const nom of ['scene','mouvement'])vm.runInThisContext(fichier('studio/'+nom+'.js'));
const proche=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} au lieu de ${b}`);
const objet=()=>({p:[0,1,2],r:[0,0,0],s:[1,1,1],cles:[],formes:[{poids:0.25}]});
const piste=(canal,...cles)=>({canal,cles});
const cle=(t,v,options)=>({t,v,...options});
const action=(nom,...pistes)=>({nom,duree:1,pistes});
const bande=(action,options)=>({action,debut:0,duree:1,...options});
const mouvement=(actions,bandes,pilotes=[])=>({actions,bandes,pilotes});
const valeurs=(o,t)=>evaluerCanaux(o,t);

const main=objet(),liaison=JSON.parse(fichier('examples/Main.json')).etapes.find(e=>e.action==='lier');
main.squelette={os:liaison.os,ik:liaison.ik};
main.squelette.os[3].cles=[{t:0.11,r:[5,0,0]},{t:0.71,r:[11,0,0]}];
main.cles=[{...objet(),t:0},{...objet(),p:[8,1,2],t:1}];
proche(valeurs(main,0.25).p[0],1.25);
proche(valeurs(main,0.41).os[3][0],8);
assert.deepEqual(valeurs(main,0).formes,[0.25]);
const sans=instantsMouvement(main);
for(const t of [0,0.11,0.71,0.23,1.95,2,1/30])assert.ok(sans.includes(Math.fround(t)));
const sortie=valeurs(main,1);sortie.os[3][0]=42;sortie.p[0]=42;
assert.equal(main.squelette.os[3].cles[1].r[0],11);assert.equal(main.cles[1].p[0],8);

const o=objet();
o.squelette={os:[{cles:[]}],ik:[]};
o.mouvement=mouvement([
  action('rouler',piste('p.x',cle(0,0),cle(1,8)),piste('os.0.y',cle(0,24))),
  action('appui',piste('p.x',cle(0,2)),piste('s.z',cle(0,4))),
],[bande('rouler',{duree:2,repetitions:2}),bande('appui',{debut:0.25,duree:1.5,mode:'ajouter',poids:0.5})],[
  {source:'r.z',canal:'forme.0',facteur:0.1,min:0,max:1},
  {source:'p.x',canal:'r.z',facteur:2,decalage:1},
]);
const avant=JSON.stringify(o);
proche(valeurs(o,0.5).p[0],5);proche(valeurs(o,0.5).r[2],11);
assert.equal(valeurs(o,0.5).formes[0],1);proche(valeurs(o,1).formes[0],0.3);
proche(valeurs(o,1).p[0],1);proche(valeurs(o,2).p[0],8);proche(valeurs(o,2.1).p[0],0);
proche(valeurs(o,1.5).os[0][1],24);proche(valeurs(o,0.5).s[2],3);proche(valeurs(o,0.5).p[1],1);
const temps=instantsMouvement(o);
assert.equal(JSON.stringify(o),avant);
assert(temps.every((t,i)=>t===Math.fround(t)&&(!i||t>temps[i-1])));
const joint=temps.indexOf(1);assert(valeurs(o,temps[joint-1]).p[0]>8.99999);
assert.equal(valeurs(o,temps[joint]).p[0],1);
o.mouvement.bandes.reverse();o.mouvement.bandes[1].poids=0.25;
proche(valeurs(o,0.5).p[0],1.75);

const doux=objet();
doux.mouvement=mouvement([action('doux',piste('p.z',cle(0,6)))],[bande('doux',{entree:0.4,sortie:0.2})]);
proche(valeurs(doux,0.1).p[2],2+4*0.15625);proche(valeurs(doux,0.9).p[2],4);
for(const t of [0.4,0.8,1])assert(instantsMouvement(doux).includes(Math.fround(t)));

const courbe=objet();
courbe.mouvement=mouvement([action('courbe',
  piste('p.x',cle(0,0,{mode:'bezier',sortie:4}),cle(1,0,{entree:-4})),
  piste('p.y',cle(0,2,{mode:'constant'}),cle(0.7,6),cle(1,9)))],
  [bande('courbe',{debut:0.1,duree:0.6,repetitions:3})]);
proche(valeurs(courbe,0.2).p[0],1);
proche(valeurs(courbe,0.15).p[0],0.75);
const sauts=instantsMouvement(courbe);
for(let tour=0;tour<3;tour++){
  const t=0.1+0.6*(tour+0.7)/3,i=sauts.indexOf(Math.fround(t));
  assert(i>0);proche(valeurs(courbe,sauts[i-1]).p[1],2);
  proche(valeurs(courbe,t).p[1],6);proche(valeurs(courbe,sauts[i]).p[1],6);
}
proche(valeurs(courbe,0.3).p[1],2);proche(valeurs(courbe,0.7).p[1],9);

const rapide=objet();
rapide.mouvement=mouvement([action('impulsion',piste('p.x',cle(0,0,{mode:'bezier',sortie:36}),cle(1,0,{entree:-36})))],
  [bande('impulsion',{debut:0.82,duree:0.001})],[{source:'p.x',canal:'r.z',facteur:160}]);
const proches=instantsMouvement(rapide).filter(t=>t>=Math.fround(0.82));
const angles=proches.map(t=>valeurs(rapide,t).r[2]);
assert(Math.max(...angles)>1439);
assert(angles.every((r,i)=>!i||Math.abs(r-angles[i-1])<=60));

function refuse(modifier,appel=verifierMouvement){
  const copie=structuredClone(o);modifier(copie.mouvement,copie);
  assert.throws(()=>appel(copie),/Mouvement invalide/);
}
refuse(m=>{delete m.pilotes});
refuse(m=>{m.pilotes[0].source='os.9.x'});
refuse(m=>{m.actions[0].pistes[0].canal='forme.00'});
refuse(m=>{m.pilotes[0].source='forme.0'});
refuse(m=>{m.pilotes[1].source='forme.0'});
refuse(m=>{m.pilotes.push(m.pilotes[1])});
refuse(m=>{m.actions[0].pistes[0].cles[0].commande='test'});
refuse(m=>{m.actions[0].pistes[0].cles[0].v=Infinity});
refuse(m=>{m.actions[0].pistes[0].cles[1].t=0});
refuse(m=>{m.bandes[0].repetitions=17});
refuse(m=>{m.bandes[0].poids=null});
refuse(m=>{m.bandes[0].action='inconnue'});
refuse(m=>{m.bandes[0].duree=10.1});
refuse(m=>{m.actions.push(m.actions[0])});
refuse(m=>{m.actions[0].pistes.push(m.actions[0].pistes[0])});
refuse(m=>{m.pilotes[0].decalage=2;delete m.pilotes[0].max},instantsMouvement);
refuse(m=>{m.actions[1].pistes[1].cles[0].v=99999},o=>valeurs(o,0.7));
refuse(m=>{m.bandes[0].duree=1e-10},instantsMouvement);
const plein=objet(),n=Array.from({length:301},(_,i)=>cle(i/300,0));
plein.mouvement=mouvement(Array.from({length:16},(_,i)=>action(String(i),piste('r.x',n[0]))),[]);
plein.mouvement.actions.forEach(a=>a.pistes[0].cles=n);
assert.throws(()=>verifierMouvement(plein),/4 096 clés/);
plein.mouvement.actions.length=1;
plein.mouvement.bandes=Array.from({length:8},()=>bande('0',{repetitions:16}));
assert.throws(()=>verifierMouvement(plein),/remappées/);
plein.mouvement.bandes=[bande('0',{repetitions:16})];
assert.throws(()=>instantsMouvement(plein),/4 096 instants/);
const charge=objet();
charge.squelette={os:Array.from({length:20},()=>({cles:[]})),ik:[]};
const articulations=charge.squelette.os.flatMap((_,i)=>Array.from('xyz',axe=>piste('os.'+i+'.'+axe,cle(0,0))));
charge.mouvement=mouvement([action('charge',...articulations)],Array.from({length:64},()=>bande('charge',{duree:10})));
assert.throws(()=>instantsMouvement(charge),/budget de lecture/);
console.log('Mouvement — main à 21 os, trois interpolations, mixage, répétitions, fondus, pilotes, sauts float32, tours rapides et refus.');
