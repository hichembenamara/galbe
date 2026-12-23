const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/dynamique.js','utf8'),{filename:'dynamique.js'});

const objet=(id,p)=>({id,p,r:[90,0,0],s:[2,2,2],parent:0,cles:[]});
const corps=(objet,options)=>({objet,rayon:10,rebond:1,...options});
const scene={objets:[objet(1,[0,0,100]),objet(2,[30,0,100]),objet(3,[0,100,100])]};
const etape={action:'dynamique',duree:1,cadence:60,gravite:[0,0,0],sol:null,
  corps:[corps(1,{vitesse:[60,0,0]}),corps(2,{masse:2})]};
const avant=structuredClone(scene);
const simuler=(options={},s=scene)=>dynamiqueScene(s,{...etape,...options});
const resultat=simuler(),[a,b,c]=resultat.objets;
assert.deepEqual(scene,avant);
assert.equal(c,scene.objets[2]);
assert.deepEqual(resultat,simuler({corps:[...etape.corps].reverse()}));
assert.equal(resultat.rapport.impactsCorps,1);
assert.deepEqual(a.cles[0],{t:0,p:[0,0,100],r:[90,0,0],s:[2,2,2]});
assert.equal(a.cles.at(-1).t,1);
const vitesseFinale=o=>{
  const [a,b]=o.cles.slice(-2);
  return (b.p[0]-a.p[0])/(b.t-a.t);
};
const [v,w]=[a,b].map(vitesseFinale);
assert(Math.abs(v+20)<1e-8&&Math.abs(w-40)<1e-8);
assert(Math.abs(v+2*w-60)<1e-8);
assert(Math.abs(v*v+2*w*w-60*60)<1e-7);

const tangent={objets:[objet(1,[0,0,100]),objet(2,[20,0,100]),objet(3,[40,0,100])]};
const transfert=simuler({corps:[etape.corps[0],corps(2),corps(3)]},tangent);
assert.equal(transfert.rapport.impactsCorps,2);
assert(Math.abs(vitesseFinale(transfert.objets[2])-60)<1e-8);

const chute=simuler({corps:[corps(1)],gravite:[0,0,-980],sol:0},scene);
assert.equal(chute.rapport.impactsSol,1);
assert(chute.objets[0].cles.every(c=>c.p[2]>=10));
const haut=chute.objets[0].cles.at(-1).p[2];
assert(haut>85&&haut<=101);
const auRepos=simuler({corps:[corps(1)],gravite:[0,0,-980],sol:90});
assert.equal(auRepos.rapport.impactsSol,0);
assert(auRepos.objets[0].cles.every(c=>c.p[2]===100));
assert.equal(simuler({duree:1.123}).objets[0].cles.at(-1).t,1.123);

for(const q of [
  {inconnu:true},{gravite:[0,,0]},{gravite:[Infinity,0,0]},{sol:false},{duree:0},{duree:10},{cadence:61},
  {remplacer:1},{corps:[etape.corps[0],etape.corps[0]]},{corps:[corps(4)]},{corps:[corps(1,{rayon:0})]},
  {corps:[corps(1,{masse:0})]},{corps:[corps(1,{rebond:2})]},{corps:[corps(1,{vitesse:[0,0,0,0]})]},
  {corps:[corps(1,{autre:true})]},{corps:[corps(1),,corps(2)]},{corps:[corps(1,{rayon:30}),corps(2)]},
  {sol:91},{corps:[corps(1,{vitesse:[1e5,0,0]})]}
])assert.throws(()=>simuler(q),/Dynamique/);
assert.throws(()=>simuler({}, {objets:[{...scene.objets[0],parent:2},scene.objets[1]]}),/racine/);
assert.throws(()=>simuler({}, {objets:resultat.objets}),/remplacer/);
assert.equal(simuler({remplacer:true,corps:[corps(1)]},{objets:resultat.objets}).objets[0].cles.length,61);
assert.deepEqual(scene,avant);
console.log('Contacts tangents, rebond, quantité de mouvement, énergie, déterminisme et refus OK.');
