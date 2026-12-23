const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/rigides.js','utf8'),{filename:'rigides.js'});

const objet=(id,p,r=[0,0,0],s=[1,1,1])=>({id,parent:0,p,r,s,cles:[]});
const sphere=(objet,options={})=>({objet,rayon:5,...options});
const boite=(objet,taille,options={})=>({objet,taille,...options});
const proche=(a,b,tol=1e-8)=>assert(Math.abs(a-b)<=tol,`${a} hors de ${b} ± ${tol}`);
const faire=(objets,corps,etape={},compter)=>rigidesScene({objets},{action:'rigides',corps,
  duree:1,cadence:60,gravite:[0,0,0],sol:null,...etape},compter);
const dernier=o=>o.cles.at(-1),vitesse=o=>{
  const [a,b]=o.cles.slice(-2);
  return b.p.map((x,j)=>(x-a.p[j])/(b.t-a.t));
};
const ec=[objet(1,[-30,0,0]),objet(2,[0,0,0]),objet(3,[0,80,0])],avant=structuredClone(ec);
const cs=[sphere(1,{vitesse:[60,0,0],rebond:1}),sphere(2,{masse:2,rebond:1})];
let facture=0;
const choc=faire(ec,cs,{},n=>facture+=n);
assert(Number.isSafeInteger(facture)&&facture>0&&facture<8e6);
assert.deepEqual(choc,faire(ec,[...cs].reverse()));
assert.deepEqual(ec,avant);
assert.equal(choc.objets[2],ec[2]);
assert.equal(choc.rapport.contactsCorps,1);
proche(vitesse(choc.objets[0])[0],-20);
proche(vitesse(choc.objets[1])[0],40);
for(const m of choc.rapport.mesures){
  proche(m.energieCinetique,1800);proche(m.penetration,0);
}

// Vol libre en rotation hors d’un axe principal : énergie mécanique et trajectoire balistique.
const vol=faire([objet(1,[2,3,200],[12,45,-28])],[boite(1,[11,8,6],{
  masse:2,rotation:[125,180,200],vitesse:[1,2,-3]})],{gravite:[0,0,-13]});
const reference=vol.rapport.mesures[0],objetVol=vol.objets[0];
assert(Math.abs(dernier(objetVol).r[2]-objetVol.r[2])>200);
for(const [i,m] of vol.rapport.mesures.entries()){
  proche(objetVol.cles[i].p[2],200-3*m.t-6.5*m.t*m.t);
  proche(m.energieCinetique+m.energiePotentielle,reference.energieCinetique+reference.energiePotentielle,.003);
}
const gimbal=faire([objet(1,[0,0,0],[0,80,0])],[sphere(1,{rotation:[0,60,0]})]);
for(const {t,r} of gimbal.objets[0].cles){proche(r[0],0);proche(r[1],80+60*t);proche(r[2],0)}

// Réflexion sur la face étroite d’une boîte à 45°, avec échelles locales.
const d=[Math.SQRT1_2,Math.SQRT1_2,0];
const oblique=faire([objet(1,[0,0,0],[0,0,45],[2,1,1]),objet(2,d.map(x=>25*x),[0,0,0],[2,2,2])],
  [boite(1,[4,18,8],{fixe:true,rebond:1,frottement:0}),sphere(2,{rayon:1,rebond:1,vitesse:d.map(x=>-50*x)})]);
assert.equal(oblique.rapport.contactsCorps,1);
for(const [i,v] of vitesse(oblique.objets[1]).entries())proche(v,50*d[i]);
for(const k of oblique.objets[0].cles)assert.deepEqual(k.p,[0,0,0]);

// Un choc excentré entre deux boîtes orientées doit produire du couple et conserver l’impulsion.
const bb=faire([objet(1,[-25,3,0],[0,0,15]),objet(2,[0,0,0],[0,0,-10])],
  [boite(1,[6,5,4],{vitesse:[40,0,0]}),boite(2,[8,8,6],{masse:2})]);
assert(bb.rapport.contactsCorps>0&&Math.abs(dernier(bb.objets[0]).r[2]-15)>30);
const [va,vb]=bb.objets.map(vitesse);
for(let i=0;i<3;i++)proche(va[i]+2*vb[i],i?0:40);
assert(bb.rapport.mesures.at(-1).energieCinetique<bb.rapport.mesures[0].energieCinetique);

const gravite=[0,0,-980],auSol={gravite,sol:0,cadence:30,duree:2};
const frein=faire([objet(1,[0,0,5])],[boite(1,[15,10,10],{vitesse:[90,0,0],rebond:0,frottement:.5})],auSol);
proche(dernier(frein.objets[0]).p[0],90**2/(2*.5*980),.4);
assert(frein.rapport.mesures.at(-1).energieCinetique<.01);
const sansFrottement=faire([objet(1,[0,0,5])],[boite(1,[15,10,10],{vitesse:[90,0,0],rebond:0,frottement:0})],auSol);
proche(dernier(sansFrottement.objets[0]).p[0],180);
const pile=faire([objet(1,[0,0,5]),objet(2,[0,0,15])],
  [boite(1,[10,10,10]),boite(2,[10,10,10])],auSol);
assert(pile.rapport.contactsCorps>0&&pile.rapport.contactsSol>0);
for(const m of pile.rapport.mesures)assert(m.penetration<.06);
proche(dernier(pile.objets[1]).p[2],15,.06);

const chaine=[objet(1,[0,0,50]),objet(2,[0,0,38]),objet(3,[0,0,26])];
const maillons=[sphere(1,{fixe:true}),boite(2,[4,4,12]),boite(3,[4,4,12],{vitesse:[45,0,0]})];
const rotule=(a,b)=>({type:'rotule',a,b,ancreA:[0,0,-6],ancreB:[0,0,6]});
const essai={gravite,liaisons:[rotule(1,2),rotule(2,3)],duree:2,cadence:30};
const balancier=faire(chaine,maillons,essai);
assert.deepEqual(balancier,faire(chaine,maillons,{...essai,liaisons:[...essai.liaisons].reverse()}));
const ancre=(pose,h)=>{const a=pose.r[1]*Math.PI/180;return [pose.p[0]+h*Math.sin(a),pose.p[2]+h*Math.cos(a)]};
for(const [i,m] of balancier.rapport.mesures.entries()){
  let ecart=0;
  for(let j=0;j<2;j++){
    const a=ancre(balancier.objets[j].cles[i],-6),b=ancre(balancier.objets[j+1].cles[i],6);
    ecart=Math.max(ecart,Math.hypot(a[0]-b[0],a[1]-b[1]));
  }
  proche(m.ecartLiaisons,ecart);assert(ecart<.04);
}
assert(balancier.objets[2].cles.some(k=>Math.abs(k.p[0])>1));

const refuser=(objets,cs,q)=>assert.throws(()=>faire(objets,cs,q),/Rigides/);
for(const q of [{inconnu:true},{gravite:[0,,0]},{duree:11},{duree:10},{cadence:80},{sol:false},
  {liaisons:[{type:'rotule',a:1,b:2}]},{liaisons:[rotule(1,2)]},{liaisons:[null]}])refuser(ec,cs,q);
for(const c of [sphere(1,{vitesse:[1e5,0,0]}),sphere(1,{fixe:true,rotation:[1,0,0]}),
  sphere(1,{masse:0}),sphere(1,{frottement:-1}),sphere(1,{rotation:[0,0,36000]}),
  sphere(1,{rebond:2}),sphere(1,{sol:0}),sphere(1,{taille:[1,1,1]}),boite(1,[0,1,1]),
  {objet:1},{objet:5,rayon:2}])refuser(ec,[c]);
refuser(ec,[cs[0],,cs[1]]);
refuser(ec,[cs[0],cs[0]]);
refuser([objet(1,[0,0,0]),objet(2,[2,0,0])],cs);
refuser([objet(1,[0,0,0])],[sphere(1)],{sol:0});
refuser([objet(1,[0,0,0],[0,0,0],[2,1,2])],[sphere(1)]);
for(const champ of [{parent:2},{cles:[{}]},{squelette:{}},{mouvement:{}},{generateur:{ids:[1]}}])
  refuser([{...ec[0],...champ}],[cs[0]]);
refuser([ec[0],{...ec[1],generateur:{ids:[2,1]}}],[cs[0]]);
refuser(chaine,maillons,{liaisons:[rotule(1,2),rotule(1,2)]});
const trop=Array.from({length:16},(_,i)=>objet(i+1,[i*20,0,5]));
refuser(trop,trop.map(o=>boite(o.id,[2,2,2])),{duree:10,cadence:30});
assert.deepEqual(ec,avant);
console.log('Rigides : énergie, contacts sphères et boîtes orientées, chute, freinage, repos, rotules, déterminisme et refus OK.');
