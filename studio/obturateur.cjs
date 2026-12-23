function obturateurFilm({obturateur=0,pasTemporels},images){
  if(!Number.isSafeInteger(images)||images<1)throw Error('Nombre d’images du film invalide.');
  if(!Number.isFinite(obturateur)||obturateur<0||obturateur>360)
    throw Error('Angle d’obturateur attendu entre 0 et 360 degrés.');
  if(obturateur===0){
    if(pasTemporels!==undefined)throw Error('Les pas temporels exigent un angle d’obturateur positif.');
    return {};
  }
  if(pasTemporels===undefined)pasTemporels=4;
  if(!Number.isInteger(pasTemporels)||pasTemporels<2||pasTemporels>16)
    throw Error('De 2 à 16 pas temporels entiers attendus.');
  return {obturateur,pasTemporels};
}

function instantsFilm({obturateur,pasTemporels},i,images){
  if(!obturateur||images===1)return [i];
  const rayon=obturateur/720,debut=Math.max(0,i-rayon),fin=Math.min(images-1,i+rayon);
  const pas=(fin-debut)/pasTemporels;
  return Array.from({length:pasTemporels},(_,j)=>debut+(j+.5)*pas);
}

function exposerFilm(instants,rendre){
  if(!instants.length)throw Error('Au moins un instant de film attendu.');
  let sortie,sommes;
  for(const instant of instants){
    const rgba=rendre(instant);
    if(!(rgba instanceof Uint8ClampedArray)||!rgba.length||rgba.length%4||sortie&&rgba.length!==sortie.length)
      throw Error('Pixels RGBA de même taille attendus pour chaque instant.');
    if(!sortie){
      sortie=rgba.slice();
      if(instants.length===1)return sortie;
      sommes=new Float64Array(rgba.length);
    }
    for(let i=0;i<rgba.length;i+=4){
      const alpha=rgba[i+3];
      if(alpha){
        for(let c=0;c<3;c++)sommes[i+c]+=albedoTexture[rgba[i+c]]*alpha;
        sommes[i+3]+=alpha;
      }else if(rgba[i]!==sortie[i]||rgba[i+1]!==sortie[i+1]||rgba[i+2]!==sortie[i+2]){
        // À alpha nul sur toute l’exposition, garder le RVB caché si tous les instants concordent.
        sortie.fill(0,i,i+3);
      }
    }
  }
  for(let i=0;i<sortie.length;i+=4){
    const alpha=sommes[i+3];
    if(!alpha)continue;
    for(let c=0;c<3;c++){
      const v=sommes[i+c]/alpha;
      sortie[i+c]=255*(v<=.0031308?12.92*v:1.055*v**(1/2.4)-.055);
    }
    sortie[i+3]=alpha/instants.length;
  }
  return sortie;
}
