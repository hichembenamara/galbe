'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const lire=nom=>fs.readFileSync(path.resolve(__dirname,'..',nom));
const wasm=lire(process.env.GALBE_WASM||'dist/galbe.wasm');
vm.runInThisContext(lire('portable/moteur.js').toString().replace('/*WASM*/',wasm.toString('base64')));
vm.runInThisContext(lire('cinema/peau.js').toString());
for(const nom of ['rendu','animation','uv','scene','elements','modificateurs','mouvement','formes','ossements',
  'squelette','surfaces','suivi-face','mesure-ancrage'])vm.runInThisContext(lire('studio/'+nom+'.js').toString(),{filename:nom+'.js'});

const piece=(id,y)=>objetScene(id,'Triangle '+id,{pos:Float64Array.of(0,0,0,2,0,0,0,y,0),faces:Uint32Array.of(0,1,2)});
const a={...piece(1,-2),visible:false},b=piece(2,2);
const scene=(objets=[a,b])=>({galbeScene:versionScene(objets,3),prochainObjet:3,actif:1,objets});
const requete={action:'mesurerAncrage',objet:1,face:0,cible:2,faceCible:0,poids:[1,0,0],poidsCible:[1,0,0],duree:1};
const champs=(req,permis)=>assert(Object.keys(req).every(k=>permis.includes(k)),'champ inconnu');
const mesure=(r={},s=scene())=>{
  const res=mesurerAncrage(s,{...requete,...r},champs);
  assert.equal(res.scene,s);
  return res.rapport;
};
const proche=(a,b,tol=1e-10)=>assert(Math.abs(a-b)<=tol,a+' attendu '+b);
const statique=scene(),avant=structuredClone(statique);
const fixe=mesure({toleranceMm:0,toleranceDeg:0},statique);
assert.equal(fixe.controles,61);
assert.equal(fixe.fps,30);
assert.equal(fixe.deriveMaxMm,0);
assert.equal(fixe.angleMaxDeg,0);
assert.deepEqual(statique,avant);
const decalee=scene([{...a,p:[3,4,-2]},b]);
const jeu=mesure({jeuMm:-2,fps:1},decalee);
assert.equal(jeu.controles,3);
assert.equal(jeu.deriveMaxMm,5);
assert.equal(jeu.jeuMinMm,-2);
assert.equal(jeu.jeuMaxMm,-2);
mesure({jeuMm:-2,toleranceMm:5,toleranceDeg:0},decalee);
assert.throws(()=>mesure({jeuMm:-2,toleranceMm:4.999},decalee),/Dérive.*mm/);

// Un écart de torsion pur laisse l’ancre et les normales exactement en place.
for(const deg of [-180,-179.999999,-.000001,.000001,179.999999,180]){
  const tourne=scene([{...a,r:[0,0,deg]},b]);
  const {pireAngle}=mesure({fps:1,toleranceMm:0},tourne);
  proche(pireAngle.angleDeg,Math.abs(deg));
  proche(pireAngle.inclinaisonDeg,0);
  proche(pireAngle.erreurTorsionDeg,deg);
  proche(mesure({torsion:deg,fps:1},tourne).angleMaxDeg,0);
  assert.throws(()=>mesure({fps:1,toleranceDeg:0},tourne),/Orientation/);
}
const bascule=mesure({fps:1},scene([{...a,r:[180,0,0]},b])).pireAngle;
proche(bascule.angleDeg,180);
proche(bascule.inclinaisonDeg,180);
proche(bascule.erreurTorsionDeg,0);
const compose=mesure({fps:1},scene([{...a,r:[60,0,45]},b])).pireAngle;
proche(compose.inclinaisonDeg,60);
proche(compose.erreurTorsionDeg,45);
proche(compose.angleDeg,360/Math.PI*Math.acos(Math.cos(Math.PI/6)*Math.cos(Math.PI/8)));

const cle=(t,z,r)=>({t,p:[0,0,z],r:[0,0,r],s:[1,1,1]});
const animee=scene([a,{...b,cles:[cle(0,0,0),cle(.5,7,30),cle(1,0,0)]}]);
const copie=structuredClone(animee);
const anime=mesure({fps:1},animee);
proche(anime.pireDerive.temps,.5);
proche(anime.pireAngle.temps,.5);
proche(anime.deriveMaxMm,7);
proche(anime.angleMaxDeg,30);
proche(anime.jeuMinMm,-7);
proche(anime.jeuMaxMm,0);
assert.throws(()=>mesure({fps:1,toleranceDeg:29},animee),/0\.5 s/);
assert.deepEqual(animee,copie);
const horsGrille=scene([a,{...b,cles:[cle(0,0,0),cle(.25,-9,0),cle(.5,0,0),cle(1,0,0)]}]);
proche(mesure({fps:1},horsGrille).pireDerive.temps,.25);
const formes=animerFormes(b,[{nom:'Lever',poids:0,indices:Uint32Array.of(0),delta:Float64Array.of(0,0,2)}],'Lever',1);
proche(mesure({fps:1},scene([a,formes])).deriveMaxMm,2);
const bary=mesure({fps:1,poids:[.5,.5,0],poidsCible:[.2,.3,.5],coin:1,coinCible:2});
proche(bary.deriveMaxMm,Math.hypot(.4,1));
assert(bary.angleMaxDeg>0);
for(const r of [{duree:undefined},{fps:0},{duree:11},{cible:1},{cible:3},{face:-1},{faceCible:.5},{coin:3},
  {poids:[0,0,0]},{toleranceDeg:null},{toleranceMm:-1},{autre:true}])assert.throws(()=>mesure(r));
const base=primitiveScene('tore',96);
assert.throws(()=>mesure({duree:10},scene([{...a,base},b])),/Budget/);
console.log('Ancrages monde, dérive, jeu signé, inclinaison, torsion, demi-tours, instants critiques et seuils vérifiés.');
