// Lecteur GLB 2.0 partagé. Toutes les adresses ci-dessous sont relatives au bloc BIN.
function lireConteneurGLB(octets){
  const limite=96*1024**2;
  function verifier(condition,message){
    if(!condition)throw Error('GLB : '+message+'.');
  }
  function entier(n){return Number.isSafeInteger(n)&&n>=0}
  function objet(o){return o!==null&&typeof o==='object'&&!Array.isArray(o)}
  function tableau(a,nom){
    if(a===undefined)return [];
    verifier(Array.isArray(a)&&a.length<=65536,'liste '+nom+' invalide ou trop longue');
    return a;
  }
  verifier(ArrayBuffer.isView(octets)&&Object.prototype.toString.call(octets)==='[object Uint8Array]'&&
    octets.length>=28&&octets.length<=limite,'taille ou entrée invalide (96 Mio maximum)');
  const donnees=new DataView(octets.buffer,octets.byteOffset,octets.byteLength);
  const u32=offset=>donnees.getUint32(offset,true);
  verifier(u32(0)===0x46546c67&&u32(4)===2&&u32(8)===octets.length,'en-tête GLB 2.0 invalide');
  const json=u32(12),debut=28+json;
  verifier(u32(16)===0x4e4f534a&&json>0&&json%4===0&&json<=12*1024**2&&debut<=octets.length,
    'bloc JSON absent, tronqué ou trop grand');
  const bin=u32(20+json);
  verifier(u32(24+json)===0x004e4942&&bin%4===0&&debut+bin===octets.length,'bloc BIN absent ou longueur incohérente');
  let doc;
  try{
    doc=JSON.parse(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(octets.subarray(20,20+json)));
  }catch{throw Error('GLB : JSON UTF-8 invalide.')}
  verifier(objet(doc)&&doc.asset?.version==='2.0'&&[undefined,'2.0'].includes(doc.asset.minVersion),'version glTF incompatible');
  const utilisees=tableau(doc.extensionsUsed,'extensionsUsed'),requises=tableau(doc.extensionsRequired,'extensionsRequired');
  const nomsUtilises=new Set(utilisees);
  verifier(nomsUtilises.size===utilisees.length&&new Set(requises).size===requises.length&&
    utilisees.every(e=>typeof e==='string')&&requises.every(e=>['KHR_lights_punctual','KHR_materials_emissive_strength'].includes(e)&&nomsUtilises.has(e)),
    'extension requise non prise en charge ou non déclarée');
  const compressions=['KHR_draco_mesh_compression','EXT_meshopt_compression','KHR_meshopt_compression'];
  function sansCompression(extensions){
    verifier(extensions===undefined||objet(extensions)&&compressions.every(n=>!Object.hasOwn(extensions,n)),
      'compression géométrique non prise en charge');
  }
  verifier(compressions.every(n=>!utilisees.includes(n)),'compression géométrique non prise en charge');
  const couleurs=new Set();
  for(const mesh of tableau(doc.meshes,'meshes')){
    for(const primitive of tableau(mesh?.primitives,'primitives')){
      sansCompression(primitive?.extensions);
      if(primitive?.attributes?.COLOR_0!==undefined)couleurs.add(primitive.attributes.COLOR_0);
    }
  }
  verifier(Array.isArray(doc.buffers)&&doc.buffers.length===1&&objet(doc.buffers[0]),'un seul buffer embarqué attendu');
  const buffer=doc.buffers[0],taille=buffer.byteLength;
  verifier(buffer.uri===undefined,'URI de buffer interdite');
  verifier(entier(taille)&&taille>0&&taille<=bin&&bin-taille<4,'taille du buffer incohérente avec BIN');
  for(let i=taille;i<bin;i++)verifier(octets[debut+i]===0,'remplissage BIN non nul');
  const vues=tableau(doc.bufferViews,'bufferViews').map(v=>{
    verifier(objet(v)&&v.buffer===0,'référence au buffer invalide');
    sansCompression(v.extensions);
    const {byteOffset:offset=0,byteLength:longueur,byteStride:pas,target}=v;
    verifier(entier(offset)&&entier(longueur)&&longueur>0&&offset+longueur<=taille,'bufferView hors limites');
    verifier(pas===undefined||entier(pas)&&pas>=4&&pas<=252&&pas%4===0,'byteStride invalide');
    verifier(target===undefined||target===34962||target===34963,'cible de bufferView invalide');
    return {offset,longueur,pas};
  });
  function lireVue(index){
    verifier(entier(index)&&index<vues.length,'indice de bufferView invalide');
    return vues[index];
  }
  function vue(index){
    const {offset,longueur}=lireVue(index);
    return new Uint8Array(octets.buffer,octets.byteOffset+debut+offset,longueur);
  }
  for(const image of tableau(doc.images,'images')){
    verifier(objet(image)&&image.uri===undefined,'URI d’image interdite');
    lireVue(image.bufferView);
  }
  const formats=new Map([[5120,[Int8Array,'getInt8']],[5121,[Uint8Array,'getUint8']],
    [5122,[Int16Array,'getInt16']],[5123,[Uint16Array,'getUint16']],
    [5125,[Uint32Array,'getUint32']],[5126,[Float32Array,'getFloat32']]]);
  const dimensions=new Map([['SCALAR',1],['VEC2',2],['VEC3',3],['VEC4',4],['MAT4',16]]);
  let cumul=0;
  const plans=tableau(doc.accessors,'accessors').map((a,i)=>{
    verifier(objet(a)&&a.sparse===undefined,'accessor sparse ou invalide');
    const normalise=a.normalized===true;
    verifier(a.normalized===undefined||a.normalized===false||normalise&&couleurs.has(i)&&
      ['VEC3','VEC4'].includes(a.type)&&[5121,5123].includes(a.componentType),'accessor normalisé non pris en charge');
    const {type,componentType,byteOffset:offset=0,count}=a,v=lireVue(a.bufferView);
    verifier(dimensions.has(type)&&formats.has(componentType),'type d’accessor non pris en charge');
    const [Table,lire]=formats.get(componentType),dim=dimensions.get(type);
    const largeur=Table.BYTES_PER_ELEMENT,element=dim*largeur,pas=v.pas??element;
    const alignement=type==='MAT4'?4:largeur;
    verifier(entier(offset)&&offset%largeur===0&&(v.offset+offset)%alignement===0&&pas>=element,'alignement ou byteStride incompatible');
    verifier(entier(count)&&count>0&&offset+(count-1)*pas+element<=v.longueur,'accessor hors de sa bufferView');
    for(const borne of [a.min,a.max])if(borne!==undefined)
      verifier(Array.isArray(borne)&&borne.length===dim&&borne.every(Number.isFinite),'bornes d’accessor invalides');
    cumul+=count*element;
    verifier(cumul<=limite,'volume cumulé des accessors supérieur à 96 Mio');
    return {type,componentType,normalise,Table,lire,dim,largeur,count,pas,depart:debut+v.offset+offset};
  });
  const cache=new Map();
  function acces(index,type,composants,normalise=false){
    verifier(entier(index)&&index<plans.length,'indice d’accessor invalide');
    const p=plans[index];
    verifier(type===p.type&&Array.isArray(composants)&&composants.includes(p.componentType),'type d’accessor incompatible avec son usage');
    verifier(p.normalise===normalise,'accessor normalisé incompatible avec son usage');
    if(cache.has(index))return cache.get(index);
    const valeurs=new p.Table(p.count*p.dim);
    let k=0;
    for(let i=0,offset=p.depart;i<p.count;i++,offset+=p.pas){
      for(let j=0;j<p.dim;j++){
        const valeur=donnees[p.lire](offset+j*p.largeur,true);
        verifier(Number.isFinite(valeur),'valeur d’accessor non finie');
        valeurs[k++]=valeur;
      }
    }
    cache.set(index,valeurs);
    return valeurs;
  }
  return {doc,acces,vue};
}
