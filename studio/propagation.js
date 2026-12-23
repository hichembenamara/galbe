// La correspondance désigne, pour chaque élément de sortie, sa source dans la base.
function propagerAttributs(avant,apres,correspondance){
  const invalide=()=>{throw Error('Correspondance topologique invalide ou ambiguë.');};
  const {sommets,coins,diagonale}=correspondance||{}, n=avant.pos.length/3;
  const indices=(x,taille)=>Object.prototype.toString.call(x)==='[object Int32Array]'&&x.length===taille;
  if(!indices(sommets,apres.pos.length/3)||!indices(coins,apres.faces.length)||coins.length%3)invalide();

  const biseau=Object.hasOwn(correspondance,'aretesBiseau');
  const originaux=sommets.slice(),occurrences=new Uint8Array(n);
  for(let i=0;i<sommets.length;i++){
    const source=sommets[i];
    if(biseau&&i<n&&source!==i)invalide();
    if(!biseau&&source===-1&&i>=n)continue; // anneau intermédiaire d'un pont
    if(source<0||source>=n)invalide();
    if(occurrences[source]){
      // L'extrusion garde l'original à son indice et ajoute son double après les sommets existants.
      if(i<n||sommets[source]!==source||(!biseau&&occurrences[source]!==1))invalide();
      originaux[i]=-1;
    }
    occurrences[source]=biseau?1:occurrences[source]+1;
  }

  const faces=new Int32Array(coins.length/3).fill(-1),vus=new Uint8Array(avant.faces.length);
  // La rotation remplace un coin de chacun des deux triangles en conservant les faces.
  if(diagonale){
    const [k,j]=diagonale,p=suivantUV(k),q=suivantUV(j);
    if(biseau||coins.length!==avant.faces.length||sommets.length!==n||sommets.some((v,i)=>v!==i)||
      ![k,j].every(i=>Number.isInteger(i)&&i>=0&&i<coins.length)||Math.floor(k/3)===Math.floor(j/3)||
      avant.faces[k]!==avant.faces[q]||avant.faces[j]!==avant.faces[p]||
      apres.faces[p]!==avant.faces[suivantUV(q)]||apres.faces[q]!==avant.faces[suivantUV(p)]||
      coins.some((v,i)=>v!==(i===p||i===q?-1:i)))invalide();
  }
  for(let i=0;i<coins.length;i++){
    const source=coins[i];
    if(source< -1||source>=avant.faces.length||apres.faces[i]>=sommets.length)invalide();
    const t=Math.floor(i/3),face=diagonale?t:Math.floor(source/3);
    if(i%3===0)faces[t]=face;
    else if(faces[t]!==face)invalide();
    if(source>=0){
      if((!biseau&&vus[source])||sommets[apres.faces[i]]!==avant.faces[source])invalide();
      vus[source]=1;
    }
  }

  const anciennes=topologieElements(avant).aretes,topo=topologieElements(apres),nouvelles=topo.aretes;
  const paires=new Map(),aretes=new Int32Array(nouvelles.length/2).fill(-1);
  for(let i=0;i<anciennes.length;i+=2)paires.set(anciennes[i]*n+anciennes[i+1],i/2);
  if(biseau&&!indices(correspondance.aretesBiseau,aretes.length))invalide();
  for(let i=0;i<nouvelles.length;i+=2){
    const parents=biseau?sommets:originaux,a=parents[nouvelles[i]],b=parents[nouvelles[i+1]];
    const paire=a<0||b<0?-1:paires.get(Math.min(a,b)*n+Math.max(a,b))??-1;
    if(biseau){
      // Une diagonale de bande peut partager les deux parents d'un rail sans en être un.
      const source=correspondance.aretesBiseau[i/2];
      if(source!==-1&&(source<0||source!==paire))invalide();
      aretes[i/2]=source;
    }else aretes[i/2]=paire;
  }

  const attributs=avant.attributs,sources={sommets:originaux,aretes,faces,coins};
  let octets=4*(sommets.length+aretes.length+faces.length+coins.length);
  for(const {mode,type} of attributs.champs)
    octets+=sources[mode].length*(type==='vecteur'?24:type==='nombre'?8:1);
  if(octets>16*1024*1024)throw Error('Attributs limités à 16 Mio par scène.');
  const resultat={prochain:attributs.prochain};
  if(!Number.isInteger(resultat.prochain)||resultat.prochain<1||resultat.prochain>1e9)
    throw Error('Compteur d’identifiants invalide.');
  for(const [mode,indices] of Object.entries(sources)){
    // Une source scindée transmet ses champs à chacun, mais son ID devient périmé.
    const multiples=biseau&&mode!=='sommets'?new Uint32Array(attributs[mode].length):null;
    if(multiples)for(const source of indices)if(source>=0)multiples[source]++;
    resultat[mode]=Uint32Array.from(indices,source=>{
      if(source>=0&&(!multiples||multiples[source]===1))return attributs[mode][source];
      if(resultat.prochain>=1e9)throw Error('Limite d’identifiants atteinte.');
      return resultat.prochain++;
    });
  }
  const cartes=new Set(attributs.champs.filter(estCarteNommeeUV));
  let bordsNeufs;
  if(biseau)for(const {nom,valeurs} of cartes){
    if(!avant.uv||!apres.uv||!avant.coutures||!apres.coutures||avant.faces.some((_,i)=>
      valeurs[3*i]!==avant.uv[2*i]||valeurs[3*i+1]!==avant.uv[2*i+1]||valeurs[3*i+2]!==avant.coutures[i]))
      throw Error('Transfert ambigu de la carte UV nommée « '+nom+' » par le biseau.');
  }
  if(!biseau&&!diagonale&&cartes.size&&coins.includes(-1)){
    if(apres.uv?.length!==2*coins.length||apres.coutures?.length!==coins.length)
      throw Error('Aucun transfert UV fiable pour les nouveaux coins de la carte nommée.');
    // L’extrusion et le pont produisent leurs propres îlots, indépendants de la carte d’origine.
    bordsNeufs=new Uint8Array(aretes.length);
    for(let i=0;i<coins.length;i++)if(coins[i]<0&&apres.coutures[i])bordsNeufs[topo.coins[i]]=1;
  }
  resultat.champs=attributs.champs.map(champ=>{
    const {nom,mode,type,valeurs}=champ;
    if(diagonale&&mode==='coins')return {...champ,valeurs:tournerChampCoins(champ,cartes.has(champ),diagonale)};
    const indices=mode==='sommets'&&(biseau||type!=='selection')?sommets:sources[mode];
    const largeur=type==='vecteur'?3:1;
    const sortie=type==='selection'?new Uint8Array(indices.length):new Float64Array(largeur*indices.length);
    if(cartes.has(champ))for(let i=0;i<coins.length;i++){
      const source=coins[i];
      if(biseau||source<0){
        sortie[3*i]=apres.uv[2*i];
        sortie[3*i+1]=apres.uv[2*i+1];
        sortie[3*i+2]=apres.coutures[i];
      }else{
        const voisin=coins[suivantUV(i)],cote=suivantUV(source)===voisin?source:voisin;
        sortie[3*i]=valeurs[3*source];
        sortie[3*i+1]=valeurs[3*source+1];
        sortie[3*i+2]=bordsNeufs?.[topo.coins[i]]||valeurs[3*cote+2];
      }
    }else for(let i=0;i<indices.length;i++)if(indices[i]>=0){
      for(let k=0;k<largeur;k++)sortie[largeur*i+k]=valeurs[largeur*indices[i]+k];
    }
    return {nom,mode,type,valeurs:sortie};
  });
  return resultat;
}
