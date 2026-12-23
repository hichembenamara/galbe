const fs=require('node:fs');
const {join}=require('node:path');
const {createHash}=require('node:crypto');
const rendre=require('./galbe-rendu.cjs');
const sha256=data=>createHash('sha256').update(data).digest('hex');
const moteur=sha256(fs.readFileSync(require.resolve('./galbe-rendu.cjs')));
const entier=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;

function empreinteScene(scene){
  const tables=new WeakMap();
  return sha256(JSON.stringify(scene,(_,v)=>{
    if(ArrayBuffer.isView(v)){
      if(!tables.has(v))tables.set(v,[v.constructor.name,sha256(Buffer.from(v.buffer,v.byteOffset,v.byteLength))]);
      return tables.get(v);
    }
    if(v&&typeof v==='object'&&!Array.isArray(v))
      return Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]]));
    return v;
  }));
}

function lire(fichier,max){
  const info=fs.lstatSync(fichier);
  if(!info.isFile()||info.size>max)throw Error('Fichier de série invalide : '+fichier);
  const fd=fs.openSync(fichier,fs.constants.O_RDONLY|fs.constants.O_NONBLOCK|(fs.constants.O_NOFOLLOW??0));
  try{
    const courant=fs.fstatSync(fd);
    if(!courant.isFile()||courant.ino!==info.ino||courant.dev!==info.dev||courant.size!==info.size)
      throw Error('Fichier de série remplacé.');
    const data=Buffer.alloc(courant.size);
    let pos=0;
    while(pos<data.length){
      const n=fs.readSync(fd,data,pos,data.length-pos,null);
      if(!n)throw Error('Fichier de série tronqué.');
      pos+=n;
    }
    if(fs.fstatSync(fd).size!==data.length)throw Error('Fichier de série modifié.');
    return data;
  }finally{fs.closeSync(fd)}
}

module.exports=async function serie(scene,options,dossier){
  const {action,nom,debut=0,images,fps,largeur=scene.vue?.largeur??640,echantillons=4,
    vue=scene.plateau?.camera?'camera':scene.vue?'enregistree':'iso',limite=images,dureeMaxMs}=options;
  if(action!=='serie'||Object.keys(options).some(k=>!['action','nom','debut','images','fps','largeur','echantillons','vue','limite','dureeMaxMs'].includes(k)))
    throw Error('Option de série inconnue.');
  if(dureeMaxMs!==undefined&&!entier(dureeMaxMs,0,86400000))throw Error('Durée maximale de 0 à 86 400 000 ms.');
  const fin=dureeMaxMs===undefined?Infinity:performance.now()+dureeMaxMs;
  if(typeof nom!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(nom)||/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(nom))
    throw Error('Nom de série invalide.');
  if(!entier(images,1,301)||!entier(fps,1,30)||!entier(limite,0,301)||!Number.isFinite(debut)||debut<0||debut+(images-1)/fps>10)
    throw Error('Cadence, nombre d’images, limite ou intervalle de série invalide.');
  if(!entier(largeur,32,1600)||![1,4,12,96].includes(echantillons)||
    !['face','dessus','droite','iso','planche','camera','enregistree'].includes(vue)||
    vue==='camera'&&!scene.plateau?.camera||vue==='enregistree'&&!scene.vue)
    throw Error('Réglage de rendu ou vue de série invalide.');
  const hauteur=Math.round(largeur*.75),cout=largeur*hauteur*echantillons;
  const translucide=m=>m.opacite>0&&m.opacite<1;
  const couches=scene.objets.some(o=>o.visible&&(translucide(o)||o.matieres?.some(translucide)));
  if(cout>30_000_000||cout*images*(couches?4:1)>120_000_000)throw Error('Budget de rendu de la série dépassé.');
  if(!dossier||!fs.lstatSync(dossier).isDirectory())throw Error('Dossier de sortie ordinaire requis.');
  const repertoire=join(dossier,nom),manifeste=join(repertoire,'manifeste.json');
  const contrat=JSON.stringify({galbeSerie:1,nom,debut,images,fps,largeur,echantillons,vue,scene:empreinteScene(scene),moteur})+'\n';
  const infos=f=>fs.lstatSync(f,{throwIfNoEntry:false});
  const etats=Array.from({length:images},(_,i)=>{
    const numero=String(i+1).padStart(4,'0');
    return {image:'image-'+numero+'.png',attente:'.'+numero+'.attente',recue:'.'+numero+'.sha256'};
  });
  const maxPNG=largeur*hauteur*5+2048;
  const autorises=new Set(['manifeste.json',...etats.flatMap(e=>Object.values(e))]);
  let travail,nouvelles=0,terminees=0;
  function temporaire(){return travail??=fs.mkdtempSync(join(dossier,'.galbe-serie-'))}
  function publierTexte(texte,destination){
    const source=join(temporaire(),'texte');
    fs.writeFileSync(source,texte,{flag:'wx',mode:0o600});
    try{fs.linkSync(source,destination)}finally{fs.unlinkSync(source)}
  }
  try{
    if(!infos(repertoire)){
      temporaire();
      fs.mkdirSync(repertoire,{mode:0o700});
      try{publierTexte(contrat,manifeste)}
      catch(e){
        // Retirer seulement notre répertoire s’il est resté vide.
        try{fs.rmdirSync(repertoire)}catch{}
        throw e;
      }
    }
    const initial=fs.lstatSync(repertoire);
    if(!initial.isDirectory()||!infos(manifeste)||lire(manifeste,4096).toString()!==contrat)
      throw Error('Dossier étranger ou manifeste de série incompatible.');
    for(const nomFichier of fs.readdirSync(repertoire))
      if(!autorises.has(nomFichier))throw Error('Fichier étranger dans la série : '+nomFichier);
    // Le reçu provisoire précède le PNG. Le reçu définitif atteste sa publication.
    for(const e of etats){
      const image=join(repertoire,e.image),attente=join(repertoire,e.attente),recue=join(repertoire,e.recue);
      const empreinte=f=>{
        const s=lire(f,64).toString();
        if(!/^[a-f0-9]{64}$/.test(s))throw Error('Empreinte de série invalide.');
        return s;
      };
      e.provisoire=infos(attente)?empreinte(attente):null;
      e.definitive=infos(recue)?empreinte(recue):null;
      e.presente=!!infos(image);
      if(e.provisoire&&e.definitive&&e.provisoire!==e.definitive||e.definitive&&!e.presente||
        e.presente&&(!e.provisoire&&!e.definitive||sha256(lire(image,maxPNG))!==(e.definitive??e.provisoire)))
        throw Error('Image de série absente, altérée ou étrangère : '+e.image);
    }
    for(const [i,e] of etats.entries()){
      const image=join(repertoire,e.image),attente=join(repertoire,e.attente),recue=join(repertoire,e.recue);
      if(!e.presente){
        if(nouvelles>=limite||performance.now()>=fin)continue;
        const source=join(temporaire(),'rendu.png');
        const temps=(debut+i/fps).toLocaleString('en-US',{useGrouping:false,maximumSignificantDigits:21});
        await rendre(['serie','--sortie',source,'--temps',temps,'--largeur',String(largeur),'--echantillons',String(echantillons),'--vue',vue],scene);
        const courant=fs.lstatSync(repertoire);
        if(!courant.isDirectory()||courant.dev!==initial.dev||courant.ino!==initial.ino)
          throw Error('Dossier de série remplacé pendant le rendu.');
        const hash=sha256(lire(source,maxPNG));
        if(e.provisoire&&e.provisoire!==hash)throw Error('Le rendu diffère de l’image en attente.');
        if(!e.provisoire)publierTexte(hash,attente);
        fs.linkSync(source,image);
        fs.unlinkSync(source);
        nouvelles++;
      }
      if(!e.definitive)fs.linkSync(attente,recue);
      if(e.provisoire||!e.definitive)fs.unlinkSync(attente);
      terminees++;
    }
    return {action,nom,images,terminees,nouvelles,complet:terminees===images};
  }finally{if(travail)fs.rmSync(travail,{recursive:true,force:true})}
};
