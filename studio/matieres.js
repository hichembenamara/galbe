function cuireMatiere(objets,o,etape,compter){
  const refus=message=>{throw Error('Cuisson de matière refusée — '+message)};
  function champs(v,permis){
    if(!v||Object.prototype.toString.call(v)!=='[object Object]')refus('objet JSON attendu.');
    for(const k of Object.keys(v))if(!permis.includes(k))refus('champ inconnu « '+k.slice(0,60)+' ».');
  }
  function nombre(v,min,max,entier=false){
    if(!Number.isFinite(v)||v<min||v>max||(entier&&!Number.isInteger(v)))refus('nombre hors domaine.');
    return v;
  }
  function identifiant(id){
    if(typeof id!=='string'||!/^[A-Za-z][A-Za-z_0-9]{0,47}$/.test(id))refus('identifiant de nœud invalide.');
    return id;
  }
  champs(etape,['action','objet','largeur','hauteur','remplacer','noeuds','sortie']);
  const {largeur,hauteur,noeuds,sortie}=etape;
  if(etape.action!=='cuireMatiere'||!Number.isSafeInteger(etape.objet)||etape.objet<1||o?.id!==etape.objet||
     !objets.includes(o))refus('objet ou action incorrect.');
  if(!(o.base?.uv instanceof Float32Array)||!o.base.uv.length||o.base.uv.length!==2*o.base.faces?.length)
    refus('carte UV active requise.');
  nombre(largeur,2,1024,true);nombre(hauteur,2,1024,true);
  if(Object.hasOwn(etape,'remplacer')&&typeof etape.remplacer!=='boolean')refus('remplacer doit être booléen.');
  const canaux=['texture','carteRugosite','carteNormale'];
  if(!etape.remplacer&&canaux.some(c=>o[c]))refus('une carte existe déjà.');
  if(!Array.isArray(noeuds)||!noeuds.length||noeuds.length>64)refus('entre 1 et 64 nœuds attendus.');
  const cout=largeur*hauteur*(noeuds.length+3),octets=largeur*hauteur*9;
  if(cout>8e6)refus('budget de 8 millions d’opérations dépassé.');
  const images=new Set();
  for(const autre of objets)if(autre!==o)for(const canal of canaux)if(autre[canal])images.add(autre[canal]);
  for(const autre of objets)for(const carte of [autre.carteMetal,autre.carteEmission])if(carte)images.add(carte);
  let total=octets;
  for(const image of images)total+=tailleTexture(image);
  if(total>24*1024*1024)refus('textures limitées à 24 Mio par scène.');

  // L’ordre des types et des champs correspond aux enregistrements du moteur Rattle.
  const schemas={
    constante:['valeur'],bruit:['frequence','graine'],voronoi:['frequence','graine'],
    onde:['cyclesU','cyclesV','phase','modulation','force'],melange:['a','b','facteur'],
    produit:['a','b'],rampe:['a','min','max'],somme:['a','b']
  };
  const types=Object.keys(schemas),bornes={
    valeur:[0,1],frequence:[1,128,true],graine:[0,0xffffffff,true],cyclesU:[-128,128,true],
    cyclesV:[-128,128,true],phase:[-16,16],force:[-16,16],min:[0,1],max:[0,1]
  };
  const restants=new Map();
  for(const n of noeuds){
    const opcode=types.indexOf(n?.type);
    if(opcode<0)refus('type de nœud inconnu.');
    const cles=schemas[n.type],id=identifiant(n.id);
    champs(n,['id','type',...cles]);
    if(restants.has(id))refus('identifiant de nœud en double « '+id+' ».');
    const args=cles.map(k=>Object.hasOwn(bornes,k)?nombre(n[k],...bornes[k]):identifiant(n[k]));
    if(n.type==='rampe'&&n.min===n.max)refus('seuils de rampe confondus.');
    restants.set(id,[opcode,...args]);
  }
  champs(sortie,['couleur','rugosite','relief','force','couleurs']);
  const sorties=[sortie.couleur,sortie.rugosite,sortie.relief].map(identifiant);
  for(const args of [...restants.values(),sorties])for(const arg of args)
    if(typeof arg==='string'&&!restants.has(arg))refus('référence inconnue « '+arg+' ».');
  const force=nombre(sortie.force,0,8),couleurs=[];
  if(!Array.isArray(sortie.couleurs)||sortie.couleurs.length!==2)refus('deux couleurs sRGB attendues.');
  for(const rgb of sortie.couleurs){
    if(!Array.isArray(rgb)||rgb.length!==3)refus('trois composantes sRGB attendues.');
    for(const v of rgb)couleurs.push(nombre(v,0,255,true));
  }

  const indices=new Map(),programme=new Float64Array(12*(noeuds.length+1));
  while(restants.size){
    const avant=restants.size;
    for(const [id,args] of restants){
      if(args.some(v=>typeof v==='string'&&!indices.has(v)))continue;
      const position=indices.size;
      programme.set(args.map(v=>typeof v==='string'?indices.get(v):v),12*position);
      indices.set(id,position);restants.delete(id);
      break;
    }
    if(restants.size===avant)refus('cycle dans le graphe.');
  }
  programme.set([8,...sorties.map(id=>indices.get(id)),force,...couleurs],12*noeuds.length);
  compter(cout);
  const pixels=motifsRattle(largeur,hauteur,programme);
  if(!(pixels instanceof Uint8Array)||pixels.length!==octets)refus('pixels Rattle invalides.');
  const taille=largeur*hauteur*3;
  let objet=o;
  for(const [i,canal] of canaux.entries()){
    objet=appliquerTexture(objet,{largeur,hauteur,pixels:pixels.slice(i*taille,(i+1)*taille)},canal);
  }
  return {objet,rapport:{largeur,hauteur,noeuds:noeuds.length,octets}};
}
