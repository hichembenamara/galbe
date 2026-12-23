// Les correspondances désignent les triangles de la base avant toute pose ou forme.
function transfererPeau(source,correspondances){
  const {pos,faces}=source?.base??{};
  if(!pos||pos.length<9||pos.length%3||pos.length>900000||
     !faces||faces.length<3||faces.length%3||faces.length>600000)
    throw Error('Base de transfert invalide ou trop volumineuse.');
  verifierBaseScene({pos,faces});
  if(!(correspondances instanceof Float64Array)||!correspondances.length||correspondances.length%5||
     correspondances.length>1500000)throw Error('Cinq valeurs par sommet et 300 000 sommets au maximum attendus.');
  const n=correspondances.length/5;
  for(let i=0;i<correspondances.length;i+=5){
    const face=correspondances[i],a=correspondances[i+1],b=correspondances[i+2],c=correspondances[i+3];
    if(!Number.isInteger(face)||face<0||face>=faces.length/3)throw Error('Face source absente au sommet '+i/5+'.');
    if(!(a>=0&&a<=1&&b>=0&&b<=1&&c>=0&&c<=1&&Math.abs(a+b+c-1)<=1e-9))
      throw Error('Poids barycentriques invalides au sommet '+i/5+'.');
    if(!Number.isFinite(correspondances[i+4])||correspondances[i+4]<0)
      throw Error('Distance de projection invalide au sommet '+i/5+'.');
  }
  const resultat={perteMax:0},rig=source.squelette;
  if(rig!==undefined)verifierSquelette(source,false,true);
  if(source.formes!==undefined&&verifierFormes(source,false,true)>600000)
    throw Error('600 000 décalages de forme au maximum.');
  if(rig){
    const indices=new Uint8Array(4*n),poids=new Float32Array(4*n);
    const masse=new Float64Array(rig.os.length),actifs=[];
    for(let i=0;i<n;i++){
      const debut=5*i,face=3*correspondances[debut];
      for(let j=0;j<3;j++){
        const sommet=4*faces[face+j],b=correspondances[debut+j+1];
        for(let k=sommet;k<sommet+4;k++){
          const m=b*rig.poids[k],os=rig.indices[k];
          if(!m)continue;
          if(!masse[os])actifs.push(os);
          masse[os]+=m;
        }
      }
      actifs.sort((a,b)=>masse[b]-masse[a]||a-b);
      let gardee=0,perdue=0;
      for(let k=0;k<actifs.length;k++){
        if(k<4)gardee+=masse[actifs[k]];else perdue+=masse[actifs[k]];
      }
      resultat.perteMax=Math.max(resultat.perteMax,perdue/(perdue+gardee));
      for(let k=0;k<Math.min(4,actifs.length);k++){
        const p=Math.fround(masse[actifs[k]]/gardee);
        if(p){indices[4*i+k]=actifs[k];poids[4*i+k]=p}
      }
      for(const os of actifs)masse[os]=0;
      actifs.length=0;
    }
    resultat.squelette={...rig,indices,poids};
  }
  if(source.formes){
    let total=0;
    resultat.formes=source.formes.map(forme=>{
      const offsets=new Int32Array(pos.length/3),indices=[],delta=[];
      forme.indices.forEach((s,k)=>{offsets[s]=1+3*k});
      for(let i=0;i<n;i++){
        const debut=5*i,face=3*correspondances[debut];
        const somme=correspondances[debut+1]+correspondances[debut+2]+correspondances[debut+3];
        let x=0,y=0,z=0;
        for(let j=0;j<3;j++){
          const k=offsets[faces[face+j]]-1;
          if(k<0)continue;
          const b=correspondances[debut+j+1];
          x+=b*forme.delta[k];y+=b*forme.delta[k+1];z+=b*forme.delta[k+2];
        }
        if(x||y||z){
          if(++total>600000)throw Error('Transfert supérieur à 600 000 décalages de forme.');
          indices.push(i);
          // La combinaison convexe reste dans les bornes, même après arrondi flottant.
          for(const d of [x,y,z])delta.push(Math.max(-1e6,Math.min(1e6,d/somme)));
        }
      }
      if(!indices.length)throw Error('La forme « '+forme.nom+' » disparaît lors du transfert.');
      return {...forme,indices:Uint32Array.from(indices),delta:Float64Array.from(delta)};
    });
  }
  return resultat;
}
