// Initialisation et touches en sRGB 8 bits, interpolation et stockage V7 en RVB linéaire.
// Les touches s'appliquent dans leur ordre, en mm locaux. La sélection porte sur le domaine de la couche.
function colorerObjet(o,e,compter){
  const refus=message=>{throw Error('Couleur refusée — '+message)};
  function champs(v,cles){
    if(!v||Object.prototype.toString.call(v)!=='[object Object]'||Object.keys(v).some(k=>!cles.includes(k)))
      refus('enregistrement invalide ou champ inconnu.');
  }
  const unite=x=>Number.isFinite(x)&&x>=0&&x<=1;
  const triplet=(v,ok)=>Array.isArray(v)&&v.length===3&&ok(v[0])&&ok(v[1])&&ok(v[2]);
  function lineaire(rgb){
    if(!triplet(rgb,x=>Number.isInteger(x)&&x>=0&&x<=255))refus('trois octets sRGB attendus.');
    return rgb.map(x=>albedoTexture[x]);
  }
  champs(e,e?.nom===null?['action','objet','nom']:['action','objet','nom','mode','rgb','touches','selection','masque','attendu']);
  if(e.action!=='colorer'||!Number.isInteger(e.objet)||e.objet<1||o?.id!==e.objet)refus('objet ou action incorrect.');
  const objet={...o},rapport={nom:e.nom,mode:null,touches:0,elements:0,modifies:0,min:null,max:null};
  if(e.nom===null){
    compter(1);
    delete objet.couleurActive;
    return {objet,rapport};
  }
  const nom=nomAttribut(e.nom);
  if(nom.startsWith(prefixeCarteUV))refus('préfixe UV: réservé.');
  const {base}=o,{pos,faces}=base,champ=base.attributs?.champs.find(c=>c.nom===nom);
  const mode=e.mode===undefined?champ?.mode:e.mode;
  if(!['sommets','coins'].includes(mode)||champ&&(champ.type!=='vecteur'||champ.mode!==mode))
    refus('champ vecteur de sommets ou de coins attendu. Préciser le domaine à la création.');
  if(champ&&Object.hasOwn(e,'rgb'))refus('rgb initial autorisé uniquement à la création.');
  const initial=champ?null:lineaire(e.rgb===undefined?[255,255,255]:e.rgb);
  if(e.touches!==undefined&&(!Array.isArray(e.touches)||!e.touches.length||e.touches.length>256))
    refus('une à 256 touches attendues.');
  const touches=Array.from(e.touches??[],t=>{
    champs(t,['centre','rayon','force','durete','rgb']);
    const {centre,rayon,force=1,durete=0}=t;
    if(!triplet(centre,x=>Number.isFinite(x)&&Math.abs(x)<=1e6)||!Number.isFinite(rayon)||rayon<=0||rayon>1e6||
       !unite(force)||!unite(durete))refus('centre, rayon, force ou dureté invalide.');
    return {centre,rayon,force,durete,rgb:lineaire(t.rgb)};
  });
  const n=mode==='coins'?faces.length:pos.length/3;
  if(e.attendu!==undefined&&(!Number.isSafeInteger(e.attendu)||e.attendu<0||e.attendu>n))refus('effectif attendu invalide.');
  compter(n*(touches.length+1)+(base.attributs?0:faces.length+pos.length/3));
  let selection;
  if(e.selection!==undefined){
    const c=champAttribut(base,nomAttribut(e.selection),mode);
    if(!touches.length||c.type!=='selection')refus('sélection nommée du domaine des touches attendue.');
    selection=c.valeurs;
  }
  const avant=champ?.valeurs;
  let masque;
  if(e.masque!==undefined){
    const c=champAttribut(base,nomAttribut(e.masque),'sommets');
    if(!touches.length||c.type!=='nombre'||!c.valeurs.every(unite))refus('masque numérique de sommets entre 0 et 1 et touches attendus.');
    masque=c.valeurs;
  }
  if(champ&&(!(avant instanceof Float64Array)||avant.length!==3*n||!avant.every(unite)))refus('couleurs linéaires hors limites.');
  rapport.mode=mode;
  rapport.touches=touches.length;
  objet.couleurActive=nom;
  if(!champ||touches.length){
    const a=base.attributs??creerAttributs(base,o.prochainElement);
    if(!champ&&(a.champs.length>=32||verifierAttributs({...base,attributs:a},false,false)+24*n>16*1024*1024))
      refus('limite de 32 attributs ou de 16 Mio dépassée.');
    const valeurs=champ?avant.slice():new Float64Array(3*n);
    if(!champ)for(let i=0;i<n;i++)valeurs.set(initial,3*i);
    const atteints=new Uint8Array(touches.length?n:0);
    for(const {centre,rayon,force,durete,rgb} of touches)for(let i=0;i<n;i++){
      if(selection&&!selection[i])continue;
      const sommet=mode==='coins'?faces[i]:i,j=3*sommet;
      const poids=masque?masque[sommet]:1;
      if(!poids)continue;
      const d=Math.hypot(pos[j]-centre[0],pos[j+1]-centre[1],pos[j+2]-centre[2])/rayon;
      if(d>1)continue;
      atteints[i]=1;
      const dose=force*poids*(d<=durete?1:(1-d)/(1-durete));
      for(let k=0;k<3;k++){
        const p=3*i+k;
        valeurs[p]=dose===1?rgb[k]:valeurs[p]+dose*(rgb[k]-valeurs[p]);
      }
    }
    // Une touche sur le bord compte, y compris si sa dose est nulle. Un élément compte une seule fois.
    for(let i=0;i<atteints.length;i++)if(atteints[i]){
      if(!rapport.elements){rapport.min=[1,1,1];rapport.max=[0,0,0]}
      rapport.elements++;
      let change=false;
      for(let k=0;k<3;k++){
        const p=3*i+k,v=valeurs[p];
        rapport.min[k]=Math.min(rapport.min[k],v);
        rapport.max[k]=Math.max(rapport.max[k],v);
        if(v!==(avant?avant[p]:initial[k]))change=true;
      }
      if(change)rapport.modifies++;
    }
    const couche={nom,mode,type:'vecteur',valeurs};
    const liste=champ?a.champs.map(c=>c===champ?couche:c):[...a.champs,couche];
    objet.base={...base,attributs:{...a,champs:liste}};
    delete objet.prochainElement;
  }
  if(e.attendu!==undefined&&e.attendu!==rapport.elements)refus('effectif touché inattendu ('+rapport.elements+').');
  return {objet,rapport};
}
