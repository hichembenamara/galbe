const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['scene','mouvement','ossements','squelette','prises','transfert-pose'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});
const proche=(a,b)=>assert(Math.abs(a-b)<1e-8,a+' au lieu de '+b);
const segment=(nom,parent,tete,queue,angles)=>({nom,parent,tete,queue,cles:angles.map((r,t)=>({t,r}))});
const prise={galbePrise:1,nom:'Salut',duree:1,os:[
  segment('Bras',-1,[0,0,0],[1,0,0],[[0,0,15],[0,0,30]]),
  segment('Main',0,[1,0,0],[2,0,0],[[0,0,20],[0,0,50]]),
  segment('Pouce',0,[1,0,0],[1,1,0],[[35,0,0],[55,0,0]])
]};
function objet(segments){
  return {id:7,base:{pos:Float64Array.of(0,0,0)},pile:[],p:[12,3,7],r:[30,20,10],s:[3,2,1],cles:[],
    squelette:{os:segments.map(b=>({...b,cles:[],rayon:1})),ik:[],exposant:6,
      indices:new Uint8Array(4),poids:Float32Array.of(1,0,0,0)}};
}
const cible=objet([prise.os[0],prise.os[2],prise.os[1]]),avant=structuredClone([cible,prise]);
const resultat=appliquerPrise(cible,prise,{debut:3,attendu:3,maxMm:0,maxDeg:0});
assert.deepEqual([cible,prise],avant);
assert.equal(resultat.rapport.controles,3);
assert.equal(resultat.rapport.reposMm,0);
assert.equal(resultat.objet.base,cible.base);
assert.deepEqual(resultat.objet.squelette.os[1].cles,[{t:3,r:[35,0,0]},{t:4,r:[55,0,0]}]);
assert.throws(()=>appliquerPrise(resultat.objet,prise),/clés/);
assert.equal(appliquerPrise(resultat.objet,prise,{remplacer:true}).objet.squelette.os[1].cles[0].t,0);
const allonge=structuredClone(cible);
allonge.squelette.os[1].queue[1]+=5;
const ecart=appliquerPrise(allonge,prise).rapport;
proche(ecart.ecartMm,5);proche(ecart.reposMm,5);proche(ecart.angleDeg,0);
assert.equal(ecart.pireContact.nom,'Pouce');
assert.equal(appliquerPrise(allonge,prise,{contacts:['Main'],maxMm:0}).rapport.ecartMm,0);
assert.throws(()=>appliquerPrise(allonge,prise,{maxMm:4.99}),/contact/);
function bornee(angles,min,max,options){
  const b=segment('Bras',-1,[0,0,0],[1,0,0],angles),o=objet([b]);
  o.squelette.os[0].limites={min,max};
  return appliquerPrise(o,{...prise,duree:angles.length-1,os:[b]},options);
}
const limiteMin=[0,0,-170],limiteMax=[0,0,170];
const croisee=[[0,0,160],[0,0,200]];
const milieu=bornee(croisee,limiteMin,limiteMax).rapport;
assert.equal(milieu.pireContact.t,.5);proche(milieu.angleDeg,180);proche(milieu.ecartMm,2);
assert.throws(()=>bornee(croisee,limiteMin,limiteMax,{maxDeg:179}),/angulaire/);
const sature=bornee([[0,0,60]],[0,0,0],[0,0,30]).rapport;
proche(sature.angleDeg,30);assert.equal(sature.saturations,1);assert.equal(sature.controles,1);
for(const [angles,min,max] of [
  [[[0,0,190],[0,0,310]],[0,0,-300],[0,0,300]],
  [[[170,100,170],[180,110,180]],[-20,60,-20],[10,90,10]],
  [[[125,90,75]],[50,90,0],[50,90,0]],
  [[[125,-90,75]],[100,-90,100],[100,-90,100]],
  [[[0,0,0],[0,0,360]],[0,0,0],[0,0,360]]
]){
  const r=bornee(angles,min,max,{maxDeg:1e-8,maxMm:1e-8});
  assert.equal(r.rapport.saturations,0);
}
for(const options of [{debut:9.1},{debut:-.01},{debut:NaN},{remplacer:1},{attendu:'3'},{attendu:2},
  {maxMm:-1},{maxDeg:Infinity},{contacts:'Main'},{contacts:[]},{contacts:['x']},{contacts:['Main','Main']}])
  assert.throws(()=>appliquerPrise(cible,prise,options));
for(const modifier of [o=>o.squelette.os[2].nom='Autre',o=>o.squelette.os[2].parent=1,
    o=>o.squelette.os[1].copier={os:0,force:1},
    o=>o.squelette.ik.push({chaine:[0,1],pole:[0,0,1],force:1,cibles:[{t:0,p:[1,0,1]}]})]){
  const o=structuredClone(cible);modifier(o);const avant=structuredClone(o);
  assert.throws(()=>appliquerPrise(o,prise,{remplacer:true}));
  assert.deepEqual(o,avant);
}
const action={nom:'Lever',duree:1,pistes:[{canal:'os.1.y',cles:[{t:0,v:0}]}]};
const mouvement={actions:[action],bandes:[{action:action.nom,debut:0,duree:1}],pilotes:[]};
assert.throws(()=>appliquerPrise({...cible,mouvement},prise,{remplacer:true}),/mixage/);
const pilote={actions:[],bandes:[],pilotes:[{source:'r.x',canal:'os.0.x'}]};
assert.throws(()=>appliquerPrise({...cible,mouvement:pilote},prise,{remplacer:true}),/mixage/);
const lecture={...pilote,pilotes:[{source:'os.0.z',canal:'r.x'}]};
assert.equal(appliquerPrise({...cible,mouvement:lecture},prise,{maxMm:0}).objet.mouvement,lecture);
assert.throws(()=>appliquerPrise(cible,{...prise,galbePrise:2}));
const serree={...prise,duree:1e-8,os:prise.os.map(b=>({...b,cles:[b.cles[0],{...b.cles[1],t:1e-8}]}))};
assert.throws(()=>appliquerPrise(cible,serree,{debut:9}),/clés/);
console.log('Transfert de pose — parenté, contacts, butées, tours, pôles, contrôles aux milieux et refus atomiques vérifiés.');
