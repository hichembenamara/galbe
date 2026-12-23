// Une texture partagée entre objets ne compte qu’une fois dans le fichier et l’historique.
function tailleTexture(t){
  if(![t?.largeur,t?.hauteur].every(n=>Number.isInteger(n)&&n>=1&&n<=2048))
    throw Error('Dimensions de texture invalides (1 à 2 048 px).');
  return t.largeur*t.hauteur*3;
}

function lireTexture(t){
  const n=tailleTexture(t);
  if(Object.keys(t).length!==3||typeof t.pixels!=='string'||t.pixels.length!==n/3*4||/[^A-Za-z0-9+/]/.test(t.pixels))
    throw Error('Pixels de texture invalides.');
  // Le nombre d’octets RVB est multiple de trois. Aucun remplissage base64.
  const pixels=new Uint8Array(n);
  for(let i=0;i<t.pixels.length;i+=32768){
    const chaine=atob(t.pixels.slice(i,i+32768));
    for(let j=0;j<chaine.length;j++)pixels[i/4*3+j]=chaine.charCodeAt(j);
  }
  return {largeur:t.largeur,hauteur:t.hauteur,pixels};
}

function decoderTextures(s){
  if(!Array.isArray(s.objets)||s.objets.length>64||!Array.isArray(s.textures)||!s.textures.length||s.textures.length>5*s.objets.length)
    throw Error('Table de textures invalide.');
  const images=s.textures,utilisees=new Set();
  if(images.reduce((n,t)=>n+tailleTexture(t),0)>24*1024*1024)throw Error('Textures limitées à 24 Mio par scène.');
  for(const o of s.objets)for(const cle of ['texture','carteRugosite','carteNormale','carteMetal','carteEmission']){
    const i=o?.[cle];
    if(i===undefined)continue;
    if(!Number.isInteger(i)||i<0||i>=images.length)throw Error('Référence de texture invalide.');
    if(!utilisees.has(i)){images[i]=lireTexture(images[i]);utilisees.add(i)}
    o[cle]=images[i];
  }
  if(utilisees.size!==images.length)throw Error('Texture sans objet.');
  delete s.textures;
}

function encoderTextures(s){
  const table=new Map(),textures=[];
  function indice(image){
    if(!table.has(image)){
      const {largeur,hauteur,pixels}=image;
      const blocs=[];
      for(let i=0;i<pixels.length;i+=24576)blocs.push(btoa(String.fromCharCode(...pixels.subarray(i,i+24576))));
      table.set(image,textures.length);
      textures.push({largeur,hauteur,pixels:blocs.join('')});
    }
    return table.get(image);
  }
  const objets=s.objets.map(o=>{
    if(!o.texture&&!o.carteRugosite&&!o.carteNormale&&!o.carteMetal&&!o.carteEmission)return o;
    const copie={...o};
    if(o.texture)copie.texture=indice(o.texture);
    if(o.carteRugosite)copie.carteRugosite=indice(o.carteRugosite);
    if(o.carteNormale)copie.carteNormale=indice(o.carteNormale);
    if(o.carteMetal)copie.carteMetal=indice(o.carteMetal);
    if(o.carteEmission)copie.carteEmission=indice(o.carteEmission);
    return copie;
  });
  return {...s,objets,textures};
}

function appliquerTexture(o,texture,cle='texture'){
  if(!texture){
    if(!o[cle])throw Error('Cet objet n’a pas cette texture.');
    const {[cle]:ancienne,...reste}=o;
    return reste;
  }
  let base=o.base;
  if(!base.uv){
    const {size}=bornes(base.pos,true);
    const axe=size.indexOf(0);
    base=projeterUV(base,['yz','xz','xy'][axe]||'boite');
  }
  return {...o,base,[cle]:texture,damier:false};
}

// Les dimensions de l’image source sont bornées avant de la confier au décodeur du navigateur.
function enteteTexture(octets){
  const d=new DataView(octets.buffer,octets.byteOffset,octets.length),n=octets.length;
  const code=i=>d.getUint32(i),le=i=>d.getUint32(i,true);
  function image(type,w,h){
    if(!w||!h||w>16384||h>16384||w*h>32*1024*1024)
      throw Error('Source limitée à 32 mégapixels et 16 384 px par côté.');
    return {type:'image/'+type,w,h};
  }
  if(n>=33&&code(0)===0x89504e47&&code(4)===0x0d0a1a0a&&code(8)===13&&code(12)===0x49484452){
    let fin=33;
    while(fin+12<=n){
      const bloc=code(fin+4);
      if(bloc===0x6163544c)throw Error('Utiliser une image fixe.');
      fin+=code(fin)+12;
      if(bloc===0x49454e44&&fin===n)return image('png',code(16),code(20));
    }
  }
  if(n>=12&&d.getUint16(0)===0xffd8&&d.getUint16(n-2)===0xffd9){
    for(let i=2;i+9<n&&octets[i]===255;){
      while(octets[i]===255)i++;
      if(i+8>=n)break;
      const marque=octets[i++],taille=d.getUint16(i);
      if(taille<2||i+taille>n||marque===0xda)break;
      if([0xc0,0xc1,0xc2].includes(marque)&&taille>=8)return image('jpeg',d.getUint16(i+5),d.getUint16(i+3));
      i+=taille;
    }
  }
  if(n>=25&&code(0)===0x52494646&&le(4)+8===n&&code(8)===0x57454250){
    for(let i=12;i+8<=n;){
      const type=code(i),taille=le(i+4),p=i+8;
      if(p+taille>n)break;
      if(type===0x56503858&&taille===10){
        if(octets[p]&2)throw Error('Utiliser une image fixe.');
        image('webp',1+(le(p+4)&0xffffff),1+(le(p+6)>>>8));
      }
      if(type===0x56503820&&taille>=10)return image('webp',d.getUint16(p+6,true)&16383,d.getUint16(p+8,true)&16383);
      if(type===0x5650384c&&taille>=5)return image('webp',1+(le(p+1)&16383),1+((le(p+1)>>>14)&16383));
      i=p+taille+(taille%2);
    }
  }
  throw Error('Choisir un fichier PNG, JPEG ou WebP fixe et complet.');
}

async function importerTexture(fichier,donneesBrutes=false){
  if(!fichier.size||fichier.size>24*1024*1024)throw Error('Image vide ou supérieure à 24 Mio.');
  const source=await fichier.arrayBuffer();
  if(donneesBrutes){
    const png=analyserPNG(new Uint8Array(source)),data=new Uint8Array(png.taille);
    if(donneesBrutes==='normale'&&png.canaux<3)throw Error('Une carte de normales exige un PNG RVB ou RVBA.');
    const lecteur=new Blob(png.blocs).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
    let position=0;
    try{
      for(;;){
        const {value,done}=await lecteur.read();
        if(done)break;
        data.set(value,position);position+=value.length;
      }
    }catch{
      lecteur.cancel().catch(()=>{});
      throw Error('Flux PNG endommagé ou trop long.');
    }
    return pixelsPNG(png,data.subarray(0,position),true);
  }
  const {type,w,h}=enteteTexture(new Uint8Array(source));
  let bitmap;
  try{
    bitmap=await createImageBitmap(new Blob([source],{type}));
    const {width,height}=bitmap;
    if(!(width===w&&height===h||width===h&&height===w))throw Error();
    const e=Math.min(1,2048/Math.max(width,height));
    const largeur=Math.max(1,Math.round(width*e)),hauteur=Math.max(1,Math.round(height*e));
    const toile=document.createElement('canvas');
    toile.width=largeur;toile.height=hauteur;
    const ctx=toile.getContext('2d');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,largeur,hauteur);
    ctx.drawImage(bitmap,0,0,largeur,hauteur);
    const {data}=ctx.getImageData(0,0,largeur,hauteur),pixels=new Uint8Array(largeur*hauteur*3);
    for(let i=0,j=0;i<data.length;i+=4){
      pixels[j++]=data[i];pixels[j++]=data[i+1];pixels[j++]=data[i+2];
    }
    return {largeur,hauteur,pixels};
  }catch{throw Error('Impossible de décoder cette image. Vérifier le fichier et son format.')}
  finally{bitmap?.close()}
}

function toileTexture({largeur,hauteur,pixels},rugosite=false){
  const c=document.createElement('canvas');
  c.width=largeur;c.height=hauteur;
  const ctx=c.getContext('2d'),image=ctx.createImageData(largeur,hauteur);
  for(let i=0,j=0;i<pixels.length;i+=3){
    if(rugosite==='metal'){image.data[j++]=pixels[i+2];image.data[j++]=pixels[i+2];image.data[j++]=pixels[i+2];image.data[j++]=255;continue;}
    image.data[j++]=pixels[rugosite?i+1:i];image.data[j++]=pixels[i+1];
    image.data[j++]=pixels[rugosite?i+1:i+2];image.data[j++]=255;
  }
  ctx.putImageData(image,0,0);
  return c;
}
