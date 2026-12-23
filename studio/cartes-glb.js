// Les vues PNG sont analysées ensemble puis décompressées une par une, sans canvas.
async function lireCartesGLB({doc,vue}){
  const erreur=message=>{throw Error('Cartes GLB : '+message+'.')};
  const objet=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
  const indice=i=>Number.isSafeInteger(i)&&i>=0;
  function liste(cle){
    const t=doc[cle];
    if(t===undefined)return [];
    if(!Array.isArray(t)||t.length>65536)erreur('liste '+cle+' invalide');
    return t;
  }
  const sources=new Map();
  let volumePNG=0,volumeRVB=0;
  const images=liste('images').map(image=>{
    if(!objet(image)||image.uri!==undefined||image.mimeType!=='image/png'||!indice(image.bufferView)||image.extensions!==undefined)
      erreur('image PNG embarquée requise');
    const index=image.bufferView,v=doc.bufferViews?.[index];
    if(v?.byteStride!==undefined||v?.target!==undefined||v?.extensions!==undefined)erreur('bufferView d’image incompatible');
    if(!sources.has(index)){
      const octets=vue(index);
      // Borner aussi la lecture des chunks, même si plusieurs vues du BIN se recouvrent.
      volumePNG+=octets.length;
      if(volumePNG>16*1024**2)erreur('fichiers PNG limités à 16 Mio cumulés');
      const png=analyserPNG(octets);
      if(png.canaux!==3)erreur('PNG RVB 8 bits sans alpha requis');
      volumeRVB+=3*png.largeur*png.hauteur;
      if(volumeRVB>12*1024**2)erreur('pixels RVB limités à 12 Mio cumulés');
      sources.set(index,{png});
    }
    return sources.get(index);
  });
  const samplers=liste('samplers');
  for(const s of samplers){
    if(!objet(s)||s.extensions!==undefined||![undefined,9729].includes(s.magFilter)||![undefined,9729].includes(s.minFilter)||
      ![undefined,10497].includes(s.wrapS)||![undefined,10497].includes(s.wrapT))erreur('filtrage linéaire et répétition requis');
  }
  const textures=liste('textures').map(t=>{
    if(!objet(t)||t.extensions!==undefined||!indice(t.source)||t.source>=images.length||
      t.sampler!==undefined&&(!indice(t.sampler)||t.sampler>=samplers.length))erreur('source, extension ou sampler de texture invalide');
    return images[t.source];
  });
  for(const source of sources.values()){
    const png=source.png,data=new Uint8Array(png.taille);
    const lecteur=new Blob(png.blocs).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
    let position=0;
    try{
      for(;;){
        const {value,done}=await lecteur.read();
        if(done)break;
        if(value.length>data.length-position)erreur('flux PNG trop long');
        data.set(value,position);
        position+=value.length;
      }
    }catch{
      lecteur.cancel().catch(()=>{});
      erreur('flux PNG endommagé ou trop long');
    }
    source.carte=pixelsPNG(png,data.subarray(0,position),true);
    delete source.png;
  }
  return function cartes(m){
    const p=m.pbrMetallicRoughness??{},resultat={};
    if(m.occlusionTexture!==undefined)erreur('texture d’occlusion non prise en charge');
    for(const [cle,info] of [['texture',p.baseColorTexture],['carteNormale',m.normalTexture],['carteRugosite',p.metallicRoughnessTexture],['carteEmission',m.emissiveTexture]]){
      if(info===undefined)continue;
      if(!objet(info)||!indice(info.index)||info.index>=textures.length)erreur('indice de texture invalide');
      if(info.extensions!==undefined||info.texCoord!==undefined&&info.texCoord!==0)erreur('seules les coordonnées TEXCOORD_0 sans transformation sont prises en charge');
      if(cle==='carteNormale'&&info.scale!==undefined&&info.scale!==1)erreur('échelle de normales non prise en charge');
      if(cle==='texture'&&p.baseColorFactor!==undefined&&(!Array.isArray(p.baseColorFactor)||
        [0,1,2].some(i=>p.baseColorFactor[i]!==1)))erreur('teinte de texture non prise en charge');
      const source=textures[info.index];
      if(cle==='carteRugosite'){
        if(source.bleuNeutre===undefined){
          const pixels=source.carte.pixels;
          source.bleuNeutre=true;source.vertNeutre=true;
          for(let i=0;i<pixels.length&&(source.bleuNeutre||source.vertNeutre);i+=3){
            if(pixels[i+1]!==255)source.vertNeutre=false;
            if(pixels[i+2]!==255)source.bleuNeutre=false;
          }
        }
        // glTF combine les canaux. Les extras Galbe distinguent une carte neutre d’une carte absente.
        if(!source.bleuNeutre||m.extras?.galbeCarteMetal===true)resultat.carteMetal=source.carte;
        if(source.vertNeutre&&m.extras?.galbeCarteMetal===true&&m.extras?.galbeCarteRugosite===false)continue;
      }
      resultat[cle]=source.carte;
    }
    return resultat;
  };
}
