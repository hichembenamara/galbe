'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=['camera','traits'].map(n=>fs.readFileSync(__dirname+'/../studio/'+n+'.js','utf8')).join('\n');
const {projection,cameraPerspective,tracerTraits}=vm.runInNewContext(source+'\n;({projection,cameraPerspective,tracerTraits})');
const w=64,h=48,ortho=projection(w,h,{az:0,el:0,zoom:1,pan:[0,0]},[0,0,0],48);
const camera=cameraPerspective(w,h,{nom:'Face',position:[0,-10,0],cible:[0,0,0],focale:32,capteur:32,roulis:0});
const trait={rgb:[255,60,30],largeur:2,points:[[.25,.5],[.75,.5]]};
function rendre(traits=[trait],t=0,cam=ortho,repere){
  const pixels=new Uint8ClampedArray(4*w*h);
  let cout;
  const rapports=tracerTraits(pixels,cam,traits,t,repere,n=>{
    assert.equal(cout,undefined);
    assert(pixels.every(v=>v===0));
    assert(Number.isSafeInteger(n)&&n>=0);cout=n;
  });
  assert.notEqual(cout,undefined);
  return {pixels,rapports,cout,alpha:(x,y)=>pixels[4*(y*w+x)+3]};
}
const plein=rendre();
assert.equal(plein.alpha(32,23),255);
assert(plein.cout>0&&plein.cout<=2*w*h);
assert.deepEqual(rendre().pixels,plein.pixels);
const point=rendre([{...trait,points:[[.5,.5]],largeur:3}]);
assert.equal(point.alpha(32,23),255);
assert(point.alpha(33,24)>0&&point.alpha(33,24)<255);
assert.equal(point.alpha(34,24),0);
assert.deepEqual([...point.pixels.slice(4*(24*w+33),4*(24*w+33)+3)],trait.rgb);
const boucle={...trait,opacite:.5,points:[[.25,.25],[.75,.25],[.75,.75]]};
const ouvert=rendre([boucle]),ferme=rendre([{...boucle,ferme:true}]);
assert.equal(ouvert.alpha(32,24),0);
assert(ferme.alpha(32,24)>0);
assert.equal(ouvert.alpha(47,12),128);
const seconde=rendre([boucle,boucle]);
assert(seconde.alpha(47,12)>128);
const anime={...trait,points:[[.25,.5],[.375,.5],[.75,.5]],debut:1,fin:4,revelation:2};
for(const t of [0,1,4,10]){
  const resultat=rendre([anime],t);
  assert.equal(resultat.cout,0);
  assert.equal(resultat.rapports[0].points[2].x,48);
}
const demi=rendre([anime],2);
assert(demi.alpha(31,24)>0);
assert.equal(demi.alpha(35,24),0);
assert.deepEqual(rendre([anime],3).pixels,plein.pixels);
const ancre={objet:7,sommet:3};
const epingle={...trait,points:[ancre]};
for(const x of [0,1]){
  const ancree=rendre([epingle],x,camera,(id,i)=>{assert.equal(id,7);assert.equal(i,3);return [x,0,0]});
  assert.deepEqual(ancree.pixels,rendre([{...trait,points:[[x,0,0]]}],x,camera).pixels);
  assert.equal(ancree.rapports[0].points[0].x,w/2+w*x/10);
}
for(const y of [-10,-11]){
  const coupe=rendre([{...trait,points:[[.25,.5],[0,y,0],[.75,.5]]}],0,camera);
  const p=coupe.rapports[0].points[1];
  assert.equal(p.x,null);assert.equal(p.y,null);assert.equal(p.visible,false);assert.equal(p.dansCadre,false);
  assert.equal(coupe.alpha(32,24),0);
}
const arriere=rendre([{...trait,points:[[0,9,0]]}]);
assert(arriere.rapports[0].points[0].visible&&arriere.alpha(31,23)>0);
const traverse=rendre([{...trait,points:[[-100,0,0],[100,0,0]]}]);
assert(traverse.rapports[0].points.every(p=>p.visible&&!p.dansCadre));
assert.equal(traverse.alpha(32,24),255);
assert.equal(rendre([{...trait,points:[[-100,0,0]]}]).cout,0);
const pixels=new Uint8ClampedArray(4*w*h);
assert.throws(()=>tracerTraits(pixels,ortho,[trait],0,null,()=>{throw Error('budget dépassé')}),/budget/);
assert(pixels.every(v=>v===0));
for(const mauvais of [
  {points:[]},{points:[[-.1,0]]},{points:[[0,0,NaN]]},{points:[{...ancre,sommet:-1}]},
  {points:[{...ancre,sub:1}]},{largeur:0},{opacite:null},{fin:0},{fin:Infinity},{revelation:-1},
  {rgb:[255,0,256]},{rgb:[.5,0,0]},{ferme:1},{couleur:'red'}
])assert.throws(()=>rendre([trait,{...trait,...mauvais}]));
assert.throws(()=>rendre([epingle],0,ortho,()=>undefined),/repère/);
assert.throws(()=>rendre(Array(33).fill(trait)),/32/);
assert.throws(()=>rendre([trait,{...trait,points:Array(255).fill([0,0])}]),/256/);
console.log('Traits écran, monde, sommets, révélation, alpha, projection et budget OK');
