// Géométrie évaluée en mm, Z haut. Les indices d’origine restent dans leur ordre par objet.
function ecrirePLY(objets){
  const refus=message=>{throw Error('Export PLY : '+message)};
  const type=v=>Object.prototype.toString.call(v).slice(8,-1);
  const octet=x=>Number.isInteger(x)&&x>=0&&x<=255;
  function verifierRGB(rgb){
    if(!Array.isArray(rgb)||rgb.length!==3||!octet(rgb[0])||!octet(rgb[1])||!octet(rgb[2]))
      refus('trois octets sRGB attendus.');
  }
  const empaqueter=(r,g,b)=>(r<<16)|(g<<8)|b;
  function moduler(octet,coefficient){
    const c=albedoTexture[octet]*coefficient;
    return Math.round(255*(c<=.0031308?12.92*c:1.055*c**(1/2.4)-.055));
  }
  if(!Array.isArray(objets)||!objets.length||objets.length>64)refus('entre 1 et 64 objets visibles attendus.');
  let sommets=0,triangles=0;
  for(const {pos,faces} of objets){
    if(type(pos)!=='Float64Array'||pos.length<9||pos.length%3)refus('positions invalides.');
    if(type(faces)!=='Uint32Array'||!faces.length||faces.length%3)refus('faces invalides.');
    sommets+=pos.length/3;triangles+=faces.length/3;
  }
  if(sommets>300000||triangles>200000)refus('limite de 300 000 sommets ou 200 000 triangles dépassée.');

  const lots=[],indices=new Uint32Array(3*triangles);
  let premier=0,coin=0;
  for(const {pos,faces,rgb,matieres,affectation,couleurs} of objets){
    const n=pos.length/3;
    if(!pos.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e6))refus('coordonnée hors limites.');
    if(couleurs!==undefined&&(type(couleurs)!=='Float32Array'||couleurs.length!==3*faces.length||
       !couleurs.every(x=>x>=0&&x<=1)))refus('couleurs des coins invalides.');
    if(matieres!==undefined||affectation!==undefined){
      if(!Array.isArray(matieres)||!matieres.length||matieres.length>16||type(affectation)!=='Uint8Array'||
         affectation.length!==faces.length/3||affectation.some(x=>x>matieres.length))refus('affectation des matières invalide.');
    }
    const palette=[rgb,...(matieres??[]).map(m=>m?.rgb)];
    palette.forEach(verifierRGB);
    const teintes=new Array(n).fill(-1),copies=[],variantes=new Map();
    for(let i=0;i<faces.length;i+=3){
      if(faces[i]>=n||faces[i+1]>=n||faces[i+2]>=n)refus('indice de sommet hors limites.');
      verifierTriangleElements(pos,faces[i],faces[i+1],faces[i+2]);
      const [r,g,b]=palette[affectation?.[i/3]??0],uniforme=empaqueter(r,g,b);
      for(let j=i;j<i+3;j++){
        const s=faces[j];
        const couleur=couleurs?empaqueter(moduler(r,couleurs[3*j]),moduler(g,couleurs[3*j+1]),moduler(b,couleurs[3*j+2])):uniforme;
        let indice=s;
        if(teintes[s]===-1)teintes[s]=couleur;
        else if(teintes[s]!==couleur){
          const cle=s*0x1000000+couleur;
          indice=variantes.get(cle);
          if(indice===undefined){
            if(++sommets>300000)refus('limite de 300 000 sommets après dédoublement.');
            indice=teintes.length;
            variantes.set(cle,indice);teintes.push(couleur);copies.push(s);
          }
        }
        indices[coin++]=premier+indice;
      }
    }
    lots.push({pos,teintes,copies,defaut:empaqueter(...rgb)});
    premier+=teintes.length;
  }

  const entete=['ply','format binary_little_endian 1.0','comment Galbe - mm, Z haut',
    'element vertex '+sommets,'property double x','property double y','property double z',
    'property uchar red','property uchar green','property uchar blue','element face '+triangles,
    'property list uchar int vertex_indices','end_header',''].join('\n');
  const octets=new Uint8Array(entete.length+27*sommets+13*triangles),vue=new DataView(octets.buffer);
  for(let i=0;i<entete.length;i++)octets[i]=entete.charCodeAt(i);
  let p=entete.length;
  for(const {pos,teintes,copies,defaut} of lots){
    const n=pos.length/3;
    for(let i=0;i<teintes.length;i++){
      const s=i<n?i:copies[i-n],rgb=teintes[i]===-1?defaut:teintes[i];
      for(let k=0;k<3;k++,p+=8)vue.setFloat64(p,pos[3*s+k],true);
      octets[p++]=rgb>>16;octets[p++]=rgb>>8;octets[p++]=rgb;
    }
  }
  for(let j=0;j<indices.length;j+=3){
    octets[p++]=3;
    for(let k=0;k<3;k++,p+=4)vue.setInt32(p,indices[j+k],true);
  }
  return octets;
}
