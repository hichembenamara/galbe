const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const lire=nom=>fs.readFileSync(path.join(__dirname,'..',nom));
vm.runInThisContext(lire('portable/moteur.js').toString().replace('/*WASM*/',lire('dist/galbe.wasm').toString('base64')));
for(const nom of ['scene','uv','mouvement','formes','squelette','tissu'])
  vm.runInThisContext(lire('studio/'+nom+'.js').toString(),{filename:nom+'.js'});
const base=projeterUV(fabriquer('@ grille 13 11 96 80',36),'xy');
const cible=objetScene(1,'Drap',base),autre={...cible,id:2};
const scene={objets:[cible,autre]},ancien=structuredClone(scene);
const q={action:'tissu',objet:1,epingles:[0,12],obstacles:[{centre:[0,6,-23],rayon:18}],sol:-46,iterations:16,
  gravite:[0,0,-580],vent:[44,14,0],duree:1.2,poses:8};
function simuler(options={},s=scene){
  let budget=0;
  return tissuScene(s,{...q,...options},n=>{if((budget+=n)>8e6)throw Error('budget')});
}
const resultat=simuler(),o=resultat.objets[0],r=resultat.rapport;
assert.equal(resultat.objets[1],autre);assert.equal(o.base,cible.base);assert.equal(o.base.uv,cible.base.uv);
assert.deepEqual(scene,ancien);assert.deepEqual(resultat,simuler());
assert.equal(r.sommets,143);assert.equal(r.aretes,382);assert.equal(r.echantillons,17);
assert.equal(r.erreurEpinglesMm,0);assert(r.etirementMax<.05);assert(r.penetrationMaxMm<.5);
assert(r.deplacementMaxMm>30);assert.equal(o.formes.length,8);
assert(o.mouvement.actions[0].pistes.every(p=>p.cles.every(c=>c.mode==='lineaire')));
assert.deepEqual(poserPeau(o,0),cible.base.pos);
let milieuMax=0,posesMax=0,solAtteint=false,sphereAtteinte=false;
for(let k=0;k<17;k++){
  const t=k*q.duree/16,p=poserPeau(o,t),w=evaluerCanaux(o,t).formes;
  assert(w.filter(x=>x>1e-10).length<=2);
  for(const i of q.epingles)assert.deepEqual(cible.base.pos.slice(3*i,3*i+3),p.slice(3*i,3*i+3));
  for(let i=0;i<p.length;i+=3){
    const [x,y,z]=q.obstacles[0].centre;
    const profondeur=18-Math.hypot(p[i]-x,p[i+1]-y,p[i+2]-z);
    const pen=Math.max(0,q.sol-p[i+2],profondeur);
    if(k%2)milieuMax=Math.max(pen,milieuMax);
    else{
      posesMax=Math.max(pen,posesMax);
      if(Math.abs(profondeur)<1e-7)sphereAtteinte=true;
      if(Math.abs(p[i+2]-q.sol)<1e-7)solAtteint=true;
    }
  }
}
assert(sphereAtteinte&&solAtteint);assert(posesMax<1e-8);assert(milieuMax>posesMax+1e-4);
assert(Math.abs(r.penetrationMaxMm-milieuMax)<1e-9);
assert.deepEqual(poserPeau(o,q.duree),poserPeau(o,2));
assert.notDeepEqual(o.formes.at(-1).delta,simuler({vent:[0,0,0]}).objets[0].formes.at(-1).delta);
const petit=objetScene(1,'Petit',fabriquer('@ grille 2 2 2 2',36));
const billes=[[-1,-1],[1,-1],[-1,1],[1,1]].map(([x,y])=>({centre:[x,y,-3],rayon:.5}));
const choc=simuler({epingles:[],sol:null,vent:[0,0,0],gravite:[0,0,-1e5],duree:.008,poses:1,obstacles:billes},{objets:[petit]});
const arrete=poserPeau(choc.objets[0],.008);
for(let i=2;i<arrete.length;i+=3)assert(Math.abs(arrete[i]+2.5)<1e-10);
const calme=simuler({vent:[0,0,0],gravite:[0,0,0],poses:1});
assert(calme.rapport.deplacementMaxMm<1e-12);
assert.deepEqual(simuler({obstacles:[{type:'sphere',...q.obstacles[0]}]}),resultat);
for(const options of [{objet:'1'},{epingles:[1,1]},{epingles:[143]},{epingles:[,1]},{poses:9},{duree:0},
    {iterations:0},{vent:[Infinity,1,1]},{gravite:[0,,0]},{sol:1},{obstacles:[{type:'cube',centre:[0,0,0],rayon:1}]},
    {obstacles:[{centre:[0,0,0],rayon:100}]},{obstacles:[{centre:[0,0,0],rayon:-1}]},{inconnu:true}])
  assert.throws(()=>simuler(options),/Tissu/);
for(const incompatible of [{cles:[{}]},{mouvement:{}},{formes:[]},{squelette:{}},{generateur:{}},{pile:[{}]}])
  assert.throws(()=>simuler({},{objets:[{...cible,...incompatible}]}),/détacher/);
assert.throws(()=>simuler({}, {objets:[cible,{...autre,generateur:{ids:[1,2]}}]}),/détacher/);
const aplati={...cible,base:{...base,pos:base.pos.map((v,i)=>i%3===0?v:0)}};
assert.throws(()=>simuler({},{objets:[aplati]}),/dégénéré/);
assert.throws(()=>simuler({duree:10,iterations:32}),/budget/);
assert.deepEqual(scene,ancien);
console.log('Drap triangulé Rattle, vent, épingles, contacts sol/sphère, déterminisme et relecture V10 aux clés et milieux OK.');
