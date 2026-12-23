function gererCarteUV(o,e,compter){
  const memoire=e?.action==='memoriserUV',activation=e?.action==='activerUV';
  if(!o||!Number.isInteger(e?.objet)||e.objet!==o.id||
     !memoire&&!activation&&e.action!=='retirerUV')throw Error('Objet ou action de carte UV inconnu.');
  const cles=['action','objet','nom',...(memoire?['remplacer']:[])];
  if(Object.keys(e).some(k=>!cles.includes(k))||
     Object.hasOwn(e,'remplacer')&&typeof e.remplacer!=='boolean')throw Error('Champ de carte UV invalide.');
  const nom=nomAttribut(e.nom),cle=nomAttribut(prefixeCarteUV+nom);
  let base=o.base;
  const n=base.faces.length,a=base.attributs,champ=a?.champs.find(c=>c.nom===cle);
  if(champ&&(champ.mode!=='coins'||champ.type!=='vecteur'))throw Error('Nom réservé par un autre attribut.');
  if(memoire){
    if(!base.uv)throw Error('Aucune carte UV active à mémoriser.');
    if(champ&&!e.remplacer)throw Error('Carte UV déjà mémorisée. Préciser remplacer.');
    if(!champ&&a?.champs.length>=32)throw Error('32 attributs maximum par objet.');
  }else if(!champ)throw Error('Carte UV nommée absente.');
  compter(3*n+(memoire&&!a?base.pos.length/3+n:0));
  if(memoire){
    if(!(base.uv instanceof Float32Array)||base.uv.length!==2*n||
       !(base.coutures instanceof Uint8Array)||base.coutures.length!==n)
      throw Error('Carte UV active invalide.');
    verifierBaseScene(base);
    const attributs=a??creerAttributs(base,o.prochainElement);
    if(!champ&&verifierAttributs({...base,attributs},false,false)+24*n>16*1024*1024)
      throw Error('Attributs limités à 16 Mio par base.');
    const valeurs=new Float64Array(3*n);
    for(let i=0;i<n;i++){
      valeurs[3*i]=base.uv[2*i];
      valeurs[3*i+1]=base.uv[2*i+1];
      valeurs[3*i+2]=base.coutures[i];
    }
    const copie={nom:cle,mode:'coins',type:'vecteur',valeurs};
    const champs=champ?attributs.champs.map(c=>c===champ?copie:c):[...attributs.champs,copie];
    base={...base,attributs:{...attributs,champs}};
  }else if(activation){
    const valeurs=champ.valeurs;
    if(!(valeurs instanceof Float64Array)||valeurs.length!==3*n)throw Error('Nombre de coins de la carte UV invalide.');
    verifierEpinglesUV(base);
    const uv=new Float32Array(2*n),coutures=new Uint8Array(n);
    for(let i=0;i<n;i++){
      const u=valeurs[3*i],v=valeurs[3*i+1],couture=valeurs[3*i+2];
      if(!(Math.abs(u)<=1024&&Math.abs(v)<=1024))throw Error('Coordonnées de la carte UV nommée invalides.');
      if(couture!==0&&couture!==1)throw Error('Couture de la carte UV nommée invalide.');
      uv[2*i]=u;uv[2*i+1]=v;coutures[i]=couture;
      if(base.epingles?.[i]&&(uv[2*i]!==base.uv[2*i]||uv[2*i+1]!==base.uv[2*i+1]))
        throw Error('Cette carte déplacerait une épingle UV. Libérer le coin avant de continuer.');
    }
    base={...base,uv,coutures};
    verifierCoutures(base);
  }else{
    base={...base,attributs:{...a,champs:a.champs.filter(c=>c!==champ)}};
  }
  const objet={...o,base};
  delete objet.prochainElement;
  const ilots=base.uv?ilotsUV(base):null;
  return {objet,rapport:{nom,cartes:cartesNommeesUV(base),coins:base.uv?n:0,
    coutures:ilots?.marques??0,ilots:ilots?.nombre??0}};
}
