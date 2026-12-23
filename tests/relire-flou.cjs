'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {tmpdir}=require('node:os'),{inflateSync}=require('node:zlib');
const {spawnSync}=require('node:child_process');

const agent=path.resolve(process.env.GALBE_AGENT||path.join(__dirname,'../dist/galbe-agent.cjs'));
const rendu=path.resolve(process.env.GALBE_RENDU||path.join(__dirname,'../dist/galbe-rendu.cjs'));
const dossier=fs.mkdtempSync(path.join(tmpdir(),'galbe-relire-flou-'));
const lire=nom=>fs.readFileSync(path.join(dossier,nom));
const ecrire=(nom,doc)=>fs.writeFileSync(path.join(dossier,nom),JSON.stringify(doc));
const largeur=81,hauteur=61,fps=4,debut=.25,images=3,fond=[31,77,133];
const source='Cube.galbescene',options=['--vue','camera','--largeur',String(largeur),'--echantillons','1'];
function lancer(programme,args){
  const res=spawnSync(process.execPath,[programme,...args],{cwd:dossier,encoding:'utf8',timeout:30000});
  assert.ifError(res.error);
  assert.equal(res.status,0,res.stderr||res.stdout);
}
function dessiner(nom,args){lancer(rendu,[source,'--sortie',nom,...options,...args])}

function lireImagesPNG(nom){
  const b=lire(nom),frames=[];
  assert.equal(b.toString('hex',0,8),'89504e470d0a1a0a');
  for(let p=8;p<b.length;){
    const n=b.readUInt32BE(p),type=b.toString('ascii',p+4,p+8),data=b.subarray(p+8,p+8+n);
    assert(p+12+n<=b.length);
    if(type==='IHDR')assert.deepEqual([data.readUInt32BE(0),data.readUInt32BE(4),...data.subarray(8)],[largeur,hauteur,8,6,0,0,0]);
    if(type==='fcTL'){
      assert.deepEqual([4,8,12,16].map(k=>data.readUInt32BE(k)),[largeur,hauteur,0,0]);
      assert.equal(data[25],0,'chaque pose APNG remplace l’image entière');
      frames.push([]);
    }
    if(type==='IDAT'||type==='fdAT'){
      if(!frames.length)frames.push([]);
      frames.at(-1).push(type==='fdAT'?data.subarray(4):data);
    }
    p+=12+n;
  }
  return frames.map(blocs=>{
    const lignes=inflateSync(Buffer.concat(blocs)),pas=1+4*largeur;
    assert.equal(lignes.length,pas*hauteur);
    const pixels=Buffer.alloc(largeur*hauteur*4);
    for(let y=0;y<hauteur;y++){
      assert.equal(lignes[y*pas],0,'filtre PNG Galbe');
      lignes.copy(pixels,y*largeur*4,y*pas+1,(y+1)*pas);
    }
    return pixels;
  });
}
function lireImagesAVI(nom){
  const b=lire(nom),frames=[];
  assert.equal(b.toString('ascii',0,4),'RIFF');
  assert.equal(b.readUInt32LE(4),b.length-8);
  assert.equal(b.toString('ascii',8,12),'AVI ');
  function visiter(p,fin){
    while(p<fin){
      const type=b.toString('ascii',p,p+4),n=b.readUInt32LE(p+4),d=p+8;
      assert(d+n<=fin);
      if(type==='LIST'&&b.toString('ascii',d,d+4)==='movi')visiter(d+4,d+n);
      if(type==='00db'){
        const pas=(3*largeur+3)&~3,pixels=Buffer.alloc(largeur*hauteur*3);
        assert.equal(n,pas*hauteur);
        for(let y=0;y<hauteur;y++)for(let x=0;x<largeur;x++)for(let c=0;c<3;c++)
          pixels[3*(largeur*y+x)+c]=b[d+pas*(hauteur-1-y)+3*x+2-c];
        frames.push(pixels);
      }
      p=d+n+(n&1);
    }
    assert.equal(p,fin);
  }
  visiter(12,b.length);
  assert.equal(frames.length,images);
  return frames;
}

const lineaire=Array.from({length:256},(_,i)=>{
  const s=i/255;
  return s<=.04045?s/12.92:((s+.055)/1.055)**2.4;
});
const srgb=l=>Math.round(255*(l<=.0031308?12.92*l:1.055*l**(1/2.4)-.055));
function reference(poses){
  const rgba=Buffer.alloc(poses[0].length);
  let melangesCouleur=0;
  for(let p=0;p<rgba.length;p+=4){
    const sommeAlpha=poses.reduce((s,img)=>s+img[p+3],0);
    rgba[p+3]=Math.round(sommeAlpha/poses.length);
    if(!sommeAlpha)continue;
    for(let c=0;c<3;c++){
      const lumiere=poses.reduce((s,img)=>s+lineaire[img[p+c]]*img[p+3],0);
      rgba[p+c]=srgb(lumiere/sommeAlpha);
      const moyenneSRGB=poses.reduce((s,img)=>s+img[p+c]*img[p+3],0)/sommeAlpha;
      if(Math.abs(rgba[p+c]-moyenneSRGB)>5)melangesCouleur++;
    }
  }
  return {rgba,melangesCouleur};
}
function aplatir(rgba){
  const rgb=Buffer.alloc(largeur*hauteur*3);
  for(let i=0;i<largeur*hauteur;i++){
    const a=rgba[4*i+3]/255;
    for(let c=0;c<3;c++)rgb[3*i+c]=Math.round(a*rgba[4*i+c]+(1-a)*fond[c]);
  }
  return rgb;
}
function comparer(obtenu,attendu,tolerance,nom){
  assert.equal(obtenu.length,attendu.length);
  const canaux=obtenu.length/(largeur*hauteur);
  for(let k=0;k<obtenu.length;k++)if(Math.abs(obtenu[k]-attendu[k])>tolerance){
    const pixel=Math.floor(k/canaux);
    assert.fail(nom+' : ('+pixel%largeur+', '+Math.floor(pixel/largeur)+'), canal '+k%canaux+', obtenu '+obtenu[k]+', attendu '+attendu[k]);
  }
}
function silhouette(img){
  const xs=[];
  for(let x=0;x<largeur;x++)if(img[4*(Math.floor(hauteur/2)*largeur+x)+3])xs.push(x);
  assert(xs.length>4);
  return {gauche:xs[0],droite:xs.at(-1)};
}

try{
  const vue={az:0,el:.2,zoom:1,pan:[0,0],mid:[0,0,0],diam:90,t:0,soleil:-90,largeur:512,fond:'transparent'};
  ecrire('vide.galbescene',{galbeScene:1,actif:0,objets:[],vue});
  const cles=[-36,36].map((x,t)=>({t,p:[x,0,0],r:[0,0,30],s:[.55,.55,.55]}));
  ecrire('cube.json',{action:'construire',etapes:[
    {action:'ajouter',forme:'cube'},{action:'regler',objet:1,rgb:[229,42,38],cles},
    {action:'matiere',objet:1,faces:[10,11],matiere:{nom:'Bleu',rgb:[21,94,226],metal:0,rough:.7}},
    {action:'plateau',plateau:{camera:{nom:'Fixe',position:[0,-110,0],cible:[0,0,0],capteur:36,focale:40,roulis:0},
      lumieres:[{nom:'Soleil',type:'soleil',position:[-50,-70,50],cible:[0,0,0],rgb:[255,255,255],intensite:600}],
      environnement:{rgb:[180,180,180],intensite:.6,sol:false}}}
  ]});
  lancer(agent,['vide.galbescene','--requete','cube.json','--sortie',source]);
  const plage=['--debut',String(debut),'--fin',String(debut+images/fps),'--fps',String(fps)];
  function film(nom,cli,plan){
    dessiner(nom+'.apng',[...plage,...cli]);
    ecrire(nom+'.galbemontage',{largeur,fps,echantillons:1,fond,plans:[{source,vue:'camera',debut,images,...plan}]});
    lancer(rendu,[nom+'.galbemontage','--sortie',nom+'.avi']);
  }
  film('net',[],{});
  const nets=lireImagesPNG('net.apng'),aviNet=lireImagesAVI('net.avi');
  assert.equal(nets.length,images);
  function fixe(indice){
    const nom='pose-'+indice+'.png';
    dessiner(nom,['--temps',String(debut+indice/fps)]);
    const poses=lireImagesPNG(nom);
    assert.equal(poses.length,1);
    return poses[0];
  }
  // Milieux des quatre intervalles après découpe aux indices 0 et 2, en seizièmes d’image.
  const milieux=[[1,3,5,7],[10,14,18,22],[25,27,29,31]];
  const refs=milieux.map((valeurs,i)=>{
    const pose=fixe(i);
    comparer(nets[i],pose,0,'APNG net '+i);
    comparer(aviNet[i],aplatir(pose),0,'AVI net '+i);
    return reference(valeurs.map(v=>fixe(v/16)));
  });
  assert(refs[1].melangesCouleur>10,'les poses nettes doivent distinguer mélange linéaire et mélange sRGB');
  film('ferme',['--obturateur','0'],{obturateur:0});
  for(const ext of ['apng','avi'])assert(lire('ferme.'+ext).equals(lire('net.'+ext)),ext+' identique à obturateur fermé');
  film('flou',['--obturateur','360','--pas-temporels','4'],{obturateur:360,pasTemporels:4});
  const flous=lireImagesPNG('flou.apng'),aviFlou=lireImagesAVI('flou.avi');
  assert.equal(flous.length,images);
  for(let i=0;i<images;i++){
    comparer(flous[i],refs[i].rgba,1,'APNG flou '+i);
    comparer(aviFlou[i],aplatir(refs[i].rgba),1,'AVI flou '+i);
  }
  const [avant,centre,apres]=nets.map(silhouette),trainee=silhouette(flous[1]);
  assert(avant.gauche+8<centre.gauche&&centre.gauche+8<apres.gauche,'translation vers la droite');
  assert(trainee.gauche<=centre.gauche-3&&trainee.droite>=centre.droite+3,'traînée de part et d’autre de la pose centrale');
  assert(flous[1].some((v,k)=>k%4===3&&v>0&&v<255),'couverture partielle du cube dans la traînée');
  // La caméra animée doit suivre le même temps que l’objet pour les deux formats.
  const scene=JSON.parse(lire(source)),camera=scene.plateau.camera;
  const cle=t=>({t,position:[70*t,-110,20*t],cible:[5*t,0,0],roulis:16*t});
  scene.galbeScene=16;camera.cles=[cle(0),cle(1)];ecrire(source,scene);
  film('travelling',[],{});
  const mobiles=lireImagesPNG('travelling.apng'),aviMobile=lireImagesAVI('travelling.avi');
  delete camera.cles;scene.galbeScene=11;
  for(let i=0;i<images;i++){
    const {t,...pose}=cle(debut+i/fps);
    scene.plateau.camera={...camera,...pose};
    ecrire('temoin.galbescene',scene);
    const nom='temoin-'+i+'.png';
    lancer(rendu,['temoin.galbescene','--sortie',nom,...options,'--temps',String(t)]);
    const [image]=lireImagesPNG(nom);
    comparer(mobiles[i],image,0,'APNG caméra '+i);
    comparer(aviMobile[i],aplatir(image),0,'AVI caméra '+i);
  }
  console.log('Flou vérifié sur 3 images APNG et AVI, 12 poses de référence, alpha, couleur et obturateur fermé.');
}finally{fs.rmSync(dossier,{recursive:true,force:true})}
