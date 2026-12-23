function ecrireAVI(fd,largeur,hauteur,fps,nombre,pcm,image){
  const entier=(n,max)=>Number.isInteger(n)&&n>=1&&n<=max;
  if(!entier(largeur,1600)||!entier(hauteur,1200))throw Error('Dimensions AVI invalides.');
  if(!entier(fps,60)||48000%fps!==0)throw Error('Cadence AVI incompatible avec le son à 48 kHz.');
  if(!entier(nombre,120))throw Error("Nombre d’images AVI invalide.");
  const echantillons=48000/fps,tailleSon=echantillons*4;
  if(!Buffer.isBuffer(pcm)||pcm.length!==tailleSon*nombre)throw Error('Longueur PCM AVI invalide.');
  if(typeof image!=='function')throw Error('Source vidéo AVI invalide.');
  const ligne=Math.ceil(largeur*3/4)*4,tailleImage=ligne*hauteur;
  const paquet=16+tailleImage+tailleSon,maximum=Math.max(tailleImage,tailleSon);

  function entete(type,taille){
    const b=Buffer.alloc(8);
    b.write(type,0,4,'ascii');
    b.writeUInt32LE(taille,4);
    return b;
  }
  function bloc(type,donnees){
    return Buffer.concat([entete(type,donnees.length),donnees]);
  }
  function liste(type,...blocs){
    return bloc('LIST',Buffer.concat([Buffer.from(type,'ascii'),...blocs]));
  }
  function piste(type,codec,echelle,cadence,longueur,tampon,echantillon){
    const b=Buffer.alloc(56);
    b.write(type,0,4,'ascii');
    b.write(codec,4,4,'ascii');
    b.writeUInt32LE(echelle,20);
    b.writeUInt32LE(cadence,24);
    b.writeUInt32LE(longueur,32);
    b.writeUInt32LE(tampon,36);
    b.writeUInt32LE(0xffffffff,40);
    b.writeUInt32LE(echantillon,44);
    if(type==='vids'){
      b.writeInt16LE(largeur,52);
      b.writeInt16LE(hauteur,54);
    }
    return bloc('strh',b);
  }
  const principal=Buffer.alloc(56);
  principal.writeUInt32LE(Math.round(1000000/fps),0);
  principal.writeUInt32LE(paquet*fps,4);
  principal.writeUInt32LE(0x110,12); // AVIF_HASINDEX | AVIF_ISINTERLEAVED
  principal.writeUInt32LE(nombre,16);
  principal.writeUInt32LE(2,24);
  principal.writeUInt32LE(maximum,28);
  principal.writeUInt32LE(largeur,32);
  principal.writeUInt32LE(hauteur,36);
  const dib=Buffer.alloc(40);
  dib.writeUInt32LE(40,0);
  dib.writeInt32LE(largeur,4);
  dib.writeInt32LE(hauteur,8);
  dib.writeUInt16LE(1,12);
  dib.writeUInt16LE(24,14);
  dib.writeUInt32LE(tailleImage,20);
  const onde=Buffer.alloc(16);
  onde.writeUInt16LE(1,0);
  onde.writeUInt16LE(2,2);
  onde.writeUInt32LE(48000,4);
  onde.writeUInt32LE(192000,8);
  onde.writeUInt16LE(4,12);
  onde.writeUInt16LE(16,14);
  const hdrl=liste('hdrl',bloc('avih',principal),
    liste('strl',piste('vids','DIB ',1,fps,nombre,tailleImage,0),bloc('strf',dib)),
    liste('strl',piste('auds','',4,192000,echantillons*nombre,tailleSon,4),bloc('strf',onde)));
  const movi=4+paquet*nombre,index=Buffer.alloc(32*nombre);
  const octets=12+hdrl.length+8+movi+8+index.length;
  if(octets>=2**31)throw Error('AVI limité à moins de 2 Gio.');
  fs.writeFileSync(fd,Buffer.concat([entete('RIFF',octets-8),Buffer.from('AVI '),hdrl,entete('LIST',movi),Buffer.from('movi')]));
  const rgb=Buffer.alloc(tailleImage);
  const video=entete('00db',tailleImage),audio=entete('01wb',tailleSon);
  function indexer(position,type,decalage,taille){
    index.write(type,position,4,'ascii');
    index.writeUInt32LE(0x10,position+4); // Chaque bloc est décodable indépendamment.
    index.writeUInt32LE(decalage,position+8);
    index.writeUInt32LE(taille,position+12);
  }
  for(let i=0;i<nombre;i++){
    const rgba=image(i);
    if(!ArrayBuffer.isView(rgba)||Object.prototype.toString.call(rgba)!=='[object Uint8ClampedArray]'||
        rgba.length!==largeur*hauteur*4)throw Error('Image RGBA AVI invalide.');
    for(let y=0;y<hauteur;y++){
      let source=y*largeur*4,cible=(hauteur-1-y)*ligne;
      for(let x=0;x<largeur;x++,source+=4,cible+=3){
        if(rgba[source+3]!==255)throw Error('Image AVI non opaque.');
        rgb[cible]=rgba[source+2];
        rgb[cible+1]=rgba[source+1];
        rgb[cible+2]=rgba[source];
      }
    }
    fs.writeFileSync(fd,video);
    fs.writeFileSync(fd,rgb);
    fs.writeFileSync(fd,audio);
    fs.writeFileSync(fd,pcm.subarray(i*tailleSon,(i+1)*tailleSon));
    const offset=4+i*paquet; // idx1 compte à partir du FourCC movi.
    indexer(32*i,'00db',offset,tailleImage);
    indexer(32*i+16,'01wb',offset+8+tailleImage,tailleSon);
  }
  fs.writeFileSync(fd,bloc('idx1',index));
  return {octets};
}
