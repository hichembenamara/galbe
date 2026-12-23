function encoderEXR(largeur,hauteur,rgba){
  const dimension=(n,max)=>Number.isInteger(n)&&n>=1&&n<=max;
  if(!dimension(largeur,1600)||!dimension(hauteur,1200))throw Error('Dimensions EXR invalides.');
  if(!ArrayBuffer.isView(rgba)||Object.prototype.toString.call(rgba)!=='[object Float32Array]'||
      rgba.length!==4*largeur*hauteur)throw Error('Tampon RGBA Float32 EXR invalide.');

  const debut=Buffer.alloc(8);
  debut.writeUInt32LE(20000630,0);
  debut.writeUInt32LE(2,4);
  const attributs=[debut];
  function attribut(nom,type,valeur){
    const taille=Buffer.alloc(4);
    taille.writeUInt32LE(valeur.length);
    attributs.push(Buffer.from(nom+'\0'+type+'\0','ascii'),taille,valeur);
  }
  const canaux=[];
  for(const nom of 'ABGR'){
    const description=Buffer.alloc(16);
    description.writeInt32LE(2,0); // FLOAT, pLinear et trois octets réservés à zéro.
    description.writeInt32LE(1,8);
    description.writeInt32LE(1,12);
    canaux.push(Buffer.from(nom+'\0','ascii'),description);
  }
  canaux.push(Buffer.alloc(1));
  attribut('channels','chlist',Buffer.concat(canaux));
  attribut('compression','compression',Buffer.alloc(1));
  const fenetre=Buffer.alloc(16);
  fenetre.writeInt32LE(largeur-1,8);
  fenetre.writeInt32LE(hauteur-1,12);
  attribut('dataWindow','box2i',fenetre);
  attribut('displayWindow','box2i',fenetre);
  attribut('lineOrder','lineOrder',Buffer.alloc(1));
  const un=Buffer.alloc(4);
  un.writeFloatLE(1);
  attribut('pixelAspectRatio','float',un);
  attribut('screenWindowCenter','v2f',Buffer.alloc(8));
  attribut('screenWindowWidth','float',un);
  attributs.push(Buffer.alloc(1));
  const entete=Buffer.concat(attributs);
  const octetsLigne=16*largeur,debutLignes=entete.length+8*hauteur;
  const fichier=Buffer.allocUnsafe(debutLignes+hauteur*(8+octetsLigne));
  entete.copy(fichier);
  let position=debutLignes;
  for(let y=0;y<hauteur;y++){
    fichier.writeBigUInt64LE(BigInt(position),entete.length+8*y);
    position=fichier.writeInt32LE(y,position);
    position=fichier.writeInt32LE(octetsLigne,position);
    for(let canal=3;canal>=0;canal--){
      for(let x=0;x<largeur;x++){
        const valeur=rgba[4*(y*largeur+x)+canal];
        if(!Number.isFinite(valeur)||(canal===3&&(valeur<0||valeur>1)))throw Error('Valeur RGBA EXR invalide.');
        position=fichier.writeFloatLE(valeur,position);
      }
    }
  }
  return fichier;
}
