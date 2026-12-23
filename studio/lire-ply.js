// PLY 1.0, millimètres et Z haut. Les indices et les sommets coïncidents sont conservés.
function lirePLY(octets){
  function refuser(message){throw Error('Import PLY — '+message+'.')}
  if(!(octets instanceof Uint8Array)||octets.length>48*1024**2)refuser('fichier invalide ou supérieur à 48 Mio');
  const decodeur=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
  let curseur=0;
  function ligne(){
    const fin=octets.indexOf(10,curseur);
    if(fin<0||fin>=65536)refuser('en-tête incomplet ou supérieur à 64 Kio');
    const contenu=octets.subarray(curseur,fin);
    curseur=fin+1;
    if(!contenu.every(c=>c===9||c===13||c>=32&&c<=126))refuser('en-tête ASCII attendu');
    const s=decodeur.decode(contenu).replace(/\r$/,'');
    if(s.includes('\r'))refuser('retour chariot isolé');
    return s;
  }
  if(ligne()!=='ply')refuser('signature absente');
  const format=/^format[ \t]+(ascii|binary_little_endian|binary_big_endian)[ \t]+1\.0$/.exec(ligne())?.[1];
  if(!format)refuser('format PLY 1.0 inconnu');
  const types=new Map();
  for(const [nom,alias,methode,taille,min,max] of [
    ['char','int8','getInt8',1,-128,127],['uchar','uint8','getUint8',1,0,255],
    ['short','int16','getInt16',2,-32768,32767],['ushort','uint16','getUint16',2,0,65535],
    ['int','int32','getInt32',4,-2147483648,2147483647],['uint','uint32','getUint32',4,0,4294967295],
    ['float','float32','getFloat32',4],['double','float64','getFloat64',8]
  ]){
    const type={methode,taille,min,max};
    types.set(nom,type);types.set(alias,type);
  }
  const elements=new Map(),proprietes=new Map();
  const axes=['x','y','z'],normales=['nx','ny','nz'],rgb=['red','green','blue'];
  let courant,compte,indice;
  for(let s=ligne();s!=='end_header';s=ligne()){
    const [tag,...p]=s.trim().split(/[ \t]+/);
    if(tag==='comment'||tag==='obj_info')continue;
    if(tag==='element'&&p.length===2){
      courant=p[0];
      if(!['vertex','face'].includes(courant)||elements.has(courant))refuser('élément inconnu ou répété');
      const n=Number(p[1]),sommets=courant==='vertex';
      if(!/^\d+$/.test(p[1])||n<(sommets?3:1)||n>(sommets?300000:200000))refuser('nombre de sommets ou de faces hors limites');
      elements.set(courant,n);
    }else if(tag==='property'&&courant==='vertex'&&p.length===2){
      const [nom,champ]=p,type=types.get(nom);
      if(!type||proprietes.has(champ))refuser('type inconnu ou propriété répétée');
      if(axes.includes(champ)||normales.includes(champ)){
        if(type.min!==undefined)refuser('position ou normale float/double attendue');
      }else if(rgb.includes(champ)||champ==='alpha'){
        if(type!==types.get('uchar'))refuser('couleur uchar attendue');
      }else refuser('propriété de sommet inconnue');
      proprietes.set(champ,type);
    }else if(tag==='property'&&courant==='face'&&p.length===4&&p[0]==='list'&&
      ['vertex_index','vertex_indices'].includes(p[3])&&!compte){
      compte=types.get(p[1]);indice=types.get(p[2]);
      if(compte?.min===undefined||indice?.min===undefined)refuser('types entiers de liste attendus');
    }else refuser('directive ou propriété non prise en charge');
  }
  const avecRGB=rgb.some(n=>proprietes.has(n));
  if(elements.size!==2||!compte||!axes.every(n=>proprietes.has(n)))refuser('sommets XYZ et faces indexées attendus');
  if((avecRGB||proprietes.has('alpha'))&&!rgb.every(n=>proprietes.has(n)))refuser('triplet RGB incomplet');
  if(normales.some(n=>proprietes.has(n))&&!normales.every(n=>proprietes.has(n)))refuser('normale incomplète');

  const binaire=format!=='ascii',little=format==='binary_little_endian';
  const vue=new DataView(octets.buffer,octets.byteOffset,octets.byteLength);
  let texte;
  if(!binaire){
    try{texte=decodeur.decode(octets.subarray(curseur))}catch{refuser('données ASCII invalides')}
    curseur=0;
  }
  const jeton=/[ \t]*([^ \t\r\n]+)/y,finLigne=/[ \t]*(?:\r?\n|$)/y;
  function scalaire(type){
    let v;
    if(binaire){
      if(curseur+type.taille>octets.length)refuser('données binaires tronquées');
      v=vue[type.methode](curseur,little);curseur+=type.taille;
    }else{
      jeton.lastIndex=curseur;
      const s=jeton.exec(texte)?.[1];
      if(!s)refuser('enregistrement ASCII tronqué');
      curseur=jeton.lastIndex;
      v=Number(s);
      if(type.min!==undefined){
        if(!/^[+-]?\d+$/.test(s)||v<type.min||v>type.max)refuser('entier ASCII hors limites');
      }else{
        if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s))refuser('flottant ASCII invalide');
        if(type.taille===4)v=Math.fround(v);
      }
    }
    if(!Number.isFinite(v))refuser('valeur non finie');
    return v;
  }
  const nv=elements.get('vertex'),pos=new Float64Array(3*nv);
  const couleurs=avecRGB?new Float64Array(3*nv):undefined;
  const coins=[],fins=new Uint32Array(elements.get('face'));
  let triangles=0;
  for(const [element,n] of elements)for(let i=0;i<n;i++){
    if(element==='vertex'){
      for(const [champ,type] of proprietes){
        const v=scalaire(type),axe=axes.indexOf(champ),canal=rgb.indexOf(champ);
        if(axe>=0){
          if(Math.abs(v)>1e6)refuser('coordonnée hors limites');
          pos[3*i+axe]=v;
        }else if(canal>=0)couleurs[3*i+canal]=albedoTexture[v];
        else if(champ==='alpha'&&v!==255)refuser('alpha non opaque');
      }
    }else{
      const k=scalaire(compte);
      if(k<3||(triangles+=k-2)>200000)refuser('face invalide ou limite de 200 000 triangles dépassée');
      for(let j=0;j<k;j++){
        const v=scalaire(indice);
        if(v<0||v>=nv)refuser('indice de sommet hors limites');
        coins.push(v);
      }
      fins[i]=coins.length;
    }
    if(!binaire){
      finLigne.lastIndex=curseur;
      if(!finLigne.test(texte))refuser('fin de ligne ASCII attendue');
      curseur=finLigne.lastIndex;
    }
  }
  if(binaire?curseur!==octets.length:/[^ \t\r\n]/.test(texte.slice(curseur)))refuser('données après la dernière face ou le dernier sommet');

  const faces=new Uint32Array(3*triangles);
  let debut=0,sortie=0;
  for(const fin of fins){
    const a=3*coins[debut],b=3*coins[debut+1],c=3*coins[debut+2];
    const x=pos[b]-pos[a],y=pos[b+1]-pos[a+1],z=pos[b+2]-pos[a+2];
    const u=pos[c]-pos[a],v=pos[c+1]-pos[a+1],w=pos[c+2]-pos[a+2];
    const normale=[y*w-z*v,z*u-x*w,x*v-y*u],longueur=Math.hypot(...normale);
    if(!(longueur>0))refuser('triangle ou angle dégénéré');
    if(fin-debut>3){
      // La projection sur le plan le mieux conditionné conserve le sens des angles.
      const axe=normale.map(Math.abs).indexOf(Math.max(...normale.map(Math.abs)));
      const h=(axe+1)%3,k=(axe+2)%3,sens=Math.sign(normale[axe]);
      function orienter(i,j,l){
        return sens*((pos[j+h]-pos[i+h])*(pos[l+k]-pos[i+k])-(pos[j+k]-pos[i+k])*(pos[l+h]-pos[i+h]));
      }
      for(let j=debut;j<fin;j++){
        const i0=3*coins[j],i1=3*coins[j+1<fin?j+1:debut],i2=3*coins[j+2<fin?j+2:debut+j+2-fin];
        const dx=pos[i0]-pos[a],dy=pos[i0+1]-pos[a+1],dz=pos[i0+2]-pos[a+2];
        if(Math.abs(normale[0]/longueur*dx+normale[1]/longueur*dy+normale[2]/longueur*dz)>
            1e-10*Math.hypot(dx,dy,dz))refuser('polygone non plan');
        // Les rayons de l’éventail doivent rester ordonnés dans un seul demi-plan (exclut les étoiles).
        if(orienter(i0,i1,i2)<=0||j>=debut+2&&orienter(a,b,i0)<=0||
            j>debut&&j<fin-1&&orienter(a,i0,i1)<=0)refuser('polygone non strictement convexe ou croisé');
      }
    }
    for(let j=debut+1;j<fin-1;j++){
      faces[sortie++]=coins[debut];faces[sortie++]=coins[j];faces[sortie++]=coins[j+1];
    }
    debut=fin;
  }
  return avecRGB?{pos,faces,couleurs}:{pos,faces};
}

function piecePLY(octets){
  const {pos,faces,couleurs}=lirePLY(octets),base={pos,faces};
  if(couleurs){
    base.attributs=creerAttributs(base);
    base.attributs.champs.push({nom:'COLOR_0',mode:'sommets',type:'vecteur',valeurs:couleurs});
  }
  return {base,source:couleurs?{couleurActive:'COLOR_0',rgb:[255,255,255]}:{}};
}
