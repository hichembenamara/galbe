// Les centres et rayons sont exprimés en mm dans le repère local de la base.
function peindreSommets(o,e,compter){
  const champs=(v,cles)=>{
    if(!v||Object.prototype.toString.call(v)!=='[object Object]'||Object.keys(v).some(k=>!cles.includes(k)))
      throw Error('Enregistrement de peinture invalide ou champ inconnu.');
  };
  const unitaire=x=>Number.isFinite(x)&&x>=0&&x<=1;
  champs(e,['action','objet','cible','touches','melange','selection','attendu']);
  const {cible,touches,melange='remplacer',attendu}=e;
  if(e.action!=='peindre'||!Number.isInteger(e.objet)||e.objet!==o?.id)throw Error('Objet à peindre introuvable.');
  champs(cible,['attribut','os']);
  const masque=Object.hasOwn(cible,'attribut'),rig=o.squelette;
  if(Object.keys(cible).length!==1||!masque&&(!Number.isInteger(cible.os)||cible.os<0||!rig?.os[cible.os]))
    throw Error('Masque ou os lié valide attendu.');
  const nom=masque?nomAttribut(cible.attribut):null;
  if(nom?.startsWith(prefixeCarteUV))throw Error('Préfixe UV: réservé aux cartes UV.');
  if(!['remplacer','ajouter','soustraire','lisser'].includes(melange))throw Error('Mélange de peinture inconnu.');
  if(attendu!==undefined&&(!Number.isSafeInteger(attendu)||attendu<0))throw Error('Effectif attendu invalide.');
  if(!Array.isArray(touches)||touches.length<1||touches.length>256)throw Error('Une à 256 touches attendues.');
  for(const t of touches){
    champs(t,['centre','rayon','force','durete']);
    if(!Array.isArray(t.centre)||t.centre.length!==3||!Array.from(t.centre).every(x=>Number.isFinite(x)&&Math.abs(x)<=1e6)||
       !Number.isFinite(t.rayon)||t.rayon<=0||t.rayon>1e6||!unitaire(t.force)||t.durete!==undefined&&!unitaire(t.durete))
      throw Error('Centre, rayon, force ou dureté de touche invalide.');
  }
  const {base}=o,{pos,faces}=base,n=pos.length/3,lisser=melange==='lisser';
  compter(n*(touches.length+1)+(lisser?faces.length*(touches.length+1):0)+(masque&&!base.attributs?faces.length:0));
  let selection;
  if(e.selection!==undefined){
    const c=champAttribut(base,nomAttribut(e.selection),'sommets');
    if(c.type!=='selection')throw Error('Sélection nommée de sommets attendue.');
    selection=c.valeurs;
  }
  let objet={...o},avant,valeurs,indices,poids;
  if(masque){
    const champ=base.attributs?.champs.find(c=>c.nom===nom);
    if(champ&&(champ.mode!=='sommets'||champ.type!=='nombre'||!champ.valeurs.every(unitaire)))
      throw Error('Masque numérique de sommets entre 0 et 1 attendu.');
    avant=champ?.valeurs;
    // modifierAttribut réserve les identifiants persistants et fournit une copie privée des valeurs.
    objet.base=modifierAttribut(base,{action:'attribuer',nom,mode:'sommets',type:'nombre',
      indices:[0],valeur:avant?.[0]??0},o.prochainElement);
    delete objet.prochainElement;
    valeurs=champAttribut(objet.base,nom,'sommets').valeurs;
  }else{
    verifierSquelette(o,false,true);
    indices=rig.indices.slice();poids=rig.poids.slice();
    objet.squelette={...rig,indices,poids};
    avant=new Float32Array(n);
    for(let k=0;k<indices.length;k++)if(indices[k]===cible.os&&poids[k])avant[k>>2]=poids[k];
    valeurs=avant.slice();
  }
  function peser(i,valeur){
    const debut=4*i,fin=debut+4,p=Math.fround(valeur);
    if(p===0&&valeur>0)throw Error('Poids trop faible pour cette pondération.');
    if(p===valeurs[i])return;
    let place=-1,libre=-1,autres=0;
    for(let k=debut;k<fin;k++){
      if(!poids[k])libre=k;
      else if(indices[k]===cible.os)place=k;
      else autres+=poids[k];
    }
    if(p<1&&!autres)throw Error('Pondération impossible sans autre os influent.');
    if(place<0&&libre<0)throw Error('Cinquième influence impossible sur ce sommet.');
    if(place<0)place=libre;
    for(let k=debut;k<fin;k++){
      if(k===place){indices[k]=p?cible.os:0;poids[k]=p;continue}
      if(!poids[k])continue;
      poids[k]=p===1?0:poids[k]/autres*(1-p);
      if(!poids[k]){
        if(p<1)throw Error('Poids trop faible pour cette pondération.');
        indices[k]=0;
      }
    }
    valeurs[i]=p;
  }
  const aretes=lisser?topologieElements(base).aretes:null;
  const degre=lisser?new Uint32Array(n):null,sommes=lisser?new Float64Array(n):null;
  if(lisser)for(const i of aretes)degre[i]++;
  const atteints=new Uint8Array(n);
  for(const {centre,rayon,force,durete=0} of touches){
    if(lisser){
      sommes.fill(0);
      for(let j=0;j<aretes.length;j+=2){
        const a=aretes[j],b=aretes[j+1];
        sommes[a]+=valeurs[b];sommes[b]+=valeurs[a];
      }
    }
    for(let i=0;i<n;i++){
      if(selection&&!selection[i])continue;
      const d=Math.hypot(pos[3*i]-centre[0],pos[3*i+1]-centre[1],pos[3*i+2]-centre[2])/rayon;
      if(d>1)continue;
      atteints[i]=1;
      const influence=d<=durete?1:(1-d)/(1-durete);
      const v=valeurs[i],dose=force*influence;
      let suivant;
      switch(melange){
        case 'remplacer': suivant=(1-influence)*v+influence*force;break;
        case 'ajouter': suivant=v+dose;break;
        case 'soustraire': suivant=v-dose;break;
        case 'lisser': suivant=degre[i]?(1-dose)*v+dose*(sommes[i]/degre[i]):v;break;
      }
      suivant=Math.max(0,Math.min(1,suivant));
      if(masque)valeurs[i]=suivant;else peser(i,suivant);
    }
  }
  let sommets=0,modifies=0,min=Infinity,max=-Infinity;
  for(let i=0;i<n;i++)if(atteints[i]){
    sommets++;
    if(valeurs[i]!==(avant?.[i]??0))modifies++;
    min=Math.min(min,valeurs[i]);max=Math.max(max,valeurs[i]);
  }
  if(attendu!==undefined&&attendu!==sommets)throw Error('Effectif de sommets touchés inattendu ('+sommets+').');
  return {objet,rapport:{touches:touches.length,sommets,modifies,min:sommets?min:null,max:sommets?max:null}};
}
