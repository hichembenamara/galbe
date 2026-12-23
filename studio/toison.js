// Les tubes de fibres.rt se suivent par racine, du premier anneau au dernier.
function suivreToison(objet,racines,temps,echantillons,cotes,disponibles=600000){
  const repos=objet.base.pos,nombre=racines.length/17,sommets=repos.length/3,parFibre=sommets/nombre;
  if(!(racines instanceof Float64Array)||!Number.isInteger(nombre)||nombre<1||
     !Number.isInteger(cotes)||cotes<3||cotes>12||!Number.isInteger(parFibre/cotes)||parFibre<2*cotes||
     !Array.isArray(temps)||temps.length<3||temps.length>601||temps.length%2!==1||temps[0]!==0||
     !Array.isArray(echantillons)||echantillons.length!==temps.length)
    throw Error('Toison — tubes, racines ou grille de suivi invalides.');
  for(let k=0;k<temps.length;k++){
    const pose=echantillons[k];
    if(!Number.isFinite(temps[k])||k&&temps[k]<=temps[k-1]||!(pose instanceof Float64Array)||
       pose.length!==12*nombre||!pose.every(Number.isFinite))throw Error('Toison — échantillon de suivi invalide.');
  }
  const relatif=repos.map((v,j)=>v-racines[17*Math.floor(j/(3*parFibre))+4+j%3]);
  function coord(m,i,axe,j){
    const r=i+3+3*axe;
    return m[i+axe]+m[r]*relatif[j]+m[r+1]*relatif[j+1]+m[r+2]*relatif[j+2];
  }
  function deformer(k,pos){
    const m=echantillons[k];
    for(let i=0;i<nombre;i++)for(let j=3*parFibre*i;j<3*parFibre*(i+1);j+=3)
      for(let axe=0;axe<3;axe++)pos[j+axe]=coord(m,12*i,axe,j);
    return pos;
  }
  const seuil2=1e-18; // En dessous de 1e-9 mm, départager les arrondis par les pointes.
  function intervalle(g,d){
    const a=echantillons[g],b=echantillons[d],erreur=new Float64Array(12);
    const bilan={g,d,racine2:0,pointe2:0,cleRacine:g,clePointe:g};
    for(let k=g+1;k<d;k++){
      const m=echantillons[k],u=(temps[k]-temps[g])/(temps[d]-temps[g]);
      for(let i=0;i<nombre;i++){
        const s=12*i;
        // La différence de deux transformations affines s'applique à tout l'anneau.
        for(let h=0;h<12;h++)erreur[h]=m[s+h]-(a[s+h]+u*(b[s+h]-a[s+h]));
        const racine2=erreur[0]**2+erreur[1]**2+erreur[2]**2;
        if(racine2>bilan.racine2){bilan.racine2=racine2;bilan.cleRacine=k}
        const fin=3*parFibre*(i+1);
        for(let j=fin-3*cotes;j<fin;j+=3){
          const pointe2=coord(erreur,0,0,j)**2+coord(erreur,0,1,j)**2+coord(erreur,0,2,j)**2;
          if(pointe2>bilan.pointe2){bilan.pointe2=pointe2;bilan.clePointe=k}
        }
      }
    }
    return bilan;
  }
  const dernier=temps.length-1,intervalles=[intervalle(0,dernier)];
  while(intervalles.length<8){
    let racine=0,pointe=0;
    for(let i=1;i<intervalles.length;i++){
      if(intervalles[i].racine2>intervalles[racine].racine2)racine=i;
      if(intervalles[i].pointe2>intervalles[pointe].pointe2)pointe=i;
    }
    const ancrer=intervalles[racine].racine2>seuil2;
    if(!ancrer&&intervalles[pointe].pointe2<=seuil2)break;
    const i=ancrer?racine:pointe,{g,d,cleRacine,clePointe}=intervalles[i],k=ancrer?cleRacine:clePointe;
    intervalles.splice(i,1,intervalle(g,k),intervalle(k,d));
  }
  if(sommets*intervalles.length>disponibles)throw Error('Suivi limité à 600 000 décalages de forme cumulés.');
  const base={...objet.base,pos:deformer(0,new Float64Array(repos.length))};
  const indices=Uint32Array.from({length:sommets},(_,i)=>i);
  const formes=intervalles.map(({d},i)=>{
    const delta=deformer(d,new Float64Array(repos.length));
    for(let j=0;j<delta.length;j++)delta[j]-=base.pos[j];
    return {nom:'Toison '+(i+1),indices,delta,poids:d===dernier?1:0};
  });
  const anime=animerFormes({...objet,base},formes,'Suivi des fibres',temps[dernier],[0,...intervalles.map(({d})=>temps[d])]);
  let derive2=0,ecart2=0;
  const exact=new Float64Array(repos.length);
  for(let k=0;k<temps.length;k++){
    const lu=poserPeau(anime,temps[k]),m=echantillons[k];
    deformer(k,exact);
    for(let i=0;i<nombre;i++){
      const debut=3*parFibre*i,fin=debut+3*parFibre;
      let x=0,y=0,z=0;
      for(let j=debut;j<fin;j+=3){
        ecart2=Math.max(ecart2,(lu[j]-exact[j])**2+(lu[j+1]-exact[j+1])**2+(lu[j+2]-exact[j+2])**2);
        if(j<debut+3*cotes){x+=lu[j]-m[12*i];y+=lu[j+1]-m[12*i+1];z+=lu[j+2]-m[12*i+2]}
      }
      derive2=Math.max(derive2,(x*x+y*y+z*z)/(cotes*cotes));
    }
  }
  return {objet:anime,deriveMm:Math.sqrt(derive2),ecartMm:Math.sqrt(ecart2)};
}
