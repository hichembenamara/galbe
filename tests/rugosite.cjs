const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const m of ['rendu','animation','modificateurs','uv','texture','png','scene','elements','commande','construction'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+m+'.js','utf8'),{filename:m+'.js'});
const depart={galbeScene:1,actif:1,objets:[objetScene(1,'Plan',primitiveScene('plan')),objetScene(2,'Cube',primitiveScene('cube'))]};
const image={largeur:2,hauteur:1,pixels:'AIABAP8B'};
const ordre={action:'texturer',objet:1,canal:'rugosite',image};
const essai=commandeMaillage(depart,{...ordre,action:'simuler',operation:'texturer'});
assert.equal(essai.scene,depart);assert.equal(essai.rapport.carteCreee,true);
const scene=commandeMaillage(depart,ordre).scene;
assert.deepEqual(scene,essai.apercu);assert.equal(scene.galbeScene,5);
assert.equal(scene.objets[0].texture,undefined);assert.equal(scene.objets[0].carteRugosite.pixels[1],128);
const partage={action:'texturer',objet:2,canal:'rugosite',source:1};
const lot=construireScene(depart,{action:'construire',etapes:[ordre,partage]}).scene;
assert.equal(lot.objets[0].carteRugosite,lot.objets[1].carteRugosite);
const bilan=commandeMaillage(lot,{action:'inspecter'}).rapport;
assert.deepEqual(bilan.objets[1].carteRugosite,{largeur:2,hauteur:1,damier:false});
const couleurs=commandeMaillage(scene,{...ordre,canal:'couleur'}).scene;
const objets=Array.from({length:64},(_,i)=>({...couleurs.objets[0],id:i+1,
  texture:lireTexture(image),carteRugosite:lireTexture(image)}));
const complet=ecrireScene({...couleurs,objets});
assert.equal(JSON.parse(complet).textures.length,128);
assert.equal(ecrireScene(lireScene(complet)),complet);
const v4=commandeMaillage(couleurs,{action:'texturer',objet:1,canal:'rugosite',source:null}).scene;
assert.equal(v4.galbeScene,4);assert.equal(v4.objets[0].texture,couleurs.objets[0].texture);
assert.equal(ecrireScene(lireScene(ecrireScene(v4))),ecrireScene(v4));
assert.throws(()=>lireScene(JSON.stringify({...JSON.parse(ecrireScene(v4)),galbeScene:5})),/format/);
assert.equal(commandeMaillage(couleurs,{action:'texturer',objet:1,source:null}).scene.galbeScene,5);
const fichier=JSON.parse(ecrireScene(lot));
assert.deepEqual(fichier.textures,[image]);fichier.objets[1].texture=0;
const retour=lireScene(JSON.stringify(fichier));
assert.equal(retour.objets[0].carteRugosite,retour.objets[1].texture);
assert.deepEqual(JSON.parse(ecrireScene(retour)),fichier);
for(const modifier of [s=>s.galbeScene=4,s=>s.objets[0].carteRugosite='0',s=>s.objets[0].carteRugosite=1,
  s=>s.objets[0].carteRugosite=null,s=>s.objets[0].base=depart.objets[0].base,s=>s.textures.push(image)]){
  const s=structuredClone(fichier);modifier(s);assert.throws(()=>lireScene(JSON.stringify(s)));
}
for(const canal of [null,'rough','constructor',{},['rugosite']])
  assert.throws(()=>commandeMaillage(depart,{...ordre,canal}),/canal/);
assert.throws(()=>commandeMaillage(v4,partage),/source/);
const grand={largeur:2048,hauteur:2048,pixels:new Uint8Array(2048*2048*3)};
const plein={...lot,objets:lot.objets.map(o=>({...o,texture:grand,carteRugosite:grand}))};
verifierScene(plein);
plein.objets[0].texture={...grand};plein.objets[1].carteRugosite=scene.objets[0].carteRugosite;
assert.throws(()=>verifierScene(plein),/24 Mio/);
const h=historiqueScene();
for(let i=0;i<7;i++)h.changer({...scene,objets:[{...scene.objets[0],carteRugosite:structuredClone(grand)}]});
let n=0;while(h.peutAnnuler){h.annuler();n++}
assert.equal(n,4);
if(process.env.EXPORT_DIR){
  const path=require('node:path'),{execFileSync}=require('node:child_process'),{inflateSync}=require('node:zlib');
  const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-rugosite-'));
  const outil=process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs');
  const rendu=process.env.GALBE_RENDU||path.resolve(__dirname,'../dist/galbe-rendu.cjs');
  function pixels(fichier){
    const png=analyserPNG(fs.readFileSync(fichier));
    assert.deepEqual([png.largeur,png.hauteur],[512,384]);
    return pixelsPNG(png,inflateSync(Buffer.concat(png.blocs),{maxOutputLength:png.taille}),false).pixels;
  }
  try{
    for(const nom of ['chromium','webkit']){
      const base=path.join(process.env.EXPORT_DIR,nom+'-rugosite'),sortie=path.join(tmp,nom);
      const texte=fs.readFileSync(base+'.galbescene','utf8');
      assert.equal(ecrireScene(lireScene(texte)),texte);
      execFileSync(process.execPath,[outil,base+'.galbescene','--sortie',sortie+'.glb']);
      assert.deepEqual(fs.readFileSync(sortie+'.glb'),fs.readFileSync(base+'.anime.glb'));
      execFileSync(process.execPath,[rendu,base+'.galbescene','--sortie',sortie+'.png']);
      assert.deepEqual(pixels(sortie+'.png'),pixels(base+'.png'));
    }
  }finally{fs.rmSync(tmp,{recursive:true,force:true})}
  console.log('GLB animés et pixels des deux navigateurs identiques à la commande autonome');
}
console.log('Scène V5, partage, construction, canaux, versions et budgets de rugosité OK');
