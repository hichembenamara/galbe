const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const contexte=vm.createContext({});
for(const nom of ['camera','plateau','calage']){
  const fichier=path.join(__dirname,'../studio',nom+'.js');
  vm.runInContext(fs.readFileSync(fichier,'utf8'),contexte,{filename:fichier});
}
const {cameraPerspective,calerCamera}=contexte;
const recette=require('../examples/Optique.json');
const camera=recette.etapes.find(e=>e.action==='plateau').plateau.camera;
const cible={...camera,position:[172,-125,102],cible:[3,-1,35],roulis:2};
const angle=82*Math.PI/180;
// Sommets de révolution du fût, de la baïonnette et de la bague de diaphragme.
const ancres=[[30,32], [21.5,-43], [26.4,-31]].flatMap(([rayon,z])=>
  [0,Math.PI/2,Math.PI,3*Math.PI/2].map(a=>{
    const x=rayon*Math.cos(a);
    return [Math.cos(angle)*x+Math.sin(angle)*z,rayon*Math.sin(a),31-Math.sin(angle)*x+Math.cos(angle)*z];
  }));
const vue=cameraPerspective(640,480,cible);
const points=ancres.map(monde=>({monde,ecran:vue.projeter(monde).slice(0,2)}));
const requete={action:'calerCamera',largeur:640,points};
const initiale=JSON.stringify(camera),distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
let cout=0;
const exact=calerCamera(camera,requete,n=>{assert.equal(n,ancres.length);cout+=n});
assert(cout>=ancres.length&&cout<=51*ancres.length);
assert.equal(JSON.stringify(camera),initiale);
assert(exact.rapport.iterations>0&&exact.rapport.iterations<=50);
assert(exact.rapport.maxPx<1e-6&&exact.rapport.points===ancres.length);
assert(distance(exact.camera.position,cible.position)<1e-5);
assert(Math.abs(exact.camera.roulis-cible.roulis)<1e-6);
assert(Math.abs(distance(exact.camera.position,exact.camera.cible)-distance(camera.position,camera.cible))<1e-9);
for(const cle of ['nom','focale','capteur'])assert.equal(exact.camera[cle],camera[cle]);
const bruites=points.map(({monde,ecran},i)=>({monde,ecran:ecran.map((v,j)=>v+.15*Math.sin(3*i+j))}));
const bruit=calerCamera(camera,{...requete,points:bruites,maxPx:.5});
const reproj=cameraPerspective(640,480,bruit.camera);
const erreurs=bruites.map(p=>distance(p.ecran,reproj.projeter(p.monde)));
assert(Math.abs(Math.max(...erreurs)-bruit.rapport.maxPx)<1e-9);
assert(Math.abs(Math.sqrt(erreurs.reduce((s,v)=>s+v*v,0)/erreurs.length)-bruit.rapport.rmsPx)<1e-9);
assert(bruit.rapport.maxPx<.5&&bruit.rapport.rmsPx>.01);
assert.throws(()=>calerCamera(camera,{...requete,points:bruites,maxPx:.001}),/seuil/);
const droite=points.map((p,i)=>({...p,monde:[i,2*i,3*i+4]}));
assert.throws(()=>calerCamera(camera,{...requete,points:droite}),/dégénéré/);
const derriere=camera.position.map((v,i)=>v+v-camera.cible[i]);
assert.throws(()=>calerCamera(camera,{...requete,points:[{...points[0],monde:derriere},...points.slice(1)]}),/derrière/);
assert.throws(()=>calerCamera(camera,{...requete,points:points.slice(0,5)}),/6 à 128/);
assert.throws(()=>calerCamera(camera,{...requete,points:[{...points[0],indice:1},...points.slice(1)]}),/correspondances/);
assert.throws(()=>calerCamera(camera,{...requete,extra:0}),/invalide/);
assert.throws(()=>calerCamera(camera,requete,()=>{throw Error('budget épuisé')}),/budget épuisé/);
console.log('Calage Optique OK — '+ancres.length+' repères, '+exact.rapport.iterations+' itérations, RMS bruitée '+bruit.rapport.rmsPx.toFixed(3)+' px, maximum '+bruit.rapport.maxPx.toFixed(3)+' px.');
