'use strict';
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const assert=require('node:assert/strict'),{execFileSync}=require('node:child_process');
const racine=path.join(__dirname,'..'),lire=f=>fs.readFileSync(path.join(racine,f),'utf8');
const {creerPasses,lirePasses}=vm.runInNewContext(lire('studio/passes.cjs')+'\n;({creerPasses,lirePasses})',
  {fs,Buffer,TextDecoder,crc32:require('node:zlib').crc32,Float64Array,Float32Array,Uint32Array,Uint16Array,Uint8Array});
for(const f of ['rendu','camera','lumiere','graphe-compo'])vm.runInThisContext(lire('studio/'+f+'.js'));
const wasm=fs.readFileSync(path.join(racine,'dist/galbe.wasm'));
vm.runInThisContext(lire('portable/moteur.js').replace('/*WASM*/',wasm.toString('base64')));
const graphe={noeuds:[{id:'src',type:'composee'},{id:'out',type:'debruiter',entree:'src',seuilMm:2}],sortie:'out'};
function dalle(N,cache=false,bande=48){
  const pos=[],faces=[],palette=[],indices=[];
  function carre(x,z,r,emission){
    const j=pos.length/3,id=palette.length+1;
    pos.push(x-r,-r,z,x+r,-r,z,x+r,r,z,x-r,r,z);
    faces.push(j,j+1,j+2,j,j+2,j+3);indices.push(id-1,id-1);
    palette.push({id,nom:'Plan '+id,rgb:[255,255,255],metal:0,rough:.7,emission});
  }
  carre(0,0,10);carre(5,5,1,[64,0,0]);if(cache)carre(5,4.99999,1.1);
  const mesh={...preparer(new Float64Array(pos),new Uint32Array(faces),true),palette,indices};
  const cam={w:64,h:48,rayon:(x,y)=>({origine:[(x-32)/16,(24-y)/16,9],direction:[0,0,-1]})};
  const passes=creerPasses({largeur:64,hauteur:48,vue:'dessus',temps:0,echantillons:N,transparent:false,galbeScene:17,revision:null,hdr:true,
    matieres:palette.map(m=>({objet:m.id,nom:m.nom,indice:0,matiere:m.nom}))});
  const rendre=creerRendu(mesh,cam,{passes,x0:0,y0:0,samples:N,plateau:{environnement:{rgb:[0,0,0],intensite:0,sol:false},
    lumieres:[{type:'point',position:[0,0,7],rgb:[255,255,255],intensite:0}]}});
  for(let y=0;y<48;y+=bande)rendre(y,Math.min(y+bande,48));
  return passes;
}
const p=dalle(4),ref=dalle(96),brut={noeuds:graphe.noeuds.slice(0,1),sortie:'src'};
assert.deepEqual(p.premierHDR,dalle(4,false,6).premierHDR);
assert(dalle(4,true).premierHDR.every(x=>x===0));
const a=composerGraphe(p,brut),b=composerGraphe(p,graphe),c=composerGraphe(ref,brut);
const somme=t=>t.reduce((s,x,i)=>i%4===0?s+x:s,0);
const erreur=t=>t.reduce((s,x,i)=>s+(x-c[i])**2,0);
assert(c.every((x,j)=>j%4===0?x>0:j%4===3?x===1:x===0));
assert(Math.abs(somme(a)-somme(b))<1e-5*somme(a));
assert(erreur(b)<erreur(a)*.75);
console.log('Dalle HDR, erreur quadratique relative après filtre',erreur(b)/erreur(a),'énergie',somme(b)/somme(a));
const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'lanterne-'));
try{
  const lancer=(outil,...args)=>execFileSync(process.execPath,[path.join(racine,'dist/galbe-'+outil+'.cjs'),...args],{cwd:tmp});
  lancer('agent','--requete',path.join(racine,'examples/Lanterne.json'),'--sortie','L.galbescene');
  const scene=JSON.parse(fs.readFileSync(path.join(tmp,'L.galbescene')));
  assert.equal(scene.galbeScene,17);
  for(const [nom,vue] of [['L','camera'],['Planche','planche']]){
    lancer('rendu','L.galbescene','--vue',vue,'--largeur',nom==='L'?'96':'36','--lineaire','--sortie',nom+'.galbepasses');
    const capture=lirePasses(path.join(tmp,nom+'.galbepasses'));
    assert.equal(capture.meta.matieres.filter(m=>m.emissive).length,1);
    const avant=composerGraphe(capture,brut),apres=composerGraphe(capture,graphe);
    let touches=0;
    for(let i=0;i<capture.objet.length;i++)if(capture.meta.matieres[capture.matiere[i]-1]?.emissive){
      touches++;
      assert.deepEqual(apres.subarray(i*4,i*4+4),avant.subarray(i*4,i*4+4));
    }
    assert(touches>0);
    lancer('rendu',nom+'.galbepasses','--graphe',path.join(racine,'examples/Net.json'),'--sortie',nom+'.png');
  }
  // Comparer chaque canal à un métal uniforme. Rouge et vert de la carte ne doivent pas agir.
  const metal=scene.objets.find(o=>o.carteMetal!==undefined),bleu=scene.textures[metal.carteMetal];
  const initial=metal.metal,carte=metal.carteMetal;
  function reference(nom){
    fs.writeFileSync(path.join(tmp,nom+'.galbescene'),JSON.stringify(scene));
    lancer('rendu',nom+'.galbescene','--largeur','80','--lineaire','--sortie',nom+'.galbepasses');
    return lirePasses(path.join(tmp,nom+'.galbepasses')).premierHDR;
  }
  for(const z of [0,128,255]){
    const pixels=Buffer.alloc(bleu.largeur*bleu.hauteur*3);
    for(let i=0;i<pixels.length;i+=3){pixels[i]=33;pixels[i+1]=65;pixels[i+2]=z}
    bleu.pixels=pixels.toString('base64');
    metal.metal=initial;
    const texture=reference('Bleu'+z);
    metal.metal=initial*z/255;
    delete metal.carteMetal;
    // Conserver les références des autres cartes lors du retrait de cette image.
    const place=scene.textures.length-1,dernier=scene.textures.pop();
    scene.textures[carte]=dernier;
    const emetteur=scene.objets.find(o=>o.carteEmission===place);
    emetteur.carteEmission=carte;
    const unie=reference('Uni'+z);
    assert.deepEqual(texture,unie);
    emetteur.carteEmission=place;
    scene.textures[carte]=bleu;scene.textures.push(dernier);
    metal.carteMetal=carte;
  }
  const source=scene.objets.find(o=>o.carteEmission!==undefined);
  source.emission=[0,0,0];
  source.opacite=.45;
  fs.writeFileSync(path.join(tmp,'Noir.galbescene'),JSON.stringify(scene));
  lancer('rendu','Noir.galbescene','--largeur','48','--lineaire','--sortie','Noir.galbepasses');
  const noir=lirePasses(path.join(tmp,'Noir.galbepasses'));
  const info=noir.meta.matieres.find(m=>m.objet===source.id);
  assert(info.translucide&&!info.emissive);
  assert.throws(()=>composerGraphe(p,{...graphe,noeuds:[graphe.noeuds[0],{...graphe.noeuds[1],seuilMm:0}]}));
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
