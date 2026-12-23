// GALBEPAS : deux u32 LE (version, taille JSON), JSON UTF-8 après la signature,
// zéros jusqu'au multiple de 8, plans contigus LE, CRC32 LE de tous les octets précédents.
const signaturePasses=Buffer.from('GALBEPAS');
const couleursPasses=[['premier',Float64Array,3],['fond',Float64Array,3]];
const surfacesPasses=[
  ['profondeur',Float32Array,1],['normale',Float32Array,3],['objet',Uint32Array,1],['matiere',Uint16Array,1]
];
const formatsPasses=[
  [...couleursPasses,...surfacesPasses,['couverture',Uint8Array,1]],
  [...couleursPasses,['couverture',Float64Array,1],...surfacesPasses],
  [...couleursPasses,['couverture',Float64Array,1],['premierHDR',Float32Array,3],['fondHDR',Float32Array,3],...surfacesPasses]
].map((plans,i)=>({version:i+1,plans,octetsPixel:plans.reduce((s,[,Type,k])=>s+Type.BYTES_PER_ELEMENT*k,0)}));
function formatPasses(meta){return formatsPasses[meta.hdr===true?2:meta.galbeScene>=12?1:0]}
const limiteMetaPasses=2*1024*1024;
const littleEndianPasses=new Uint8Array(new Uint16Array([1]).buffer)[0]===1;

function optiqueRendu({ouverture,miseAuPoint,miseAuPointFin},vue,echantillons,images=1){
  if(ouverture===undefined&&miseAuPoint===undefined&&miseAuPointFin===undefined)return {};
  const distance=v=>Number.isFinite(v)&&v>=.01&&v<=10000000;
  if(!Number.isFinite(ouverture)||ouverture<.5||ouverture>128||!distance(miseAuPoint))
    throw Error('Ouverture de 0,5 à 128 et mise au point de 0,01 à 10 000 000 mm requises ensemble.');
  if(vue!=='camera'||![4,12,96].includes(echantillons))throw Error('La profondeur de champ exige la vue caméra et 4, 12 ou 96 échantillons.');
  if(miseAuPointFin===undefined)return {ouverture,miseAuPoint};
  if(images<2||!distance(miseAuPointFin))throw Error('La mise au point finale exige une distance valide et au moins deux images.');
  return {ouverture,miseAuPoint,miseAuPointFin};
}

function verifierMetaPasses(m){
  const entier=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
  const nom=v=>typeof v==='string'&&v.length>=1&&v.length<=80;
  const champs=(o,cles)=>o&&typeof o==='object'&&Object.keys(o).length===cles.length&&cles.every(k=>Object.hasOwn(o,k));
  if(!champs(m,['largeur','hauteur','vue','temps','echantillons','transparent','galbeScene','revision','matieres',...m?.hdr===true?['hdr']:[],
    ...m&&Object.hasOwn(m,'ouverture')?['ouverture','miseAuPoint']:[]])||
    !entier(m.largeur,32,1600)||m.hauteur!==Math.round(m.largeur*.75)||
    !['iso','face','dessus','droite','planche','camera','enregistree'].includes(m.vue)||
    !Number.isFinite(m.temps)||m.temps<0||m.temps>10||![1,4,12,96].includes(m.echantillons)||
    typeof m.transparent!=='boolean'||!entier(m.galbeScene,1,21)||
    !(m.revision===null||entier(m.revision,0,Number.MAX_SAFE_INTEGER))||
    !Array.isArray(m.matieres)||!entier(m.matieres.length,1,1088))throw Error('Métadonnées de passes invalides.');
  optiqueRendu(m,m.vue,m.echantillons);
  const indices=new Set(),noms=new Map();
  for(const e of m.matieres){
    if(!champs(e,['objet','nom','indice','matiere',...m.galbeScene>=17&&e?.emissive===true?['emissive']:[],...m.galbeScene>=17&&e?.translucide===true?['translucide']:[]])||!entier(e.objet,1,1e9)||!nom(e.nom)||
      !entier(e.indice,0,16)||!nom(e.matiere)||indices.has(e.objet*17+e.indice)||
      (noms.has(e.objet)&&noms.get(e.objet)!==e.nom))throw Error('Table des matières de passes invalide.');
    indices.add(e.objet*17+e.indice);
    noms.set(e.objet,e.nom);
  }
}

function debutPlansPasses(tailleJSON){return Math.ceil((16+tailleJSON)/8)*8}

function vuesPasses(meta,octets,debut){
  const p={meta},n=meta.largeur*meta.hauteur;
  for(const [nom,Type,k] of formatPasses(meta).plans){
    const vue=new Type(octets.buffer,octets.byteOffset+debut,n*k);
    p[nom]=vue;
    debut+=vue.byteLength;
  }
  return p;
}

function creerPasses(meta){
  verifierMetaPasses(meta);
  const debut=debutPlansPasses(Buffer.byteLength(JSON.stringify(meta)));
  const octets=Buffer.alloc(debut+meta.largeur*meta.hauteur*formatPasses(meta).octetsPixel+4);
  return vuesPasses(meta,octets,debut);
}

function verifierPixelsPasses(p){
  const {meta,premier,fond,profondeur,normale,objet,matiere,couverture}=p;
  const n=meta.largeur*meta.hauteur,N=meta.echantillons;
  for(const [nom,Type,k] of formatPasses(meta).plans)
    if(!(p[nom] instanceof Type)||p[nom].length!==n*k)throw Error('Plan de passes invalide : '+nom);
  for(let i=0;i<n;i++){
    const c=couverture[i],id=objet[i],j=i*3;
    if(!(c>=0&&c<=N)||(id?c===0:c>N-1))throw Error('Couverture de passes incohérente.');
    for(let k=j;k<j+3;k++){
      const a=premier[k],b=fond[k];
      if(!(a>=-1e-8&&a<=128&&b>=-1e-8&&b<=128)||(c===0&&a!==0)||(c===N&&b!==0))
        throw Error('Couleur de passes invalide.');
      if(meta.hdr){
        const x=p.premierHDR[k],y=p.fondHDR[k];
        if(!(Number.isFinite(x)&&x>=0&&Number.isFinite(y)&&y>=0)||(c===0&&x!==0)||(c===N&&y!==0))
          throw Error('Radiance de passes invalide.');
      }
    }
    const x=normale[j],y=normale[j+1],z=normale[j+2],d=profondeur[i];
    if(id===0){
      if(matiere[i]!==0||d!==0||x!==0||y!==0||z!==0)throw Error('Rayon de fond incohérent.');
    }else if(meta.matieres[matiere[i]-1]?.objet!==id||!(Number.isFinite(d)&&d>0)||
      !(Math.abs(x*x+y*y+z*z-1)<=1e-4))throw Error('Impact de passes incohérent.');
  }
}

// Les TypedArray suivent l'ordre natif. Inverser les plans uniquement sur une machine big-endian.
function inverserPlansPasses(p){
  for(const [nom,Type] of formatPasses(p.meta).plans){
    const vue=p[nom],b=Buffer.from(vue.buffer,vue.byteOffset,vue.byteLength);
    switch(Type.BYTES_PER_ELEMENT){case 8:b.swap64();break;case 4:b.swap32();break;case 2:b.swap16();}
  }
}

function encoderPasses(p){
  verifierMetaPasses(p.meta);
  verifierPixelsPasses(p);
  const json=Buffer.from(JSON.stringify(p.meta)),debut=debutPlansPasses(json.length);
  const format=formatPasses(p.meta),n=p.meta.largeur*p.meta.hauteur,taille=debut+n*format.octetsPixel+4;
  // Les vues créées ou lues occupent déjà la zone utile du fichier.
  let reutiliser=littleEndianPasses&&p.premier.buffer.byteLength===taille,position=debut;
  for(const [nom] of format.plans){
    const v=p[nom];
    reutiliser=reutiliser&&v.buffer===p.premier.buffer&&v.byteOffset===position;
    position+=v.byteLength;
  }
  const b=reutiliser?Buffer.from(p.premier.buffer):Buffer.alloc(taille);
  if(!reutiliser){
    const copie=vuesPasses(p.meta,b,debut);
    for(const [nom] of format.plans)copie[nom].set(p[nom]);
    if(!littleEndianPasses)inverserPlansPasses(copie);
  }
  signaturePasses.copy(b);
  b.writeUInt32LE(format.version,8);
  b.writeUInt32LE(json.length,12);
  json.copy(b,16);
  b.fill(0,16+json.length,debut);
  b.writeUInt32LE(crc32(b.subarray(0,-4)),taille-4);
  return b;
}

function lirePasses(chemin){
  const avant=fs.lstatSync(chemin,{bigint:true});
  if(!avant.isFile())throw Error('Les passes doivent être un fichier ordinaire.');
  const fd=fs.openSync(chemin,fs.constants.O_RDONLY|fs.constants.O_NONBLOCK|(fs.constants.O_NOFOLLOW??0));
  try{
    const info=fs.fstatSync(fd,{bigint:true});
    if(!fs.constants.O_NOFOLLOW){
      // Windows n'expose pas O_NOFOLLOW. Contrôler aussi le nom après l'ouverture.
      const apres=fs.lstatSync(chemin,{bigint:true});
      if(!apres.isFile()||apres.dev!==info.dev||apres.ino!==info.ino)
        throw Error('Fichier de passes remplacé pendant l’ouverture.');
    }
    const taille=Number(info.size);
    if(!info.isFile()||info.dev!==avant.dev||info.ino!==avant.ino||
      taille<20||taille>debutPlansPasses(limiteMetaPasses)+1600*1200*formatsPasses.at(-1).octetsPixel+4)
      throw Error('Fichier de passes remplacé ou taille invalide.');
    const remplir=(b,debut=0)=>{
      while(debut<b.length){
        const lus=fs.readSync(fd,b,debut,b.length-debut,null);
        if(!lus)throw Error('Fichier de passes tronqué.');
        debut+=lus;
      }
    };
    const entete=Buffer.alloc(16);
    remplir(entete);
    const version=entete.readUInt32LE(8),tailleJSON=entete.readUInt32LE(12),debut=debutPlansPasses(tailleJSON);
    if(!entete.subarray(0,8).equals(signaturePasses)||!formatsPasses[version-1]||
      tailleJSON<2||tailleJSON>limiteMetaPasses||debut+4>taille)throw Error('En-tête de passes invalide.');
    const prefixe=Buffer.alloc(debut);
    entete.copy(prefixe);
    remplir(prefixe,16);
    if(prefixe.subarray(16+tailleJSON).some(v=>v!==0))throw Error('Alignement de passes invalide.');
    const meta=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(prefixe.subarray(16,16+tailleJSON)));
    verifierMetaPasses(meta);
    const format=formatPasses(meta);
    if(version!==format.version)throw Error('En-tête de passes incompatible avec la version de scène.');
    if(taille!==debut+meta.largeur*meta.hauteur*format.octetsPixel+4)throw Error('Taille des plans de passes invalide.');
    const octets=Buffer.allocUnsafeSlow(taille);
    prefixe.copy(octets);
    remplir(octets,debut);
    if(fs.readSync(fd,entete,0,1,null)||octets.readUInt32LE(taille-4)!==crc32(octets.subarray(0,-4)))
      throw Error('Intégrité du fichier de passes invalide.');
    const p=vuesPasses(meta,octets,debut);
    if(!littleEndianPasses)inverserPlansPasses(p);
    verifierPixelsPasses(p);
    return p;
  }finally{fs.closeSync(fd)}
}
