// Les UV vivent aux coins. La cage ne peut recevoir qu’une hauteur par sommet.
function hauteurTexture(o,source,compter){
  const {canal,neutre=0}=source;
  const cartes={couleur:'texture',rugosite:'carteRugosite',metal:'carteMetal',emission:'carteEmission',normale:'carteNormale'};
  if(typeof canal!=='string'||!Object.hasOwn(cartes,canal))throw Error('Canal de hauteur inconnu.');
  const {composante=canal==='rugosite'?'vert':canal==='metal'?'bleu':'luminance'}=source;
  const k=['rouge','vert','bleu','luminance'].indexOf(composante);
  if(k<0||!Number.isFinite(neutre)||neutre<0||neutre>1)throw Error('Composante ou niveau neutre invalide.');
  const carte=o[cartes[canal]],{pos,faces,uv}=o.base;
  if(!carte||!uv)throw Error('Une carte de texture et des UV actifs sont nécessaires au relief.');
  const couleur=canal==='couleur'||canal==='emission',n=pos.length/3,texels=carte.largeur*carte.hauteur;
  compter(faces.length*3);
  const entree=new Float64Array(n).fill(NaN),rgb=[0,0,0];
  for(let i=0;i<faces.length;i++){
    const j=faces[i];
    echantillonnerTexture(carte,uv[2*i],uv[2*i+1],rgb,k===3&&couleur?true:'brut');
    const v=k<3?rgb[k]/255:(.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2])/(couleur?1:255);
    if(Number.isNaN(entree[j]))entree[j]=Math.min(1,Math.max(0,v));
    else if(Math.abs(entree[j]-v)>1e-7)throw Error('Hauteurs UV incompatibles au sommet '+j+'.');
  }
  if(!entree.every(Number.isFinite))throw Error('Sommet sans hauteur UV.');
  return {entree,info:{canal,composante,neutre,texels,plusDeTexelsQueDeSommets:texels>n}};
}

// Le champ lit la cage au repos. Ses sorties sont des attributs de sommets V7.
function construireChamp(scene,o,e,compter){
  const cles=(v,noms)=>{
    if(!v||Object.prototype.toString.call(v)!=='[object Object]'||
       Object.keys(v).some(k=>!noms.includes(k)||v[k]===undefined))
      throw Error('Enregistrement de champ invalide ou clé inconnue.');
  };
  const borne=(v,max)=>Number.isFinite(v)&&Math.abs(v)<=max;
  const liste=(v,n,max)=>Array.isArray(v)&&v.length===n&&Array.from(v).every(x=>borne(x,max));
  const unitaire=x=>Number.isFinite(x)&&x>=0&&x<=1;
  cles(e,['action','objet','nom','source','plage','profil','cycles','masque','amplitude','selection','attendu','remplacer']);
  if(e.action!=='champ'||!Number.isSafeInteger(e.objet)||e.objet!==o?.id)throw Error('Objet cible du champ introuvable.');
  const {source,plage,profil='lineaire',cycles=1,amplitude=0,selection,attendu,remplacer=false}=e;
  const nom=nomAttribut(e.nom),profilId=['lineaire','lisse','onde'].indexOf(profil);
  if(!liste(plage,2,1e9)||plage[0]===plage[1])throw Error('Plage du champ invalide.');
  if(profilId<0||!Number.isInteger(cycles)||cycles<1||cycles>128||e.cycles!==undefined&&profil!=='onde')
    throw Error('Profil ou nombre de cycles du champ invalide.');
  if(!borne(amplitude,1e6)||typeof remplacer!=='boolean')throw Error('Amplitude ou option remplacer invalide.');
  if(selection!==undefined){
    cles(selection,['nom','seuil']);
    if(nomAttribut(selection.nom)===nom||!unitaire(selection.seuil))throw Error('Nom ou seuil de sélection invalide.');
  }
  const {base}=o,n=base.pos.length/3,triangles=base.faces.length/3;
  if(attendu!==undefined&&(!selection||!Number.isSafeInteger(attendu)||attendu<0||attendu>n))
    throw Error('Effectif attendu invalide ou sélection absente.');
  let mode=['point','plan','normale','surface','attribut','texture','courbure','chemin'].indexOf(source?.type);
  if(mode<0)throw Error('Source de champ inconnue.');
  cles(source,[['type','centre'],['type','centre','direction'],['type','direction'],
    ['type','objet','signee'],['type','nom'],['type','canal','composante','neutre'],['type'],
    ['type','indices','ids','zone','selection','tous','attendu']][mode]);
  // Le mode 5 est réservé à la distance signée.
  if(mode>=5)mode++;
  const zero=[0,0,0],centre=mode<=1?source.centre:zero,direction=mode===1||mode===2?source.direction:zero;
  if(!liste(centre,3,1e6)||!liste(direction,3,1e6)||
     (mode===1||mode===2)&&!direction.some(x=>x!==0))throw Error('Centre ou direction du champ invalide.');
  let reference;
  if(mode===3){
    reference=scene.objets.find(x=>x.id===source.objet);
    if(!Number.isSafeInteger(source.objet)||!reference||reference.id===o.id||
       source.signee!==undefined&&typeof source.signee!=='boolean')throw Error('Référence de surface ou signe invalide.');
    if(source.signee)mode=5;
  }

  compter(n+triangles+(base.attributs?0:base.faces.length));
  if(mode===7)compter(base.faces.length);
  const scalaire=(cle,masque)=>{
    const c=champAttribut(base,nomAttribut(cle),'sommets');
    if(c.type!=='nombre'||!(c.valeurs instanceof Float64Array)||c.valeurs.length!==n||
       !c.valeurs.every(masque?unitaire:x=>borne(x,1e9)))throw Error('Attribut scalaire de sommets invalide pour le champ.');
    return c.valeurs;
  };
  const texture=mode===6?hauteurTexture(o,source,compter):null;
  let entree=mode===4?scalaire(source.nom,false):texture?.entree??null,masque=e.masque===undefined?null:scalaire(e.masque,true);
  const a=base.attributs??creerAttributs(base,o.prochainElement),champs=a.champs.slice();
  let octets=verifierAttributs({...base,attributs:a},false,false);
  for(const x of scene.objets)if(x.id!==o.id&&x.base.attributs)octets+=verifierAttributs(x.base,false,false);
  function reserver(cle,type){
    const index=champs.findIndex(c=>c.nom===cle);
    if(index!==-1){
      if(!remplacer)throw Error('Attribut déjà présent. Préciser remplacer.');
      if(champs[index].mode!=='sommets'||champs[index].type!==type)throw Error('Type ou domaine de l’attribut incompatible.');
      return index;
    }
    if(champs.length>=32)throw Error('32 attributs maximum par objet.');
    octets+=n*(type==='nombre'?8:1);
    return champs.push({nom:cle})-1;
  }
  const poids=reserver(nom,'nombre'),zone=selection?reserver(selection.nom,'selection'):-1;
  if(octets>16*1024*1024)throw Error('Attributs limités à 16 Mio par scène.');

  const surface=reference?referenceChamp(scene,o,reference,compter):null;
  if(surface){
    const faces=surface.base.faces.length/3;
    compter((n+faces)*Math.ceil(Math.log2(faces+1)));
  }
  let chemin,inaccessibles;
  if(mode===8){
    compter(n*4+base.faces.length*3);
    const graines=indicesAttributs({...base,attributs:a},'sommets',source);
    const depart=new Float64Array(n);
    for(const i of graines)depart[i]=1;
    entree=cheminsRattle(base,depart);
    if(entree.length!==n)throw Error('Longueur de champ de distance invalide.');
    chemin={graines:graines.length,accessibles:0,inaccessibles:0,distanceMaxMm:0};
    for(let i=0;i<n;i++){
      if(entree[i]<0){
        if(!inaccessibles){
          inaccessibles=new Uint8Array(n);
          masque=masque?masque.slice():new Float64Array(n).fill(1);
        }
        inaccessibles[i]=1;masque[i]=0;entree[i]=0;chemin.inaccessibles++;
      }else{
        chemin.accessibles++;
        chemin.distanceMaxMm=Math.max(chemin.distanceMaxMm,entree[i]);
        // Toute plage permise sature au plus tard à 10⁹ mm.
        entree[i]=Math.min(1e9,entree[i]);
      }
    }
    mode=4;
  }
  const param=[mode,...centre,...direction,...plage,profilId,cycles,amplitude];
  if(texture)param[1]=texture.info.neutre;
  const {pos,valeurs}=champRattle(base,surface?.base??null,param,entree,masque);
  if(!(pos instanceof Float64Array)||pos.length!==base.pos.length||
     !(valeurs instanceof Float64Array)||valeurs.length!==n)throw Error('Dimensions de sortie du champ invalides.');
  let min=Infinity,max=-Infinity,effectif=0,deplacementMaxMm=0;
  const choix=selection?new Uint8Array(n):null;
  for(let i=0;i<n;i++){
    const v=valeurs[i],j=3*i;
    if(!unitaire(v))throw Error('Valeur du champ hors limites.');
    min=Math.min(min,v);max=Math.max(max,v);
    if(choix&&!inaccessibles?.[i]&&v>=selection.seuil){choix[i]=1;effectif++}
    deplacementMaxMm=Math.max(deplacementMaxMm,Math.hypot(pos[j]-base.pos[j],pos[j+1]-base.pos[j+1],pos[j+2]-base.pos[j+2]));
  }
  if(attendu!==undefined&&effectif!==attendu)throw Error('Effectif de sélection inattendu ('+effectif+').');
  verifierBaseScene({...base,pos});
  if(deplacementMaxMm>0){
    const f=base.faces;
    const bouge=i=>pos[3*i]!==base.pos[3*i]||pos[3*i+1]!==base.pos[3*i+1]||pos[3*i+2]!==base.pos[3*i+2];
    for(let i=0;i<f.length;i+=3)if(bouge(f[i])||bouge(f[i+1])||bouge(f[i+2]))
      verifierTriangleElements(pos,f[i],f[i+1],f[i+2]);
  }
  champs[poids]={nom,mode:'sommets',type:'nombre',valeurs};
  if(choix)champs[zone]={nom:selection.nom,mode:'sommets',type:'selection',valeurs:choix};
  const objet={...o,base:{...base,pos,attributs:{...a,champs}}};
  delete objet.prochainElement;
  return {objet,rapport:{repere:'local-cible',nom,min,max,sommets:n,deplacementMaxMm,...chemin?{chemin}:{},
    ...choix?{selection:effectif}:{},...surface?{matrice:surface.matrice}:{},...texture?{texture:texture.info}:{}}};
}
