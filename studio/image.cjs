// Commande autonome assemblée par studio/assembler.py.
'use strict';
const fs=require('node:fs');
const {dirname,join}=require('node:path');
const {crc32,deflateSync}=require('node:zlib');
/*CALCUL*/

const angles={face:[0,0],dessus:[0,Math.PI/2],droite:[Math.PI/2,0],iso:[Math.PI/4,Math.atan(Math.SQRT1_2)]};

function lireOctetsRendu(chemin,mio,local=false){
  if(local&&!fs.lstatSync(chemin).isFile())throw Error('Source locale ordinaire requise.');
  const fd=fs.openSync(chemin,fs.constants.O_RDONLY|fs.constants.O_NONBLOCK|(local?fs.constants.O_NOFOLLOW:0));
  try{
    const info=fs.fstatSync(fd),size=info.size;
    if(!info.isFile())throw Error('La scène doit être un fichier ordinaire.');
    if(size>mio*1024*1024)throw Error('Source limitée à '+mio+' Mio.');
    const octets=Buffer.allocUnsafe(size+1);
    let lus=0;
    while(lus<octets.length){
      const n=fs.readSync(fd,octets,lus,octets.length-lus,null);
      if(!n)break;
      lus+=n;
    }
    if(lus!==size)throw Error('La taille de la scène a changé pendant la lecture.');
    return octets.subarray(0,lus);
  }finally{fs.closeSync(fd)}
}

function blocPNG(type,data){
  const bloc=Buffer.allocUnsafe(12+data.length);
  bloc.writeUInt32BE(data.length,0);
  bloc.write(type,4,4,'ascii');
  data.copy(bloc,8);
  bloc.writeUInt32BE(crc32(bloc.subarray(4,8+data.length)),8+data.length);
  return bloc;
}

function encoderPNG(largeur,hauteur,lignes){
  const entete=Buffer.alloc(13);
  entete.writeUInt32BE(largeur,0);
  entete.writeUInt32BE(hauteur,4);
  entete[8]=8;
  entete[9]=6;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),blocPNG('IHDR',entete),
    blocPNG('IDAT',deflateSync(lignes)),blocPNG('IEND',Buffer.alloc(0))]);
}

function pngRGBA(largeur,hauteur,pixels){
  const n=4*largeur,lignes=Buffer.alloc(hauteur*(n+1));
  for(let y=0;y<hauteur;y++)lignes.set(pixels.subarray(y*n,(y+1)*n),y*(n+1)+1);
  return encoderPNG(largeur,hauteur,lignes);
}

function publierImage(sortie,octets){
  // Le lien publie le fichier terminé en une opération et échoue si le nom existe déjà.
  const dossier=fs.mkdtempSync(join(dirname(sortie),'.galbe-rendu-'));
  const image=join(dossier,'image');
  try{
    const fd=fs.openSync(image,'wx',0o600);
    try{
      if(typeof octets==='function')octets(fd);
      else fs.writeFileSync(fd,octets);
    }finally{fs.closeSync(fd)}
    fs.linkSync(image,sortie);
  }finally{
    fs.rmSync(image,{force:true});
    fs.rmdirSync(dossier);
  }
}

function afficherHDR(rgba,{largeur,hauteur,vue}){
  const out=new Uint8ClampedArray(rgba.length);
  const frac=x=>x-Math.floor(x);
  for(let i=0;i<largeur*hauteur;i++){
    const j=i*4,a=rgba[j+3];
    if(!a)continue;
    let x=i%largeur,y=Math.floor(i/largeur);
    if(vue==='planche'){
      if(x>=(largeur>>1))x-=largeur>>1;
      if(y>=(hauteur>>1))y-=hauteur>>1;
    }
    const tr=frac(52.9829189*frac(.06711056*(x+11)+.00583715*(y+83)))-.5;
    for(let k=j;k<j+3;k++){
      const c=rgba[k]/a,v=c<.6?c:1-.4*Math.exp((.6-c)/.4);
      out[k]=255*(v<=.0031308?12.92*v:1.055*Math.pow(v,1/2.4)-.055)+tr;
    }
    out[j+3]=255*a;
  }
  return out;
}

function recomposer(source,sortie,options={}){
  if(typeof sortie!=='string'||!/\.(png|exr)$/i.test(sortie))throw Error('Sortie PNG ou EXR obligatoire pour une composition.');
  if(fs.lstatSync(sortie,{throwIfNoEntry:false}))throw Error('La sortie existe déjà.');
  const p=lirePasses(source),{largeur,hauteur,revision}=p.meta;
  const exr=/\.exr$/i.test(sortie),hdr=exr||Object.hasOwn(options,'graphe');
  if(hdr&&Object.keys(options).some(k=>k!=='graphe'))throw Error('Les options de composition classique ne se combinent pas au graphe ou à l’EXR.');
  const graphe=options.graphe===undefined?{noeuds:[{id:'image',type:'composee'}],sortie:'image'}:options.graphe;
  const rgba=hdr?composerGraphe(p,graphe):null;
  const rapport={sortie,largeur,hauteur,passe:options.passe??'composee',revisionSource:revision};
  if(hdr)Object.assign(rapport,{format:exr?'exr':'png',noeuds:graphe.noeuds.length,sortieGraphe:graphe.sortie});
  if(exr){
    const data=encoderEXR(largeur,hauteur,rgba);
    publierImage(sortie,data);
    return {...rapport,octets:data.length};
  }
  const png=pngRGBA(largeur,hauteur,hdr?afficherHDR(rgba,p.meta):composerPasses(p,options));
  publierImage(sortie,png);
  return {...rapport,octets:png.length};
}

function optionsComposition(args){
  const o={};
  let sortie;
  const nombre=v=>{
    if(!/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(v)||!Number.isFinite(+v))throw Error('Nombre attendu pour la composition.');
    return +v;
  };
  for(let i=0;i<args.length;i+=2){
    const cle=args[i].slice(2),v=args[i+1];
    if(!args[i].startsWith('--')||!v||v.startsWith('--')||Object.hasOwn(o,cle))throw Error('Option de composition invalide ou répétée.');
    if(cle==='sortie'&&!sortie)sortie=v;
    else if(cle==='graphe')o.graphe=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(lireOctetsRendu(v,.125)));
    else if(cle==='passe')o.passe=v;
    else if(['exposition','proche','loin','id'].includes(cle))o[cle]=nombre(v);
    else if(['balance','fond','brume'].includes(cle)){
      const valeurs=v.split(',').map(nombre);
      if(cle==='brume'){
        const [debut,fin,...rgb]=valeurs;
        o.brume={debut,fin,rgb};
      }else o[cle]=valeurs;
    }else throw Error('Option inconnue ou répétée.');
  }
  return {sortie,options:o};
}

async function rendreFichier([fichier,...args],source,revision=null){
  if(!args.length&&['--aide','--help'].includes(fichier))return {
    usage:'node galbe-rendu.cjs source.galbescene --sortie vue.png [--temps 1.5] [--largeur 640] [--vue camera|enregistree|face|dessus|droite|iso|planche] [--echantillons 1]',
    film:'node galbe-rendu.cjs source.galbescene --sortie film.apng --debut 0 --fin 2 --fps 12 [--largeur 640] [--vue iso] [--echantillons 4]',
    flou:'Film APNG avec --obturateur 180 --pas-temporels 4 ou réglages par plan AVI obturateur (0 à 360 degrés) et pasTemporels (2 à 16).',
    stereo:'PNG ou APNG en vue camera avec --entraxe MM --convergence MM. Largeur par œil, paire gauche puis droite. Entraxe de 0 à 1 000 000 mm et profondeur de convergence de 0,01 à 10 000 000 mm.',
    optique:'En vue caméra avec 4, 12 ou 96 échantillons, --ouverture N --mise-au-point MM. En APNG de deux images ou plus, --mise-au-point-fin MM anime le foyer.',
    hdr:'Ajouter --lineaire à la capture .galbepasses. Pour composer en lumière linéaire, node galbe-rendu.cjs prise.galbepasses --sortie image.exr [--graphe Halo.json]. Le graphe permet aussi une sortie PNG. Le nœud debruiter lit entree et seuilMm (écart maximal de profondeur).',
    montage:'node galbe-rendu.cjs film.galbemontage --verifier ou --sortie film.avi [--travailleurs 1 à 4]. Les scènes et WAV doivent se trouver à côté du montage.',
    passes:'Rendre une image fixe avec --sortie prise.galbepasses. Pour la relire, node galbe-rendu.cjs prise.galbepasses --sortie image.png [--passe composee|premier|fond|alpha|normale|profondeur|objet|matiere].',
    composition:'Masque par --id, profondeur en mm avec --proche et --loin, ou --exposition 1 --balance 1,1,1 --brume 100,400,128,172,211 --fond 20,30,40 selon la passe.',
    limitesFilm:'Début inclus, fin exclue. De 1 à 30 images/s et 120 images au plus. 120 millions de pixels échantillonnés (30 millions en transparence partielle) et 8 millions de sommets et triangles cumulés au plus.',
    defauts:'Caméra du plateau, sinon vue enregistrée ou iso. Temps enregistré ou 0 s. Largeur enregistrée ou 640 px. 4 échantillons.',
    limites:'Scène de 48 Mio. Largeur de 32 à 1 600 px. Temps de 0 à 10 s. 1, 4, 12 ou 96 échantillons. Écrasement interdit.',
    planche:'Dans l’ordre de lecture, face, dessus, droite et iso à échelle commune.'
  };
  if(!fichier||fichier.startsWith('--'))throw Error('Scène requise. Utiliser --aide.');
  if(/\.galbemontage$/i.test(fichier)){
    const essai=args.length===1&&args[0]==='--verifier';
    const parallele=args.length===4&&args[2]==='--travailleurs'&&/^[1-4]$/.test(args[3]);
    if(!essai&&(args[0]!=='--sortie'||args.length!==2&&!parallele))throw Error('Montage avec --verifier ou --sortie film.avi [--travailleurs 1 à 4].');
    const document=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(lireOctetsRendu(fichier,2)));
    return monterFilm(document,dirname(fichier),essai?null:args[1],undefined,null,parallele?Number(args[3]):1);
  }
  if(/\.galbepasses$/i.test(fichier)){
    const {sortie,options}=optionsComposition(args);
    return recomposer(fichier,sortie,options);
  }
  const options=new Map();
  for(let i=0;i<args.length;){
    const option=args[i++];
    if(option==='--lineaire'&&!options.has(option)){options.set(option,true);continue;}
    const valeur=args[i++];
    if(!['--sortie','--temps','--largeur','--vue','--echantillons','--debut','--fin','--fps','--ouverture','--mise-au-point','--mise-au-point-fin','--obturateur','--pas-temporels','--entraxe','--convergence'].includes(option)||options.has(option))
      throw Error('Option inconnue ou répétée.');
    if(!valeur||valeur.startsWith('--'))throw Error('Valeur d’option manquante.');
    options.set(option,valeur);
  }
  const numerique=(nom,min,max,entier=false)=>{
    const valeur=options.get(nom);
    if(valeur===undefined)return;
    const n=Number(valeur);
    if(!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(valeur)||n<min||n>max||(entier&&!Number.isInteger(n)))
      throw Error(nom+' doit être compris entre '+min+' et '+max+'.');
    return n;
  };
  const sortie=options.get('--sortie'),choix=options.get('--vue');
  const tempsDemande=numerique('--temps',0,10),largeurDemandee=numerique('--largeur',32,1600,true);
  const echantillons=numerique('--echantillons',1,96,true)??4;
  if(!sortie)throw Error('--sortie est obligatoire.');
  const hdr=options.has('--lineaire');
  if(hdr&&!/\.galbepasses$/i.test(sortie))throw Error('--lineaire exige une sortie .galbepasses.');
  if(/\.exr$/i.test(sortie))throw Error('Créer les passes avec --lineaire avant de composer un EXR.');
  const anime=/\.apng$/i.test(sortie);
  const debut=numerique('--debut',0,10),fin=numerique('--fin',0,10),fps=numerique('--fps',1,30,true);
  if(anime){
    if(debut===undefined||fin===undefined||fps===undefined||options.has('--temps')||fin<=debut)
      throw Error('Un APNG exige --debut, --fin supérieur au début et --fps. Retirer --temps.');
  }else if(debut!==undefined||fin!==undefined||fps!==undefined)throw Error('Les options du film exigent une sortie .apng.');
  const images=anime?Math.max(1,Math.ceil((fin-debut)*fps-1e-12)):0;
  if(images>120)throw Error('Film limité à 120 images.');
  if(!anime&&(options.has('--obturateur')||options.has('--pas-temporels')))throw Error('Le flou exige une sortie .apng.');
  const flou=anime?obturateurFilm({obturateur:numerique('--obturateur',0,360),
    pasTemporels:numerique('--pas-temporels',2,16,true)},images):{};
  if(choix!==undefined&&!['camera','planche','enregistree'].includes(choix)&&!Object.hasOwn(angles,choix))throw Error('Vue inconnue.');
  if(![1,4,12,96].includes(echantillons))throw Error('Utiliser 1, 4, 12 ou 96 échantillons.');
  if(fs.lstatSync(sortie,{throwIfNoEntry:false}))throw Error('La sortie existe déjà.');

  const scene=source??lireScene(new TextDecoder('utf-8',{fatal:true}).decode(lireOctetsRendu(fichier,48))),sauvee=scene.vue;
  const {plateau}=scene;
  if(choix==='camera'&&!plateau?.camera||choix==='enregistree'&&!sauvee)throw Error('Vue absente de la scène.');
  const vue=choix??(plateau?.camera?'camera':sauvee?'enregistree':'iso'),temps=tempsDemande??sauvee?.t??0;
  const largeurOeil=largeurDemandee??sauvee?.largeur??640,hauteur=Math.round(largeurOeil*.75);
  const entraxe=numerique('--entraxe',0,1e6),convergence=numerique('--convergence',.01,1e7);
  let paire;
  if(entraxe!==undefined||convergence!==undefined){
    if(entraxe===undefined||convergence===undefined)throw Error('Stéréo avec --entraxe et --convergence ensemble.');
    if(vue!=='camera'||!plateau?.camera||!/\.a?png$/i.test(sortie))throw Error('Stéréo réservée à la vue camera en PNG ou APNG.');
    paire=camerasStereo(largeurOeil,hauteur,cameraAuTemps(plateau.camera,temps),entraxe,convergence);
  }
  const largeur=paire?2*largeurOeil:largeurOeil;
  const optique=optiqueRendu({ouverture:numerique('--ouverture',.5,128),miseAuPoint:numerique('--mise-au-point',.01,10000000),
    miseAuPointFin:numerique('--mise-au-point-fin',.01,10000000)},vue,echantillons,images);
  const rapport={sortie,vue,largeur,hauteur,echantillons,...optique,...flou};
  if(paire)Object.assign(rapport,{largeurOeil,ordre:['gauche','droite'],entraxe,convergence,decalagePx:paire.decalagePx});
  if(anime){
    if(coutFilm(scene,images,largeur,hauteur,echantillons)*(flou.pasTemporels??1)>120_000_000)
      throw Error('Film limité à 120 millions de pixels échantillonnés, 30 millions en présence de transparence partielle.');
    return rendreFilm(scene,rapport,sauvee,{debut,fin,fps,images},paire);
  }
  if(largeur*hauteur*echantillons>30_000_000)throw Error('Image fixe limitée à 30 millions de pixels échantillonnés.');
  const mesh=reunirScene(evaluerScene(scene,temps));
  let passes;
  if(/\.galbepasses$/i.test(sortie)){
    passes=creerPasses({largeur,hauteur,vue,temps,echantillons,transparent:sauvee?.fond==='transparent',
      galbeScene:scene.galbeScene,revision,matieres:tablePasses(mesh.palette,scene.galbeScene),...optique,...hdr?{hdr:true}:{}});
  }
  const data=encoderImage(mesh,mesh,{largeur,hauteur,vue,sauvee,echantillons,plateau:plateauAuTemps(plateau,temps),passes,paire,...optique});
  publierImage(sortie,data);
  return {...rapport,temps,objets:mesh.palette.length,triangles:mesh.faces.length/3,octets:data.length,
    ...passes?{format:'galbepasses',meta:passes.meta}:{}};
}

function tablePasses(palette,version){
  return palette.flatMap(o=>[o,...o.matieres||[]].map((m,indice)=>({objet:o.id,nom:o.nom,indice,matiere:m.nom,...(m.emission?.some(x=>x>0)??(m.carteEmission&&!m.damier))?{emissive:true}:{},
    ...version>=17&&m.opacite<1?{translucide:true}:{} })));
}

function plateauAuTemps(plateau,t){
  return plateau?.camera?.cles?{...plateau,camera:cameraAuTemps(plateau.camera,t)}:plateau;
}

function cameraImage(w,h,nom,plateau,sauvee,cadre,zoom){
  if(nom==='camera')return cameraPerspective(w,h,plateau.camera);
  const diam=Math.hypot(...cadre.size);
  const pose=nom==='enregistree'?sauvee:{az:angles[nom][0],el:angles[nom][1],zoom,pan:[0,0],mid:cadre.mid,diam};
  const recul=diam+Math.hypot(...cadre.mid.map((x,k)=>x-pose.mid[k]))+pose.diam;
  return projection(w,h,pose,pose.mid,pose.diam,recul);
}

function encoderImage(mesh,cadre,{largeur,hauteur,vue,sauvee,echantillons,plateau,passes,ouverture,miseAuPoint,brut,paire},camera){
  const filtre=camera||brut?0:1,stride=4*largeur+filtre;
  const lignes=passes?null:filtre?Buffer.alloc(hauteur*stride):new Uint8ClampedArray(hauteur*stride);
  const planche=vue==='planche';
  const vues=paire?['gauche','droite']:planche?Object.keys(angles):[vue];
  const milieuX=Math.floor(largeur/2),milieuY=Math.floor(hauteur/2);
  for(const [i,nom] of vues.entries()){
    const x0=paire||planche?(i%2)*milieuX:0,y0=planche?Math.floor(i/2)*milieuY:0;
    const w=paire||planche?(x0?largeur-x0:milieuX):largeur,h=planche?(y0?hauteur-y0:milieuY):hauteur;
    const zoom=.82*(planche?milieuY/h:1);
    const cam=paire?.[nom]??camera??cameraImage(w,h,nom,plateau,sauvee,cadre,zoom);
    const tracer=creerRendu(mesh,cam,{
      passes,x0,y0,plateau,ouverture,miseAuPoint,solZ:plateau?cadre.mid[2]-cadre.size[2]/2:undefined,
      light:(sauvee?.soleil??-90)*Math.PI/180,background:sauvee?.fond??'studio',samples:echantillons
    });
    for(let y=0;y<h;y+=6){
      const fin=Math.min(y+6,h),bande=tracer(y,fin);
      if(passes)continue;
      for(let j=y;j<fin;j++){
        const debut=4*w*(j-y);
        lignes.set(bande.subarray(debut,debut+4*w),(y0+j)*stride+filtre+4*x0);
      }
    }
  }
  if(camera&&passes)return passes;
  return camera||brut?lignes:passes?encoderPasses(passes):encoderPNG(largeur,hauteur,lignes);
}

function coutFilm(scene,images,largeur,hauteur,echantillons){
  const translucide=m=>m.opacite>0&&m.opacite<1;
  const couches=scene.objets.some(o=>o.visible&&(translucide(o)||o.matieres?.some(translucide)));
  return images*largeur*hauteur*echantillons*(couches?4:1);
}

function preparerPlan(scene,options,compter){
  const {debut,fps,images,vitesse=1}=options;
  const cache=new Map(),min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  const evaluer=i=>evaluerScene(scene,debut+i*vitesse/fps,0,cache);
  // Le cadrage englobe les poses échantillonnées sans conserver tous les maillages.
  const instants=new Set();
  for(let i=0;i<images;i++){
    instants.add(i);
    if(options.obturateur)for(const t of instantsFilm(options,i,images))instants.add(t);
  }
  for(const i of instants){
    const elements=evaluer(i);
    if(!elements.length)throw Error('La scène ne contient aucun objet visible.');
    if(i===0){
      const taille=[...cache.values()].reduce((n,{mesh})=>n+mesh.pos.length/3+mesh.faces.length/3,0);
      compter(taille*instants.size);
    }
    for(const {pos} of elements)for(let k=0;k<pos.length;k+=3)for(let axe=0;axe<3;axe++){
      min[axe]=Math.min(min[axe],pos[k+axe]);
      max[axe]=Math.max(max[axe],pos[k+axe]);
    }
  }
  const cadre={mid:min.map((n,k)=>(n+max[k])/2),size:min.map((n,k)=>max[k]-n)};
  return {cadre,evaluer};
}

function foyerImage({ouverture,miseAuPoint,miseAuPointFin},i,images){
  if(ouverture===undefined)return {};
  if(miseAuPointFin===undefined||i===0)return {ouverture,miseAuPoint};
  if(i===images-1)return {ouverture,miseAuPoint:miseAuPointFin};
  const u=i/(images-1);
  return {ouverture,miseAuPoint:miseAuPoint+(miseAuPointFin-miseAuPoint)*u*u*(3-2*u)};
}

async function rendreFilm(scene,rapport,sauvee,{debut,fin,fps,images},paire){
  const {cadre,evaluer}=preparerPlan(scene,{...rapport,debut,fps,images},n=>{
    if(n>8_000_000)throw Error('Film limité à 8 millions de sommets et triangles cumulés.');
  });
  const animation=creerAPNG(images,fps,true);
  const rendre=i=>{
    const plateau=plateauAuTemps(scene.plateau,debut+i/fps);
    const yeux=paire&&plateau!==scene.plateau?camerasStereo(rapport.largeurOeil,rapport.hauteur,
      plateau.camera,rapport.entraxe,rapport.convergence):paire;
    return encoderImage(reunirScene(evaluer(i)),cadre,
      {...rapport,...foyerImage(rapport,i,images),sauvee,plateau,paire:yeux,brut:!!rapport.obturateur});
  };
  for(let i=0;i<images;i++){
    if(!rapport.obturateur)animation.ajouter(rendre(i));
    else animation.ajouter(pngRGBA(rapport.largeur,rapport.hauteur,exposerFilm(instantsFilm(rapport,i,images),rendre)));
  }
  const film=new Uint8Array(await animation.finir().arrayBuffer());
  publierImage(rapport.sortie,film);
  return {...rapport,debut,fin,fps,images,duree:images/fps,octets:film.length};
}

if(require.main!==module)module.exports=Object.assign(rendreFichier,{recomposer,monterFilm,suivreImages});
else if(require('node:worker_threads').workerData?.galbeMontage===true){
  const lot=require('node:worker_threads').workerData;
  monterFilm(lot.document,lot.dossier,null,undefined,null,1,lot);
}
else rendreFichier(process.argv.slice(2)).then(rapport=>console.log(JSON.stringify({ok:true,...rapport}))).catch(e=>{
  const erreur=e.code==='EEXIST'?'La sortie existe déjà.':e instanceof SyntaxError?'JSON de scène invalide.':e.message.slice(0,400);
  console.log(JSON.stringify({ok:false,erreur}));
  process.exitCode=1;
});
