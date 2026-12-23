const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const lire=nom=>fs.readFileSync(path.join(__dirname,'..',nom));
vm.runInThisContext(lire('portable/moteur.js').toString().replace('/*WASM*/',lire('dist/galbe.wasm').toString('base64')));
for(const nom of ['scene','uv','mouvement','formes','squelette','toison'])
  vm.runInThisContext(lire('studio/'+nom+'.js').toString(),{filename:nom+'.js'});
const {base,racines}=garnirRattle(primitiveScene('plan'),null,3,7,[1,0,0],[12,.5,.1,.4,0,0,0,2,4]);
const tube=objetScene(2,'Brins',base),cotes=4,sommets=base.pos.length/3,parFibre=sommets/(racines.length/17);
const temps=Array.from({length:73},(_,k)=>1.2*k/72);
const noeuds=[0,-5,3,-2,7,-4,4,-1,8];
function preparerCas(translation){
  const angles=[],centres=[];
  const poses=temps.map((t,k)=>{
    angles[k]=[];centres[k]=[];
    return Float64Array.from(Array.from({length:racines.length/17},(_,i)=>{
      const a=angles[k][i]=.2+i*.3+Math.sin(k/5)*.8,c=Math.cos(a),s=Math.sin(a);
      const n=Math.min(7,Math.floor(k/9)),u=k/9-n;
      const hauteur=translation==='drape'?(1-u)*noeuds[n]+u*noeuds[n+1]:translation==='alternance'&&k%2?1+k/72:0;
      const centre=centres[k][i]=[racines[17*i+4]+i+.5,racines[17*i+5]-i,racines[17*i+6]+4+(i+1)*hauteur];
      return [...centre,c,0,s,0,1,0,-s,0,c];
    }).flat());
  });
  const avant=structuredClone([tube,racines,temps,poses]);
  const r=suivreToison(tube,racines,temps,poses,cotes);
  assert.deepEqual([tube,racines,temps,poses],avant);
  assert(r.objet.formes.length<=8);
  assert.deepEqual(poserPeau(r.objet,temps.at(-1)),poserPeau(r.objet,8));
  let derive=0,ecart=0;
  for(let k=0;k<temps.length;k++){
    const p=poserPeau(r.objet,temps[k]);
    for(let i=0;i<racines.length/17;i++){
      const centre=centres[k][i],s=Math.sin(angles[k][i]),c=Math.cos(angles[k][i]);
      const anneau=[0,0,0];
      for(let v=0;v<parFibre;v++){
        const j=3*(parFibre*i+v);
        const [x,y,z]=Array.from(base.pos.subarray(j,j+3),(n,d)=>n-racines[17*i+4+d]);
        const exact=[centre[0]+c*x+s*z,centre[1]+y,centre[2]+c*z-s*x];
        const erreur=Math.hypot(...exact.map((n,d)=>p[j+d]-n));
        ecart=Math.max(ecart,erreur);
        if(k===0)assert(erreur<1e-12);
        if(v<cotes)anneau.forEach((_,d)=>anneau[d]+=p[j+d]/cotes);
      }
      derive=Math.max(derive,Math.hypot(...anneau.map((n,d)=>n-centre[d])));
    }
  }
  assert(Math.abs(ecart-r.ecartMm)<1e-10);
  assert(Math.abs(derive-r.deriveMm)<1e-10);
  return r;
}
const drape=preparerCas('drape'),cles=drape.objet.mouvement.actions[0].pistes[0].cles;
assert.deepEqual(cles.map(c=>c.t),noeuds.map((_,k)=>temps[9*k]));
assert(cles.every(c=>c.mode==='lineaire'));
assert(drape.deriveMm<1e-10&&drape.ecartMm>.1);
const pivot=preparerCas('rotation');
assert(pivot.objet.formes.length===8&&pivot.deriveMm<1e-10&&pivot.ecartMm<5);
const alternance=preparerCas('alternance');
assert(alternance.deriveMm>1&&alternance.ecartMm>=alternance.deriveMm-1e-10);
console.log('Toison — huit poses, ancrages aux demi-images, rotation locale, erreur des sommets et tenue finale vérifiés.');
