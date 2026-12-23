// Le plateau conserve le fichier. Le décodage Rattle et le filtrage survivent aux images d'un plan.
const cartesHDR=new WeakMap();
function lirePanorama(e){
  const source=e.hdr;
  let carte=cartesHDR.get(e);
  if(carte&&carte.source===source)return carte;
  if(typeof source!=='string'||!source.length||source.length>5592408||source.length%4||/[^A-Za-z0-9+/=]/.test(source))
    throw Error('Panorama HDR attendu en base64, 4 Mio maximum.');
  let brut;
  try{brut=atob(source)}catch{throw Error('Base64 HDR invalide.')}
  if(btoa(brut)!==source)throw Error('Base64 HDR non canonique.');
  const octets=new Uint8Array(brut.length);
  for(let i=0;i<brut.length;i++)octets[i]=brut.charCodeAt(i);
  const {largeur,hauteur,pixels}=panoramaRattle(octets);
  carte={source,largeur,hauteur,pixels,octets:octets.length};
  cartesHDR.set(e,carte);
  return carte;
}

function environnementHDR(e,couleur){
  const carte=lirePanorama(e);
  if(!carte.filtre){
    carte.filtre=filtrerHDR(carte.largeur,carte.hauteur,carte.pixels);
    delete carte.pixels;
  }
  const {lire,diffus}=carte.filtre;
  const a=((e.rotation??0)%360)*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  const tmp=new Float64Array(3);
  // Rotation inverse de la direction monde vers le panorama. La valeur négative demande le diffus.
  return (x,y,z,rough)=>{
    if(rough<0)diffus(c*x+s*y,c*y-s*x,z,tmp);
    else lire(c*x+s*y,c*y-s*x,z,rough,tmp);
    for(let i=0;i<3;i++)tmp[i]*=couleur[i];
    return tmp;
  };
}

function rapportPlateau(p){
  const e=p.environnement;
  if(!e?.hdr)return p;
  const {largeur,hauteur,octets}=lirePanorama(e);
  return {...p,environnement:{...e,hdr:{largeur,hauteur,octets}}};
}
