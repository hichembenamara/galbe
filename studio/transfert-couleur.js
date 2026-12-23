// La projection choisit un triangle source pour chaque sommet de la cage, y compris aux coutures de couleur.
function transfererCouleur(scene,o,e,compter,champs){
  champs(e,['action','objet','source','nom','ecartMaxMm','remplacer'],e.action);
  const source=scene.objets.find(x=>x.id===e.source);
  if(e.action!=='transfererCouleur'||!o||e.objet!==o.id||!source||source===o)
    throw Error('Cible et source distinctes attendues pour le transfert de couleur.');
  const nom=nomAttribut(e.nom),{ecartMaxMm,remplacer=false}=e;
  if(nom.startsWith(prefixeCarteUV)||!Number.isFinite(ecartMaxMm)||ecartMaxMm<0||typeof remplacer!=='boolean')
    throw Error('Nom réservé, écart maximal ou option remplacer invalide.');
  const couleur=source.base.attributs?.champs.find(c=>c.nom===source.couleurActive);
  if(couleur?.type!=='vecteur'||!['sommets','coins'].includes(couleur.mode))
    throw Error('Couleur active de sommets ou de coins attendue sur la source.');
  const {base}=o,n=base.pos.length/3;
  compter(n+(base.attributs?0:base.faces.length));
  const attributs=base.attributs??creerAttributs(base,o.prochainElement);
  const actuel=attributs.champs.find(c=>c.nom===nom);
  if(actuel&&(!remplacer||actuel.mode!=='sommets'||actuel.type!=='vecteur'))
    throw Error('Nom déjà présent. Seul un vecteur de sommets peut être remplacé explicitement.');
  if(!actuel&&attributs.champs.length>=32)throw Error('32 attributs maximum par objet.');
  let octets=verifierAttributs({...base,attributs},false,false)+(actuel?0:24*n);
  for(const x of scene.objets)if(x!==o&&x.base.attributs)octets+=verifierAttributs(x.base,false,false);
  if(octets>16*1024*1024)throw Error('Attributs limités à 16 Mio par scène.');

  // Les épingles UV restent sur la base éditable, comme lors de l’évaluation de la couleur active.
  const topologie=source.pile.some(m=>m.actif&&['subdiviser','reseau','miroir'].includes(m.type));
  const realisee=topologie?realiserPileAttributs({...source.base,epingles:undefined},source.pile):undefined;
  const surface=referenceChamp(scene,o,source,compter,realisee),faces=surface.base.faces;
  const {valeurs:entree,mode}=realisee?champAttribut(realisee,couleur.nom,couleur.mode):couleur;
  const triangles=faces.length/3;
  compter((n+triangles)*Math.ceil(Math.log2(triangles+1)));
  const liens=projectionRattle(base,surface.base),valeurs=new Float64Array(3*n);
  let maximum=0,carres=0;
  for(let i=0;i<n;i++){
    const j=5*i,face=3*liens[j],distance=liens[j+4];
    if(distance>ecartMaxMm)throw Error('Écart de '+distance+' mm au sommet '+i+' supérieur au seuil de '+ecartMaxMm+' mm.');
    maximum=Math.max(maximum,distance);
    carres+=distance*distance;
    for(let k=0;k<3;k++){
      const indice=3*(mode==='coins'?face+k:faces[face+k]);
      for(let c=0;c<3;c++)valeurs[3*i+c]+=liens[j+k+1]*entree[indice+c];
    }
    // Une somme convexe peut dépasser 1 d’un ulp.
    for(let c=0;c<3;c++)valeurs[3*i+c]=Math.min(1,valeurs[3*i+c]);
  }
  const couche={nom,mode:'sommets',type:'vecteur',valeurs};
  const liste=actuel?attributs.champs.map(c=>c===actuel?couche:c):[...attributs.champs,couche];
  const objet={...o,couleurActive:nom,base:{...base,attributs:{...attributs,champs:liste}}};
  delete objet.prochainElement;
  return {objet,rapport:{source:source.id,couleurSource:couleur.nom,modeSource:mode,nom,sommets:n,trianglesSource:triangles,
    repere:'local-cible',matrice:surface.matrice,ecartMaxMm:maximum,ecartRmsMm:Math.sqrt(carres/n)}};
}
