'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {execFileSync}=require('node:child_process'),{inflateSync}=require('node:zlib');
const racine=path.resolve(__dirname,'..'),largeur=120,hauteur=90;
for(const f of ['texture','animation','png']){
  const chemin=path.join(racine,'studio',f+'.js');
  vm.runInThisContext(fs.readFileSync(chemin,'utf8'),{filename:chemin});
}

const dossier=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-bruit-prisme-'));
function cli(outil,args){
  const script=path.join(racine,'dist','galbe-'+outil+'.cjs');
  const rapport=JSON.parse(execFileSync(process.execPath,[script,...args],{cwd:dossier,encoding:'utf8'}));
  assert.equal(rapport.ok,true);
  return rapport;
}
try{
  const requete=path.join(racine,'examples','Prisme.json'),scene='Prisme.galbescene';
  cli('agent',['--requete',requete,'--sortie',scene]);
  const images=[],durees=[];
  for(const n of [1,4,12]){
    const sortie=n+'.png',debut=performance.now();
    const rapport=cli('rendu',[scene,'--vue','camera','--temps','1.5','--largeur',String(largeur),
      '--echantillons',String(n),'--sortie',sortie]);
    durees.push(Math.round(performance.now()-debut));
    assert.deepEqual([rapport.vue,rapport.echantillons,rapport.temps],['camera',n,1.5]);
    assert(rapport.triangles>0);
    const png=analyserPNG(fs.readFileSync(path.join(dossier,sortie)));
    assert.deepEqual([png.largeur,png.hauteur,png.canaux],[largeur,hauteur,4]);
    const pixels=pixelsPNG(png,inflateSync(Buffer.concat(png.blocs),{maxOutputLength:png.taille}),false).pixels;
    assert.equal(pixels.length,3*largeur*hauteur);
    assert(new Set(pixels).size>16,'image sans nuances');
    images.push(pixels);
  }
  // Différence moyenne sur le PNG sRGB affiché : bords, éclairage, reflets et ombres y contribuent.
  const reference=images[2];
  const ecarts=images.slice(0,2).map(pixels=>{
    let somme=0;
    for(let i=0;i<reference.length;i++)somme+=Math.abs(pixels[i]-reference[i]);
    return somme/reference.length;
  });
  assert(ecarts[0]>ecarts[1]&&ecarts[1]>0,'écarts aux 12 échantillons : '+ecarts.join(', '));
  console.log(JSON.stringify({exemple:'Prisme',largeur,hauteur,vue:'camera',temps:1.5,
    echantillons:[1,4,12],dureesRenduMs:durees,ecartsAbsolusMoyensRVBsur255:ecarts.map(x=>+x.toFixed(4))}));
}finally{fs.rmSync(dossier,{recursive:true,force:true})}
