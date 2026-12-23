'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['lumiere','composition'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});
const p={
  meta:{largeur:4,hauteur:1,vue:'iso',temps:0,echantillons:4,transparent:false,galbeScene:11,revision:0,
    matieres:[{objet:1e9,nom:'Pièce',indice:0,matiere:'Cuivre'},{objet:1e9,nom:'Pièce',indice:1,matiere:'Or'}]},
  premier:Float64Array.of(0,0,0, 1,0,0, .4,.4,.4, 1,0,0),
  fond:Float64Array.of(0,0,4, 0,0,3, 0,0,0, 0,0,3),
  profondeur:Float32Array.of(0,20,10,0),
  normale:Float32Array.of(0,0,0, -1,0,0, 0,0,1, 0,0,0),
  objet:Uint32Array.of(0,1e9,1e9,0),matiere:Uint16Array.of(0,2,1,0),couverture:Uint8Array.of(0,1,4,1)
};
const img=options=>composerPasses(p,options);
const pixel=(out,i)=>[...out.slice(4*i,4*i+4)];
const gris=(out,i)=>{const [r,g,b,a]=pixel(out,i);assert.equal(r,g);assert.equal(r,b);assert.equal(a,255);return r;};
const canaux=(out,canal)=>[...out].filter((_,i)=>i%4===canal);
const avant=JSON.stringify(p);
assert(img() instanceof Uint8ClampedArray);
assert.deepEqual(pixel(img(),0),[0,0,255,255]);
assert.deepEqual(pixel(img(),1),[137,0,224,255]);
assert.deepEqual(pixel(img({passe:'premier'}),1),[255,0,0,64]);
assert.deepEqual(pixel(img({passe:'premier'}),0),[0,0,0,0]);
assert.deepEqual(pixel(img({passe:'fond'}),1),[0,0,255,191]);
assert.deepEqual(pixel(img({passe:'fond'}),2),[0,0,0,0]);
assert.deepEqual(canaux(img({passe:'alpha'}),0),[0,64,255,64]);
assert.deepEqual(canaux(img({passe:'alpha'}),3),[255,255,255,255]);

const transparent={...p,meta:{...p.meta,transparent:true},fond:new Float64Array(12)};
assert.deepEqual(composerPasses(transparent),img({passe:'premier'}));
assert.deepEqual(composerPasses(transparent,{passe:'fond'}),new Uint8ClampedArray(16));
assert.deepEqual(composerPasses(transparent,{passe:'fond',fond:[0,0,255]}),img({passe:'fond'}));
assert.deepEqual(composerPasses(transparent,{fond:[0,0,255]}),img());
assert.deepEqual(pixel(img({passe:'fond',fond:[30,90,120]}),1),[30,90,120,191]);
assert.deepEqual(pixel(img({passe:'premier',brume:{debut:10,fin:20,rgb:[5,75,31]}}),1),[5,75,31,64]);
assert.deepEqual(pixel(img({brume:{debut:0,fin:10,rgb:[0,255,0]}}),3),pixel(img(),3));
assert.deepEqual(pixel(img({exposition:1,balance:[1,0,.5]}),2).slice(1),[0,pixel(img(),2)[2],255]);
assert(pixel(img({exposition:1}),2)[0]>pixel(img(),2)[0]);
assert.equal(gris(img({passe:'profondeur'}),2),255);
assert.equal(gris(img({passe:'profondeur'}),1),0);
assert.equal(gris(img({passe:'profondeur'}),0),0);
assert.equal(gris(img({passe:'profondeur',proche:0,loin:40}),1),128);
assert.equal(gris(img({passe:'profondeur',proche:0}),2),128);
assert.equal(gris(img({passe:'profondeur',loin:30}),1),128);
assert.deepEqual(pixel(img({passe:'normale'}),0),[0,0,0,255]);
assert.deepEqual(pixel(img({passe:'normale'}),1),[0,128,128,255]);
for(const [passe,id,attendu] of [['objet',1e9,[0,255,255,0]],['matiere',2,[0,255,0,0]],['objet',0,[255,0,0,255]]])
  assert.deepEqual(canaux(img({passe,id}),0),attendu);
assert.deepEqual(pixel(img({passe:'objet'}),1),pixel(img({passe:'objet'}),2));
assert.notDeepEqual(pixel(img({passe:'matiere'}),1),pixel(img({passe:'matiere'}),2));
assert.deepEqual(pixel(img({passe:'matiere'}),3),[0,0,0,255]);
assert.equal(JSON.stringify(p),avant);

for(const options of [null,[],{passe:1},{passe:'inconnue'},{passe:'constructor'},{extra:1},
  {exposition:null},{exposition:7},{exposition:-7},{balance:[1,2,null]},{balance:[1,,1]},{balance:[1,1,5]},
  {fond:[0,.5,255]},{fond:[-1,0,0]},{passe:'alpha',exposition:0},{passe:'premier',fond:[1,1,1]},
  {brume:null},{brume:{debut:0,fin:1,rgb:[1,1,1],autre:1}},{brume:{debut:0,fin:0,rgb:[1,1,1]}},
  {brume:{debut:-1,fin:2,rgb:[1,1,1]}},{brume:{debut:1,fin:2,rgb:[1,1,256]}},
  {passe:'fond',brume:{debut:0,fin:1,rgb:[1,1,1]}},{passe:'normale',id:1},
  {passe:'profondeur',proche:Infinity},{passe:'profondeur',proche:2,loin:2},
  {passe:'objet',id:1e9+1},{passe:'matiere',id:.5},{passe:'matiere',id:65536}
])assert.throws(()=>img(options),/Composition/);

// Chaque cadrage de la planche recommence le tramage à son origine, même aux dimensions impaires.
function aplat(largeur,hauteur,vue,echantillons){
  const n=largeur*hauteur;
  return composerPasses({...p,meta:{...p.meta,vue,largeur,hauteur,echantillons},
    premier:new Float64Array(n*3).fill(.18*echantillons),fond:new Float64Array(n*3),couverture:new Uint8Array(n).fill(echantillons)});
}
// Un triangle derrière la caméra laisse partout le ciel linéaire connu à 0,18.
const horsChamp={pos:[0,0,3,1,0,3,0,1,3],faces:[0,1,2],norm:[0,0,1,0,0,1,0,0,1],mid:[.5,.5,3],size:[1,1,0]};
const ciel={environnement:{rgb:[255,255,255],intensite:.18,sol:false}};
for(const N of [1,4,12]){
  const largeur=11,hauteur=9,planche=aplat(largeur,hauteur,'planche',N);
  assert(new Set(canaux(planche,0)).size>1);
  for(const [x0,w] of [[0,5],[5,6]])for(const [y0,h] of [[0,4],[4,5]]){
    const seule=aplat(w,h,'iso',N);
    const cam={w,h,rayon:(x,y)=>({origine:[x,y,1],direction:[0,0,-1]})};
    assert.deepEqual(seule,creerRendu(horsChamp,cam,{plateau:ciel,samples:N})(0,h));
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)
      assert.deepEqual(pixel(planche,(y+y0)*largeur+x+x0),pixel(seule,y*w+x));
  }
}
console.log('Composition des huit passes, étalonnage, alpha droit et tramage local vérifiés.');
