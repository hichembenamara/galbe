function mixerAudio(pistes,images,fps,lire,plans=[]){
  const taux=48000;
  if(!Number.isInteger(images)||images<1||images>120||!Number.isInteger(fps)||fps<1||fps>60||taux%fps)
    throw Error('Cadence ou nombre d’images audio invalide.');
  const total=images*(taux/fps),mix=new Float32Array(total*2);
  const commun=['debut','duree','gain','pan','attaque','relache'];
  let travail=0,nombrePistes=0;

  function nombre(p,cle,min,max,defaut){
    const v=Object.hasOwn(p,cle)?p[cle]:defaut;
    if(!Number.isFinite(v)||v<min||v>max)throw Error('Valeur audio invalide pour '+cle+'.');
    return v;
  }

  function ouvrirWav(nom){
    if(typeof nom!=='string'||nom.length>255||!/^.+\.wav$/i.test(nom)||/[\\/:\x00-\x1f\x7f]/.test(nom))
      throw Error('Nom de source WAV invalide.');
    if(typeof lire!=='function')throw Error('Lecture WAV indisponible.');
    const b=lire(nom);
    if(!Buffer.isBuffer(b)||b.length<44||b.length>32*1024*1024||
      b.toString('latin1',0,4)!=='RIFF'||b.toString('latin1',8,12)!=='WAVE'||b.readUInt32LE(4)!==b.length-8)
      throw Error('En-tête ou taille WAV invalide.');
    let canaux=0,donnees,blocs=0;
    for(let i=12;i<b.length;){
      if(++blocs>1024||i+8>b.length)throw Error('Liste de blocs WAV invalide.');
      const type=b.toString('latin1',i,i+4),taille=b.readUInt32LE(i+4),debut=i+8,fin=debut+taille;
      i=fin+(taille%2);
      if(i>b.length)throw Error('Bloc WAV tronqué.');
      if(type==='fmt '){
        if(canaux||(taille!==16&&(taille!==18||b.readUInt16LE(debut+16)!==0)))
          throw Error('Bloc de format WAV invalide.');
        canaux=b.readUInt16LE(debut+2);
        if(b.readUInt16LE(debut)!==1||![1,2].includes(canaux)||b.readUInt32LE(debut+4)!==taux||
          b.readUInt32LE(debut+8)!==taux*canaux*2||b.readUInt16LE(debut+12)!==canaux*2||b.readUInt16LE(debut+14)!==16)
          throw Error('WAV PCM 16 bits mono ou stéréo à 48 kHz requis.');
      }else if(type==='data'){
        if(!canaux||donnees||!taille||taille%(canaux*2))throw Error('Bloc de données WAV invalide.');
        donnees=b.subarray(debut,fin);
      }
    }
    if(!donnees)throw Error('Données WAV manquantes.');
    return {canaux,donnees};
  }

  function ajouterPiste(p,decalagePlan,longueur,entree,sortie){
    if(!p||typeof p!=='object'||Array.isArray(p))throw Error('Piste audio invalide.');
    const importe=Object.hasOwn(p,'source');
    const champs=commun.concat(importe?['source','decalage']:['onde','frequence','finHz']);
    if(Object.keys(p).some(cle=>!champs.includes(cle)))throw Error('Champ de piste audio inconnu.');
    const debut=nombre(p,'debut',0,longueur/taux),duree=nombre(p,'duree',0,longueur/taux);
    const premier=Math.round(debut*taux),fin=Math.round((debut+duree)*taux),n=fin-premier;
    if(n<1||fin>longueur)throw Error('Piste audio vide ou hors montage.');
    travail+=n;
    if(travail>24_000_000)throw Error('Budget de mixage audio dépassé.');
    const gain=nombre(p,'gain',0,1),pan=nombre(p,'pan',-1,1,0);
    const gauche=gain*(1-Math.max(0,pan)),droite=gain*(1+Math.min(0,pan));
    const attaque=Math.round(nombre(p,'attaque',0,duree,Math.min(.005,duree))*taux);
    const relache=Math.round(nombre(p,'relache',0,duree,Math.min(.005,duree))*taux);
    let wav,decalage=0,frequence=0,pente=0,phase=0,graine=0x5eeda123;
    if(importe){
      wav=ouvrirWav(p.source);
      decalage=Math.round(nombre(p,'decalage',0,wav.donnees.length/(2*wav.canaux*taux),0)*taux);
      if(decalage+n>wav.donnees.length/(2*wav.canaux))throw Error('Extrait hors de la source WAV.');
    }else{
      if(!Object.hasOwn(p,'onde')||!['sinus','triangle','bruit'].includes(p.onde))throw Error('Onde audio inconnue.');
      frequence=nombre(p,'frequence',1,23999,440);
      pente=(nombre(p,'finHz',1,23999,frequence)-frequence)/Math.max(1,n-1);
    }
    for(let j=0;j<n;j++){
      const enveloppe=Math.min(1,attaque?j/attaque:1,relache?(n-1-j)/relache:1);
      let a,b;
      if(wav){
        const position=(decalage+j)*wav.canaux*2;
        a=wav.donnees.readInt16LE(position);
        b=wav.canaux===2?wav.donnees.readInt16LE(position+2):a;
      }else{
        if(p.onde==='bruit'){
          graine=(Math.imul(graine,1664525)+1013904223)>>>0;
          a=graine/2147483648-1;
        }else{
          a=p.onde==='sinus'?Math.sin(2*Math.PI*phase):1-4*Math.abs(((phase+.25)%1)-.5);
          phase+=(frequence+j*pente)/taux;
          if(phase>=1)phase-=1;
        }
        a*=32768;
        b=a;
      }
      const local=premier+j,k=2*(decalagePlan+local);
      const poids=local<entree?(local+.5)/entree:local>=longueur-sortie?(longueur-local-.5)/sortie:1;
      mix[k]+=a*enveloppe*gauche*poids;
      mix[k+1]+=b*enveloppe*droite*poids;
    }
  }
  const parImage=taux/fps;
  for(const groupe of [{pistes,premiere:0,images,entree:0,sortie:0},...plans]){
    if(!Array.isArray(groupe.pistes)||(nombrePistes+=groupe.pistes.length)>32)
      throw Error('Mixage limité à 32 pistes audio cumulées.');
    for(const piste of groupe.pistes)
      ajouterPiste(piste,groupe.premiere*parImage,groupe.images*parImage,groupe.entree*parImage,groupe.sortie*parImage);
  }
  const pcm=Buffer.allocUnsafe(total*4);
  let maximum=0;
  for(let k=0;k<mix.length;k++){
    const v=Math.max(-32768,Math.min(32767,Math.round(mix[k])));
    pcm.writeInt16LE(v,k*2);
    maximum=Math.max(maximum,Math.abs(v));
  }
  return {pcm,crete:maximum/32768};
}
