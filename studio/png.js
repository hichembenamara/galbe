// Lecture brute pour les cartes de données, sans conversion de profil ni de gamma.
function analyserPNG(png){
  const refuser=()=>{throw Error('PNG invalide. Fournir un PNG gris ou RVB 8 bits non entrelacé, avec ou sans alpha, sans animation.')};
  if(png.length<45||[137,80,78,71,13,10,26,10].some((v,i)=>png[i]!==v))refuser();
  const vue=new DataView(png.buffer,png.byteOffset,png.byteLength),crc=controlePNG();
  const largeur=vue.getUint32(16),hauteur=vue.getUint32(20);
  tailleTexture({largeur,hauteur});
  const canaux=({0:1,2:3,4:2,6:4})[png[25]];
  const blocs=[];
  let fin=false;
  for(let i=8;i+12<=png.length;){
    const n=vue.getUint32(i),type=String.fromCharCode(...png.subarray(i+4,i+8)),p=i+8;
    if(p+n+4>png.length||crc(png,i+4,p+n)!==vue.getUint32(p+n))refuser();
    if(i===8){
      if(type!=='IHDR'||n!==13||png[24]!==8||!canaux||png[26]||png[27]||png[28])refuser();
    }else if(type==='IDAT'){
      if(blocs.length>=8192)refuser();
      blocs.push(png.subarray(p,p+n));
    }else if(type==='IEND'){
      fin=n===0&&p+4===png.length;
      break;
    }else if(type==='acTL'||type==='tRNS'||(type!=='PLTE'&&!(png[i+4]&32)))refuser();
    i=p+n+4;
  }
  if(!fin||!blocs.length)refuser();
  const ligne=largeur*canaux+1;
  return {largeur,hauteur,canaux,ligne,taille:hauteur*ligne,blocs};
}

function pixelsPNG({largeur,hauteur,canaux,ligne,taille},donnees,rugosite){
  const refuser=()=>{throw Error('Données PNG invalides.')};
  if(donnees.length!==taille)refuser();
  const pixels=new Uint8Array(largeur*hauteur*3);
  for(let y=0,j=0;y<taille;y+=ligne){
    const filtre=donnees[y];
    if(filtre>4)refuser();
    for(let i=y+1;i<y+ligne;i++){
      const a=i>y+canaux?donnees[i-canaux]:0,b=y?donnees[i-ligne]:0,c=y&&i>y+canaux?donnees[i-ligne-canaux]:0;
      if(filtre===1)donnees[i]+=a;
      if(filtre===2)donnees[i]+=b;
      if(filtre===3)donnees[i]+=(a+b)>>1;
      if(filtre===4){
        const da=Math.abs(b-c),db=Math.abs(a-c),dc=Math.abs(a+b-2*c);
        donnees[i]+=da<=db&&da<=dc?a:db<=dc?b:c;
      }
    }
    for(let i=y+1;i<y+ligne;i+=canaux){
      const alpha=!rugosite&&canaux%2===0?donnees[i+canaux-1]:255;
      for(let k=0;k<3;k++)pixels[j++]=255-alpha+Math.round(donnees[canaux<3?i:i+k]*alpha/255);
    }
  }
  return {largeur,hauteur,pixels};
}
