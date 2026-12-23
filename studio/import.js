// Les deux formats conservent les millimètres et l’axe Z du fichier.
const nombreImport=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const sommetsImport=300000, trianglesImport=200000;

function coordonneesImport(champs,taille,limite,format){
  const valeurs=champs.map(Number);
  if(champs.length!==taille||champs.some(x=>!nombreImport.test(x))||
     valeurs.some(x=>!Number.isFinite(x)||Math.abs(x)>limite))
    throw Error('Coordonnée '+format+' invalide.');
  return valeurs;
}

function indiceOBJ(champ,taille){
  const n=Number(champ),i=n<0?taille+n:n-1;
  if(!/^[+-]?\d+$/.test(champ)||!Number.isSafeInteger(n)||n===0||i<0||i>=taille)
    throw Error('Indice OBJ hors limites.');
  return i;
}

function lireOBJ(texte,polygones=false){
  if(typeof texte!=='string'||texte.length>128*1024**2)throw Error('Texte OBJ invalide ou trop volumineux.');
  const pos=[],faces=[],texture=[],coins=[];
  let normales=0,avecUV=false,origine;
  for(const [ligne] of texte.matchAll(/[^\n]+/g)){
    const contenu=ligne.split('#',1)[0].trim();
    if(!contenu)continue;
    if(contenu.length>1024&&!(polygones&&contenu.length<=4096&&/^f\s/.test(contenu)))throw Error('Ligne OBJ trop longue.');
    const [tag,...champs]=contenu.split(/\s+/);
    switch(tag){
      case 'g': case 'o': case 's':
        break;
      case 'v':
        if(pos.length===3*sommetsImport)throw Error('OBJ limité à 300 000 sommets.');
        pos.push(...coordonneesImport(champs,3,1e6,'OBJ'));
        break;
      case 'vt':
        if(texture.length===6*trianglesImport)throw Error('Trop de coordonnées UV dans l’OBJ.');
        texture.push(...coordonneesImport(champs,2,1024,'UV'));
        break;
      case 'vn':
        if(normales===3*trianglesImport)throw Error('Trop de normales dans l’OBJ.');
        coordonneesImport(champs,3,1e6,'de normale OBJ');
        normales++;
        break;
      case 'f': {
        const n=champs.length;
        if(n!==3&&!polygones)throw Error('Faces OBJ triangulaires attendues.');
        if(n<3||n>64)throw Error('Face OBJ de 3 à 64 coins attendue.');
        if(faces.length/3+n-2>trianglesImport)throw Error('OBJ limité à 200 000 triangles.');
        const debut=faces.length;
        for(const champ of champs){
          const [p,t,n,...reste]=champ.split('/');
          if(reste.length||t===''&&n===undefined||n==='')throw Error('Coin OBJ invalide.');
          faces.push(indiceOBJ(p,pos.length/3));
          if(n!==undefined)indiceOBJ(n,normales);
          const indice=t?indiceOBJ(t,texture.length/2):-1;
          coins.push(indice);
          avecUV||=indice>=0;
        }
        if(n>3){
          origine??=originePolygonesOBJ(debut/3);
          const sommets=faces.splice(debut,n),textures=coins.splice(debut,n);
          const rangs=triangulerPolygoneOBJ(pos,sommets,true);
          origine.ajouter(n,rangs);
          for(const k of rangs){faces.push(sommets[k]);coins.push(textures[k])}
        }else if(origine)origine.ajouter(3,[0,1,2]);
        break;
      }
      default:
        throw Error('Directive OBJ non prise en charge : '+tag+'.');
    }
  }

  if(origine&&avecUV&&coins.includes(-1))throw Error('OBJ polygonal : donner des UV à tous les coins ou à aucun.');
  const mesh=preparer(Float64Array.from(pos),Uint32Array.from(faces),true);
  if(origine)mesh.attributs=origine.attributs(mesh);
  if(!avecUV)return mesh;

  // Un coin sans UV occupe sa place, comme lors de la réunion d’une scène.
  const uv=new Float32Array(2*faces.length),coutures=new Uint8Array(faces.length);
  const premieres=new Map(),ruptures=new Set();
  for(let i=0;i<coins.length;i++)if(coins[i]>=0){
    uv[2*i]=texture[2*coins[i]];
    uv[2*i+1]=texture[2*coins[i]+1];
  }
  for(let i=0;i<faces.length;i++){
    const cle=areteUV(faces,i),j=premieres.get(cle);
    if(j===undefined)premieres.set(cle,i);
    else if(!areteContinueUV(faces,uv,i,j))ruptures.add(cle);
  }
  if(ruptures.size)for(let i=0;i<faces.length;i++)coutures[i]=+ruptures.has(areteUV(faces,i));
  return {...mesh,uv,coutures};
}

function lireSTL(octets){
  if(!(octets instanceof Uint8Array)||octets.length>96*1024**2)
    throw Error('Fichier STL invalide ou trop volumineux.');
  const vue=new DataView(octets.buffer,octets.byteOffset,octets.byteLength);
  const triangles=octets.length>=84?vue.getUint32(80,true):0;
  const pos=[],faces=[],sommets=new Map();
  function ajouter(point){
    if(point.some(x=>!Number.isFinite(x)||Math.abs(x)>1e6))throw Error('Coordonnée STL invalide.');
    const cle=point.join(',');
    let i=sommets.get(cle);
    if(i===undefined){
      i=sommets.size;
      if(i===sommetsImport)throw Error('STL limité à 300 000 sommets.');
      sommets.set(cle,i);
      pos.push(...point);
    }
    faces.push(i);
  }
  // La longueur identifie aussi les STL binaires dont l’entête commence par « solid ».
  if(octets.length===84+50*triangles){
    if(triangles>trianglesImport)throw Error('STL limité à 200 000 triangles.');
    const triplet=p=>[vue.getFloat32(p,true),vue.getFloat32(p+4,true),vue.getFloat32(p+8,true)];
    for(let i=0,p=84;i<triangles;i++,p+=50){
      if(!triplet(p).every(Number.isFinite))throw Error('Normale STL invalide.');
      for(let j=12;j<=36;j+=12)ajouter(triplet(p+j));
    }
  }else{
    let texte;
    try{texte=new TextDecoder('utf-8',{fatal:true}).decode(octets)}
    catch{throw Error('Longueur STL binaire ou encodage STL ASCII invalide.')}
    const lignes=texte.matchAll(/[^\r\n]+/g);
    const lireLigne=()=>{
      for(const [ligne] of lignes){
        const propre=ligne.trim();
        if(propre.length>1024||propre.includes('\0'))throw Error('Ligne STL ASCII invalide.');
        if(propre)return propre.replace(/\s+/g,' ');
      }
      return '';
    };
    const attendu=mot=>{
      if(lireLigne().toLowerCase()!==mot)throw Error('Structure STL ASCII invalide.');
    };
    const valeurs=(ligne,prefixe)=>{
      const champs=ligne.split(/\s+/);
      if(champs.splice(0,prefixe.split(' ').length).join(' ').toLowerCase()!==prefixe)
        throw Error('Structure STL ASCII invalide.');
      return coordonneesImport(champs,3,1e6,'STL');
    };
    if(!/^solid(?:\s|$)/i.test(lireLigne()))throw Error('En-tête STL invalide.');
    let ligne=lireLigne();
    while(!/^endsolid(?:\s|$)/i.test(ligne)){
      if(faces.length===3*trianglesImport)throw Error('STL limité à 200 000 triangles.');
      valeurs(ligne,'facet normal');
      attendu('outer loop');
      for(let i=0;i<3;i++)ajouter(valeurs(lireLigne(),'vertex'));
      attendu('endloop');
      attendu('endfacet');
      ligne=lireLigne();
    }
    if(lireLigne())throw Error('Texte inattendu après endsolid.');
  }
  return preparer(Float64Array.from(pos),Uint32Array.from(faces),true);
}
