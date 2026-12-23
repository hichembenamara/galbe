const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['rendu','texture','pigment'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});

const o={id:1,base:{faces:Uint32Array.of(0,1,2),uv:Float32Array.of(0,0,1,0,0,1)},damier:true};
const noir=[0,0,0],blanc=[255,255,255],rouge=[255,0,0];
const cible={canal:'couleur'},creation={largeur:4,hauteur:2,rgb:noir};
const disque={centre:[.125,.75],rayon:.02,durete:1,force:1,rgb:rouge};
const etape={action:'peindre',objet:1,cible,creation,touches:[disque],attendu:1};
const peindre=(et=e=>e,objet=o)=>peindreTexture(objet,et(etape),()=>{});
const fait=peindre(),image=fait.objet.texture;
assert.deepEqual(fait.rapport,{canal:'couleur',touches:1,texels:1,modifies:1,largeur:4,hauteur:2});
assert.equal(fait.objet.base,o.base);assert.equal(fait.objet.damier,false);assert.equal(o.damier,true);
assert.equal(o.texture,undefined);assert.deepEqual(peindre(),fait);
assert.deepEqual([...image.pixels],[...rouge,...Array(21).fill(0)]);
assert.deepEqual(echantillonnerTexture(image,.125,.75,[]),rouge);
assert.deepEqual(echantillonnerTexture(image,.125,.25,[]),noir);

const autre={...fait.objet,id:2},touche={...disque,centre:[.875,.25],rgb:blanc};
const original=image.pixels.slice();
const suite={...etape,creation:undefined,touches:[touche,touche],attendu:1};
const peint=peindre(()=>suite,fait.objet);
assert.equal(autre.texture,image);assert.deepEqual(image.pixels,original);
assert.equal(peint.rapport.modifies,1);assert.equal(peint.rapport.touches,2);
assert.notEqual(peint.objet.texture.pixels,image.pixels);
assert.deepEqual([...peint.objet.texture.pixels.slice(-3)],blanc);
const retour=peindre(()=>({...suite,touches:[touche,{...touche,rgb:noir}]}),fait.objet);
assert.equal(retour.rapport.modifies,0);assert.equal(retour.objet.texture,image);

const bord={...disque,centre:[0,1],rayon:.3};
const empreinte=(centre,repetition,rayon=.3)=>peindre(e=>({...e,repetition,touches:[{...bord,centre,rayon}],attendu:undefined}));
assert.equal(empreinte(bord.centre,false).rapport.texels,1);
const couture=empreinte(bord.centre,true);
assert.equal(couture.rapport.texels,4);
assert.deepEqual(empreinte([-2,3],true),couture);
assert.equal(empreinte([-2,3],false).rapport.texels,0);
assert.equal(empreinte([1.5,-1.5],true,1000).rapport.texels,8);
assert.equal(peindre(e=>({...e,touches:[{...disque,force:0}],attendu:0})).rapport.texels,0);

const gradient={type:'lineaire',de:[.125,.75],vers:[.875,.75],couleurs:[noir,blanc],force:1};
function carte(canal,touches,largeur=4,hauteur=2){
  return peindre(e=>({...e,cible:{canal},touches,creation:{...creation,largeur,hauteur},attendu:undefined}));
}
const brut=carte('rugosite',[gradient]);
assert.deepEqual([...brut.objet.carteRugosite.pixels],Array(2).fill([0,85,170,255].flatMap(n=>[n,n,n])).flat());
assert.equal(brut.rapport.texels,8);assert.equal(brut.rapport.modifies,6);
assert.equal(brut.objet.texture,undefined);
const normal=carte('normale',[{...gradient,type:'radial',vers:[.625,.75],couleurs:[noir,[0,100,200]]}]);
assert.deepEqual([...normal.objet.carteNormale.pixels.slice(0,12)],[0,0,0,0,50,100,0,100,200,0,100,200]);
assert.deepEqual([...normal.objet.carteNormale.pixels.slice(12,15)],[0,100,200]);
const demi={...disque,centre:[.5,.5],rgb:blanc,force:.5};
assert.deepEqual([...carte('couleur',[demi],1,1).objet.texture.pixels],[188,188,188]);
assert.deepEqual([...carte('normale',[demi],1,1).objet.carteNormale.pixels],[128,128,128]);
assert.deepEqual([...carte('couleur',[{...gradient,de:[0,0],vers:[1,0]}],1,1).objet.texture.pixels],[188,188,188]);
const doux={...demi,force:1,durete:0,rayon:.5};
assert.deepEqual([...carte('rugosite',[doux],4,1).objet.carteRugosite.pixels].filter((_,i)=>i%3===0),[64,191,191,64]);
const ferme=carte('rugosite',[{...doux,durete:.5}],4,1);
assert.deepEqual([...ferme.objet.carteRugosite.pixels].filter((_,i)=>i%3===0),[128,255,255,128]);

for(const mauvaise of [
  {action:'poser'},{objet:2},{objet:'1'},{extra:true},{repetition:1},{cible:null},{cible:{canal:'alpha'}},
  {cible:{canal:'constructor'}},{cible:{canal:'couleur',id:1}},{creation:null},{creation:undefined},
  {creation:{...creation,largeur:2049}},{creation:{...creation,hauteur:1.5}},{creation:{...creation,rgb:[0,0,-1]}},
  {creation:{...creation,pixels:[]}},{attendu:-1},{attendu:2},{attendu:.5},{touches:[]},{touches:null},
  ...[null,{},[],{...disque,force:-1},{...disque,force:1.1},{...disque,durete:NaN},{...disque,rayon:0},
    {...disque,rayon:Infinity},{...disque,centre:[1025,0]},{...disque,centre:[0,'1']},{...disque,rgb:Array(3)},
    {...disque,de:[0,0]},{...gradient,type:'inconnu'},{...gradient,vers:gradient.de},{...gradient,centre:[0,0]},
    {...gradient,couleurs:Array(2)},{...gradient,couleurs:[noir,[0,0,256]]}].map(t=>({touches:[t]}))
])assert.throws(()=>peindre(e=>({...e,...mauvaise})));
assert.throws(()=>peindre(e=>e,fait.objet),/existe déjà/);
assert.throws(()=>peindre(e=>e,{...o,base:{...o.base,uv:undefined}}),/UV/);
assert.throws(()=>peindre(e=>e,{...o,base:{...o.base,uv:new Float32Array(2)}}),/UV/);
assert.throws(()=>peindre(()=>suite,{...o,texture:{...image,pixels:new Uint8Array(1)}}),/pixels/);
const borne=peindre(e=>({...e,creation:{...creation,largeur:2048,hauteur:1},touches:[{...disque,force:0}],attendu:0}));
assert.equal(borne.objet.texture.pixels.length,6144);
let cout=0;
assert.throws(()=>peindreTexture(fait.objet,{...suite,touches:[gradient]},n=>{
  assert(Number.isSafeInteger(n)&&n>=0);cout+=n;if(n===8)throw Error('budget atteint');
}),/budget atteint/);
assert(cout>=8);assert.deepEqual(image.pixels,original);
console.log('Peinture UV : empreintes, répétition, dégradés, canaux, copie et budget OK.');
