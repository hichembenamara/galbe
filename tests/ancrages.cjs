const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const lire=nom=>fs.readFileSync(__dirname+'/../'+nom);
vm.runInThisContext(lire('portable/moteur.js').toString().replace('/*WASM*/',lire('dist/galbe.wasm').toString('base64')));
for(const nom of ['scene','mouvement','ossements','squelette','semis','ancrages'])
  vm.runInThisContext(lire('studio/'+nom+'.js').toString(),{filename:nom+'.js'});

const proche=(a,b)=>assert(Math.abs(a-b)<1e-8,`${a} au lieu de ${b}`);
const vecteur=(a,b)=>{assert.equal(a.length,b.length);b.forEach((v,i)=>proche(a[i],v))};
const rad=Math.PI/180,identite=[1,0,0,0,1,0,0,0,1];
const base={pos:Float64Array.of(0,0,0,2,0,0,0,2,0),faces:Uint32Array.of(0,1,2)};
const support={id:1,base,cles:[],pile:[],p:[200,150,-30],r:[3,100,6],s:[2,1,5]};
const modele={id:2,pile:[],cles:[],base},options={nom:'Brin',rotation:0,echelle:2,variation:0,decalage:3};
const racine=Float64Array.of(0,.25,.25,.5,.5,1,0,0,0,1,1,0,0,1,.5,.5,0);
const copies=semerInstances(modele,support,racine,options),temps=[0,.5,1];
const foisDeux=Float64Array.from([...racine,...racine]),statiques=echantillonnerAncrages(support,foisDeux,temps);
for(const trame of statiques)vecteur(trame,[.5,1,0,...identite,.5,1,0,...identite]);

const forme={nom:'Glisser',poids:0,indices:Uint32Array.of(2),delta:Float64Array.of(4,-2,4)};
const action={nom:'Glisser',duree:1,pistes:[{canal:'forme.0',cles:[{t:0,v:0},{t:1,v:1}]}]};
const anime={...support,formes:[forme],mouvement:{actions:[action],bandes:[{action:action.nom,debut:0,duree:1}],pilotes:[]}};
const entrees=[anime,racine,copies,temps],avant=structuredClone(entrees);
const poses=echantillonnerAncrages(anime,racine,temps);
for(const [i,t] of temps.entries()){
  const angle=Math.atan2(4*t,2*(1-t)),c=Math.cos(angle),s=Math.sin(angle);
  vecteur(poses[i],[.5+2*t,1-t,2*t,1,0,0,0,c,-s,0,s,c]);
}
const tramesAvant=structuredClone(poses);
const {objets:[instance],deriveMm,angleDeg}=suivreInstances(copies,racine,temps,poses);
assert.deepEqual(entrees,avant);assert.deepEqual(tramesAvant,poses);
assert.equal(instance.base,modele.base);assert.equal(instance.parent,support.id);assert.deepEqual(instance.s,[2,2,2]);
const angle=Math.atan2(2,1);
proche(angleDeg,angle/rad-45);
proche(deriveMm,3*Math.hypot(Math.sin(angle)-.5,Math.cos(angle)-.5));
for(const [t,p,r] of [[0,[.5,1,3],[0,0,0]],[.5,[1.5,-1,2.5],[45,0,0]],[1,[2.5,-3,2],[90,0,0]],[10,[2.5,-3,2],[90,0,0]]]){
  const pose=evaluerCanaux(instance,t);vecteur(pose.p,p);vecteur(pose.r,r);
}

function animerOs(r0,r1){
  const os={tete:[0,0,0],queue:[0,0,1],rayon:1,parent:-1,cles:[{t:0,r:r0},{t:1,r:r1}]};
  return {...support,squelette:{os:[os],ik:[],exposant:6,indices:new Uint8Array(12),poids:Float32Array.of(1,0,0,0,1,0,0,0,1,0,0,0)}};
}
const grille=Array.from({length:9},(_,i)=>i/8);
for(const signe of [-1,1]){
  const os=animerOs([20,signe*60,35],[20,signe*120,35]);
  const trames=echantillonnerAncrages(os,racine,grille);
  const suivi=suivreInstances(copies,racine,grille,trames);
  proche(suivi.angleDeg,0);
  for(const t of grille)vecteur(evaluerCanaux(suivi.objets[0],t).r,[20,signe*(60+60*t),35]);
}
const os=animerOs([0,0,170],[0,0,440]);
const inclinee=racine.slice();inclinee.set([0,-Math.sin(37*rad),Math.cos(37*rad)],7);
const tourne=semerInstances(modele,support,inclinee,options);
const tour=suivreInstances(tourne,inclinee,temps,echantillonnerAncrages(os,inclinee,temps));
proche(tour.angleDeg,0);
for(const t of temps)vecteur(evaluerCanaux(tour.objets[0],t).r,[37,0,170+t*270]);
const autre={...os,base:{...base,pos:Float64Array.of(0,0,0,0,2,0,0,0,2)}};
const autreRacine=racine.slice();autreRacine.set([0,.5,1],4);
const obliques=echantillonnerAncrages(autre,autreRacine,temps);
for(const [i,t] of temps.entries()){
  const a=(170+t*270)*rad,c=Math.cos(a),s=Math.sin(a);
  vecteur(obliques[i],[-.5*s,.5*c,1,c,-s,0,s,c,0,0,0,1]);
}

const replie={...anime,formes:[{...forme,delta:Float64Array.of(0,-4,0)}]};
assert.throws(()=>echantillonnerAncrages(replie,racine,temps),/triangle aplati/);
assert.throws(()=>echantillonnerAncrages({...support,base:{...base,faces:Uint32Array.of(0,1,0)}},racine,temps),/triangle aplati/);
const mauvaise=racine.slice();mauvaise[0]=1;
assert.throws(()=>echantillonnerAncrages(support,mauvaise,temps),/face/);
mauvaise[0]=0;mauvaise[1]=NaN;
assert.throws(()=>echantillonnerAncrages(support,mauvaise,temps),/poids/);
assert.throws(()=>suivreInstances(copies,racine,temps,poses.slice(1)),/trames/);
console.log('Ancrages OK — repos, forme et décalage, deux pôles, tour de 270°, tenue V10, milieux et triangles aplatis.');
