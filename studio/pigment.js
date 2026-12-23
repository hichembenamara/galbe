// Les centres de texel sont en UV, l’origine en bas à gauche. Les lignes RVB commencent en haut.
function peindreTexture(o,e,compter){
  const refus=message=>{throw Error('Peinture refusée — '+message)};
  function champs(v,cles){
    if(!v||Object.prototype.toString.call(v)!=='[object Object]')refus('objet JSON attendu.');
    for(const k of Object.keys(v))if(!cles.includes(k))refus('champ inconnu « '+k+' ».');
  }
  const unite=n=>Number.isFinite(n)&&n>=0&&n<=1;
  const octet=n=>Number.isInteger(n)&&n>=0&&n<=255;
  const rgb=v=>Array.isArray(v)&&v.length===3&&octet(v[0])&&octet(v[1])&&octet(v[2]);
  const coord=n=>Number.isFinite(n)&&Math.abs(n)<=1024;
  const uv=v=>Array.isArray(v)&&v.length===2&&coord(v[0])&&coord(v[1]);
  champs(e,['action','objet','cible','creation','repetition','touches','attendu']);
  if(e.action!=='peindre'||!Number.isInteger(e.objet)||e.objet<1||o?.id!==e.objet)refus('objet ou action incorrect.');
  if(!(o.base?.uv instanceof Float32Array)||!o.base.uv.length||o.base.uv.length!==2*o.base.faces?.length)
    refus('carte UV active requise.');
  champs(e.cible,['canal']);
  const {canal}=e.cible,cles={couleur:'texture',rugosite:'carteRugosite',normale:'carteNormale',metal:'carteMetal',emission:'carteEmission'};
  if(typeof canal!=='string'||!Object.hasOwn(cles,canal))refus('canal de texture inconnu.');
  const cle=cles[canal],source=o[cle],creation=e.creation;
  if((source===undefined)===(creation===undefined))
    refus(source===undefined?'création explicite requise.':'la texture existe déjà.');
  if(creation!==undefined){
    champs(creation,['largeur','hauteur','rgb']);
    if(!rgb(creation.rgb))refus('couleur de création invalide.');
  }
  const image=source??creation,{largeur,hauteur}=image,octets=tailleTexture(image);
  if(source&&(!(source.pixels instanceof Uint8Array)||source.pixels.length!==octets))refus('pixels de texture invalides.');
  if(e.repetition!==undefined&&typeof e.repetition!=='boolean')refus('répétition booléenne attendue.');
  if(e.attendu!==undefined&&(!Number.isSafeInteger(e.attendu)||e.attendu<0))refus('effectif attendu invalide.');
  if(!Array.isArray(e.touches)||!e.touches.length)refus('au moins une touche attendue.');
  compter(e.touches.length+Math.ceil(octets/16));

  function intervalle(centre,rayon,taille){
    if(e.repetition&&rayon>=.5)return [0,taille-1];
    if(e.repetition)centre-=Math.floor(centre);
    const debut=Math.ceil((centre-rayon)*taille-.5),fin=Math.floor((centre+rayon)*taille-.5);
    return e.repetition?[debut,Math.min(fin,debut+taille-1)]:[Math.max(0,debut),Math.min(taille-1,fin)];
  }
  const travaux=[];
  for(const touche of e.touches){
    const degrade=touche!=null&&Object.hasOwn(touche,'type');
    champs(touche,degrade?['de','vers','couleurs','type','force']:['centre','rayon','force','durete','rgb']);
    if(!unite(touche.force))refus('force attendue entre 0 et 1.');
    let x=[0,largeur-1],y=[0,hauteur-1],du=0,dv=0,longueur=0;
    if(degrade){
      if(!['lineaire','radial'].includes(touche.type)||!uv(touche.de)||!uv(touche.vers)||
         !Array.isArray(touche.couleurs)||touche.couleurs.length!==2||
         !rgb(touche.couleurs[0])||!rgb(touche.couleurs[1]))refus('dégradé invalide.');
      du=touche.vers[0]-touche.de[0];dv=touche.vers[1]-touche.de[1];longueur=Math.hypot(du,dv);
      if(!longueur)refus('extrémités du dégradé confondues.');
      du/=longueur;dv/=longueur;
    }else{
      if(!uv(touche.centre)||!rgb(touche.rgb)||!Number.isFinite(touche.rayon)||touche.rayon<=0||
         (touche.durete!==undefined&&!unite(touche.durete)))refus('centre, couleur, rayon ou dureté invalide.');
      x=intervalle(touche.centre[0],touche.rayon,largeur);
      y=intervalle(touche.centre[1],touche.rayon,hauteur);
    }
    if(touche.force>0&&x[1]>=x[0]&&y[1]>=y[0]){
      compter((x[1]-x[0]+1)*(y[1]-y[0]+1));
      travaux.push({touche,x,y,du,dv,longueur});
    }
  }

  const pixels=source?new Uint8Array(source.pixels):new Uint8Array(octets);
  if(creation){
    for(let i=0;i<largeur;i++)pixels.set(creation.rgb,3*i);
    for(let i=1;i<hauteur;i++)pixels.copyWithin(i*largeur*3,0,largeur*3);
  }
  const marques=new Uint8Array(largeur*hauteur);
  let texels=0,modifies=0;
  const couleur=canal==='couleur'||canal==='emission',valeur=n=>couleur?albedoTexture[n]:n;
  const entier=n=>couleur?teinteTexture[Math.round(n*4096)]:Math.round(n);
  for(const {touche,x,y,du,dv,longueur} of travaux){
    const {centre,rayon,durete=.5,force,de,type}=touche;
    const depart=(de?touche.couleurs[0]:touche.rgb).map(valeur);
    const delta=de?touche.couleurs[1].map((n,k)=>valeur(n)-depart[k]):[0,0,0];
    for(let j=y[0];j<=y[1];j++)for(let i=x[0];i<=x[1];i++){
      const colonne=(i+largeur)%largeur,ligne=(j+hauteur)%hauteur;
      const u=(colonne+.5)/largeur,v=(ligne+.5)/hauteur;
      let poids=force,fraction=0;
      if(de){
        const a=u-de[0],b=v-de[1];
        const distance=type==='radial'?Math.hypot(a,b):a*du+b*dv;
        fraction=Math.min(1,Math.max(0,distance/longueur));
      }else{
        let a=u-centre[0],b=v-centre[1];
        if(e.repetition){a-=Math.round(a);b-=Math.round(b)}
        const r=Math.hypot(a,b)/rayon;
        if(r>1)continue;
        if(r>durete)poids*=(1-r)/(1-durete);
        if(!poids)continue;
      }
      const indice=(hauteur-ligne-1)*largeur+colonne,p=3*indice;
      let change=false;
      for(let k=0;k<3;k++){
        const initial=source?source.pixels[p+k]:creation.rgb[k];
        const avant=valeur(pixels[p+k]),apres=depart[k]+fraction*delta[k];
        pixels[p+k]=entier(avant+poids*(apres-avant));
        if(pixels[p+k]!==initial)change=true;
      }
      if(!marques[indice])texels++;
      modifies+=Number(change)-Number(marques[indice]===2);
      marques[indice]=change?2:1;
    }
  }
  if(e.attendu!==undefined&&e.attendu!==texels)refus(texels+' texels touchés, '+e.attendu+' attendus.');
  const resultat=source&&!modifies?source:{largeur,hauteur,pixels};
  return {objet:appliquerTexture(o,resultat,cle),rapport:{canal,touches:e.touches.length,texels,modifies,largeur,hauteur}};
}
