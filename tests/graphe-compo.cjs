'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/graphe-compo.js','utf8'),{filename:'graphe-compo.js'});

const meta={hdr:true,largeur:3,hauteur:1,echantillons:4,transparent:false,matieres:[{objet:32},{objet:32},{objet:71}]};
const p={meta,premierHDR:Float32Array.of(0,0,0, 4,1,2, 8,4,0),
  fondHDR:Float32Array.of(1,2,4, .5,1,2, 0,0,0),couverture:Float64Array.of(0,1.5,4),
  profondeur:Float32Array.of(0,2,4),objet:Uint32Array.of(0,32,71),matiere:Uint16Array.of(0,2,3)};
const graphe=(...noeuds)=>({noeuds,sortie:noeuds.at(-1).id});
const src=type=>({type,id:'src'}),source=src('premier');
const effet=(type,options={})=>({id:'fin',type,entree:'src',...options});
const image=(...noeuds)=>composerGraphe(p,graphe(...noeuds));
const pixel=(out,i)=>[...out.slice(4*i,4*i+4)];
const avant=JSON.stringify(p);
assert.deepEqual(pixel(image(src('composee')),1),[1.125,.5,1,1]);
assert.deepEqual(pixel(image(source),1),[1,.25,.5,.375]);
assert.deepEqual(pixel(image(src('fond')),1),[.125,.25,.5,.625]);
const trans={...p,meta:{...meta,transparent:true},fondHDR:new Float32Array(9)};
assert.deepEqual(composerGraphe(trans,graphe(src('composee'))),image(source));
assert.deepEqual(composerGraphe(trans,graphe(src('fond'))),new Float32Array(12));
const bleu={id:'uni',type:'uni',rgb:[0,0,2],alpha:.5};
assert.deepEqual(pixel(image(bleu),1),[0,0,1,.5]);
assert.deepEqual(pixel(image(source,effet('exposition',{il:-1})),1),[.5,.125,.25,.375]);
assert.deepEqual(pixel(image(source,effet('balance',{gains:[.5,4,2]})),1),[.5,1,1,.375]);
const brume=image(source,effet('brume',{debut:0,fin:4,rgb:[0,1,2]}));
assert.deepEqual(pixel(brume,1),[.5,.3125,.625,.375]);
assert.deepEqual(pixel(brume,2),[0,1,2,1]);
for(const masque of [{objet:32},{matiere:2}]){
  const out=image(source,effet('isoler',masque));
  assert.deepEqual(pixel(out,1),pixel(image(source),1));
  assert.deepEqual(pixel(out,2),[0,0,0,0]);
}
const dessus={id:'fin',type:'sur',dessus:'src',dessous:'uni'};
assert.deepEqual(pixel(image(source,bleu,dessus),1),[1,.25,1.125,.6875]);
assert.deepEqual(pixel(image(source,bleu,{id:'fin',type:'melanger',a:'src',b:'uni',facteur:.25}),1),[.75,.1875,.625,.40625]);
// Références en avant, branche commune et deux références identiques.
const double=effet('exposition',{id:'double',il:1}),mix={id:'fin',type:'melanger',a:'src',b:'double',facteur:.5};
assert.deepEqual(pixel(composerGraphe(p,{sortie:'fin',noeuds:[mix,double,source]}),1),[1.5,.375,.75,.375]);
assert.deepEqual(image(source,{...mix,b:'src'}),image(source));
const lueur=effet('lueur',{rayon:1,force:1,seuil:1});
const spot={meta:{...meta,largeur:3,hauteur:3,transparent:true},premierHDR:new Float32Array(27),
  fondHDR:new Float32Array(27),couverture:new Float64Array(9),objet:new Uint32Array(9),
  matiere:new Uint16Array(9),profondeur:new Float32Array(9)};
spot.premierHDR.fill(16,12,15);spot.couverture[4]=4;
const halo=composerGraphe(spot,graphe(source,lueur));
assert.deepEqual(pixel(halo,0),[.75,.75,.75,.1875]);
assert(Math.abs(halo[4*4]-(4+1/3))<1e-6);
assert.equal(halo[4*4+3],1);
assert.deepEqual(composerGraphe(spot,graphe(source,{...lueur,force:0})),composerGraphe(spot,graphe(source)));
assert.deepEqual(composerGraphe(spot,graphe(source,{...lueur,seuil:5})),composerGraphe(spot,graphe(source)));
function verifierHalo(largeur,hauteur,vue,rayon,points,rayons=[rayon]){
  const n=largeur*hauteur;
  const scene={meta:{...meta,echantillons:1,transparent:true,largeur,hauteur,vue},
    premierHDR:new Float32Array(3*n),fondHDR:new Float32Array(3*n),couverture:new Float32Array(n),
    objet:new Uint32Array(n),matiere:new Uint16Array(n),profondeur:new Float32Array(n)};
  for(const [x,y,rgb,alpha] of points){
    const i=y*largeur+x;
    scene.premierHDR.set(rgb,3*i);
    scene.couverture[i]=alpha;
  }
  const out=composerGraphe(scene,graphe(source,{...lueur,rayon,seuil:0}));
  // Oracle 2D indépendant : parcourir les voisins présents dans la même caméra.
  const vueDe=(x,y)=>vue==='planche'?(x>=Math.floor(largeur/2)?1:0)+(y>=Math.floor(hauteur/2)?2:0):0;
  let filtre=new Float64Array(4*n);
  for(let i=0;i<n;i++){
    const rgb=scene.premierHDR.subarray(3*i,3*i+3);
    filtre.set(rgb,4*i);
    filtre[4*i+3]=rgb.some(v=>v>0)?scene.couverture[i]:0;
  }
  for(const r of rayons){
    const suivant=new Float64Array(4*n);
    for(let y=0;y<hauteur;y++)for(let x=0;x<largeur;x++){
      const i=y*largeur+x;
      let voisins=0;
      for(let v=Math.max(0,y-r);v<=Math.min(hauteur-1,y+r);v++)
        for(let u=Math.max(0,x-r);u<=Math.min(largeur-1,x+r);u++){
          if(vueDe(u,v)!==vueDe(x,y))continue;
          voisins++;
          const k=v*largeur+u;
          for(let c=0;c<4;c++)suivant[4*i+c]+=filtre[4*k+c];
        }
      for(let c=0;c<4;c++)suivant[4*i+c]/=voisins;
    }
    filtre=suivant;
  }
  for(let y=0;y<hauteur;y++)for(let x=0;x<largeur;x++){
    const i=y*largeur+x;
    for(let c=0;c<4;c++){
      const moyenne=filtre[4*i+c],alpha=scene.couverture[i];
      const attendu=c===3?alpha+(1-alpha)*moyenne:scene.premierHDR[3*i+c]+moyenne;
      assert(Math.abs(out[4*i+c]-attendu)<=1e-6*Math.abs(attendu),
        `${vue} ${largeur}×${hauteur} rayon ${rayon} à (${x},${y})[${c}] : ${out[4*i+c]} ≠ ${attendu}`);
    }
  }
  return out;
}
const blanc=(x,y,v)=>[x,y,[v,v,v],1];
const coupe=verifierHalo(32,24,'planche',1,[blanc(15,4,9)]);
assert.deepEqual(pixel(coupe,4*32+16),[0,0,0,0]);
const contraste=verifierHalo(32,24,'planche',1,[blanc(0,0,1e20),blanc(1,0,1),blanc(2,0,1)]);
assert.deepEqual(pixel(contraste,3),Array(4).fill(Math.fround(1/6)));
const points=[];
for(let y=0;y<13;y++)for(let x=0;x<17;x++)
  if((x+3*y)%4===0)points.push([x,y,[x+1,y+1,(x+y)%3===0?1e20:.25],.5]);
for(const vue of ['face','planche'])for(const [rayon,rayons] of [[1,[1]],[2,[2]],[4,[2,1,1]],[23,[8,8,7]],[64,[22,21,21]]])
  verifierHalo(17,13,vue,rayon,points,rayons);
const doux=verifierHalo(17,17,'face',3,[blanc(8,8,1)],[1,1,1]);
const intensite=(dx,dy)=>doux[4*((8+dy)*17+8+dx)];
for(let distance=1;distance<=3;distance++){
  const valeur=intensite(distance,0);
  assert(valeur>0&&valeur<intensite(distance-1,0));
  for(const [x,y] of [[-distance,0],[0,distance],[0,-distance]])
    assert(Math.abs(intensite(x,y)-valeur)<1e-7);
}
assert.equal(intensite(4,0),0);
assert.equal(JSON.stringify(p),avant);
const invalide=(...noeuds)=>assert.throws(()=>image(...noeuds),/Graphe de composition/);
for(const v of [effet('balance',{gains:[1,,1]}),effet('brume',{debut:1,fin:1,rgb:[0,0,0]}),
  effet('isoler',{matiere:0}),effet('isoler',{matiere:4}),effet('isoler',{objet:33}),effet('isoler',{objet:32,matiere:2}),
  effet('exposition',{il:Infinity}),{...lueur,rayon:.5},{...lueur,seuil:-1},{...lueur,force:17},
  {...bleu,alpha:2},{...bleu,rgb:[0,0,65505]},effet('constructor'),{...lueur,bonus:true},
  {...mix,b:'absent'},{...source,id:'9a'},{...lueur,entree:'fin'},source])invalide(source,v);
assert.throws(()=>composerGraphe(p,{noeuds:[source,{...lueur,entree:'fin'}],sortie:'src'}),/cycle/);
assert.throws(()=>composerGraphe(p,{...graphe(source),extra:0}),/Graphe/);
assert.throws(()=>composerGraphe(p,{...graphe(source),sortie:'inconnu'}),/référence/);
assert.throws(()=>composerGraphe(p,graphe(...Array.from({length:33},(_,i)=>({...bleu,id:'n'+i})))),/32/);
assert.throws(()=>composerGraphe({...p,meta:{...meta,hdr:false}},graphe(source)),/HDR/);
assert.throws(()=>composerGraphe({...p,premierHDR:new Float64Array(9)},graphe(source)),/HDR/);
assert.deepEqual(composerGraphe({meta},graphe(source,bleu,dessus),true),{noeuds:3,travail:9});
assert.deepEqual(composerGraphe({meta},{noeuds:[source,bleu,lueur],sortie:'fin'},true),{noeuds:3,travail:18});
assert.deepEqual(composerGraphe({meta},{noeuds:[source,bleu,lueur],sortie:'src'},true),{noeuds:3,travail:3});
assert.throws(()=>composerGraphe({meta},graphe(source)),/HDR/);
assert.deepEqual(composerGraphe({meta},graphe(source,{...lueur,rayon:3}),true),{noeuds:2,travail:30});
const grand={meta:{...meta,largeur:1600,hauteur:1200}};
const chaine=[source];
for(let i=0;i<10;i++)chaine.push({...lueur,id:'b'+i,entree:chaine.at(-1).id});
assert.throws(()=>composerGraphe(grand,graphe(...chaine),true),/calcul/);
const arbre=i=>i>=32?[]:i>=16?[{...bleu,id:'n'+i}]:[
  ...arbre(2*i),...arbre(2*i+1),{id:'n'+i,type:'sur',dessus:'n'+2*i,dessous:'n'+(2*i+1)}];
assert.throws(()=>composerGraphe(grand,graphe(...arbre(1)),true),/mémoire/);
const gains=[bleu];
for(let i=0;i<10;i++)gains.push(effet('exposition',{id:'x'+i,il:16,entree:gains.at(-1).id}));
assert.throws(()=>image(...gains),/Float32/);
console.log('Graphe HDR : 11 types, DAG, alpha, halo, précontrôle et budgets vérifiés.');
