function verifierPlisSommets(plis,n=300000){
  if(!Array.isArray(plis)||plis.length>n)throw Error('Liste de plis de sommet invalide.');
  const vus=new Set();
  for(const p of plis){
    if(!p||Object.keys(p).some(k=>k!=='sommet'&&k!=='poids')||
       !Number.isInteger(p.sommet)||p.sommet<0||p.sommet>=n||vus.has(p.sommet)||
       !Number.isFinite(p.poids)||p.poids<0||p.poids>1)
      throw Error('Chaque pli de sommet exige un sommet valide et unique et un poids de 0 à 1.');
    vus.add(p.sommet);
  }
}

// La géométrie vient de Rattle. Les UV restent attachés aux coins de chaque polygone.
function subdiviserCatmull(base,niveaux,plis,attendu,budget={triangles:200000,sommets:300000},squelette,affectation,poidsPlis,plisSommets){
  if(!Number.isInteger(niveaux)||niveaux<1||niveaux>3)throw Error('Entre 1 et 3 niveaux de subdivision.');
  if(!Array.isArray(plis))throw Error('Liste de plis invalide.');
  if(poidsPlis!==undefined&&(!Array.isArray(poidsPlis)||poidsPlis.length!==plis.length||
     Array.from(poidsPlis).some(w=>!Number.isFinite(w)||w<0||w>1)))
    throw Error('Un poids de 0 à 1 par arête de pli attendu.');
  if(attendu!==undefined&&(!Number.isInteger(attendu)||attendu<0))throw Error('Nombre de quads attendu invalide.');
  if(!Number.isInteger(budget?.triangles)||!Number.isInteger(budget?.sommets))throw Error('Budget de subdivision invalide.');
  const {pos,faces,uv,coutures}=base;
  if(!pos?.length||!faces?.length||pos.length%3||faces.length%3)throw Error('Base de subdivision invalide.');
  if(pos.length>900000||faces.length>600000)throw Error('Maillage trop lourd pour la subdivision.');
  if(uv===undefined?coutures!==undefined:uv?.length!==2*faces.length||coutures?.length!==faces.length)
    throw Error('Longueur de carte UV ou de coutures invalide.');
  if(affectation!==undefined&&(!(affectation instanceof Uint8Array)||affectation.length!==faces.length/3))
    throw Error('Affectation de matières par triangle invalide.');
  verifierBaseScene(base);
  const {quad,oppose,premier,coins}=quadsBoucles(base),marques=new Uint8Array(premier.length);
  if(oppose.includes(-2))throw Error('Arête non-manifold ou mal orientée.');
  for(const e of plis){
    if(!Number.isInteger(e)||e<0||e>=premier.length)throw Error('Arête de pli inconnue.');
    if(marques[e])throw Error('Arête de pli répétée.');
    marques[e]=1;
  }
  const drapeaux=Uint8Array.from(coins,e=>marques[e]),origine=[],fins=[];
  const provenance=base.attributs&&aPolygonesOBJ(base),matieres=affectation&&[];
  let quads=0,trianglesSeuls=0,diagonales=0,ngons=0;
  if(provenance){
    parcourirPolygonesOBJ(base,({t,fin,bords})=>{
      const contour=new Set(bords),depart=bords.indexOf(Math.min(...bords));
      for(let c=3*t;c<3*fin;c++){
        if(contour.has(c))continue;
        if(drapeaux[c])throw Error('Un pli ne peut pas suivre la diagonale d’un polygone OBJ.');
        drapeaux[c]=3;
      }
      if(affectation){
        for(let j=t+1;j<fin;j++)if(affectation[j]!==affectation[t])
          throw Error('Matières différentes dans un polygone OBJ.');
        matieres.push(affectation[t]);
      }
      for(let k=0;k<bords.length;k++)origine.push(bords[(depart+k)%bords.length]);
      fins.push(origine.length);
      diagonales+=bords.length-3;
      if(bords.length===3)trianglesSeuls++;
      else if(bords.length===4)quads++;
      else ngons++;
    },0,Infinity,true);
  }else for(let t=0;t<quad.length;t++){
    const d=quad[t],o=oppose[d];
    if(d>=0&&(!affectation||affectation[t]===affectation[Math.floor(o/3)])&&!(coutures?.[d]||coutures?.[o])&&(!uv||areteContinueUV(faces,uv,d,o))){
      if(o<d)continue;
      if(drapeaux[d])throw Error('Un pli ne peut pas suivre la diagonale d’un quad.');
      drapeaux[d]=drapeaux[o]=2;
      origine.push(suivantUV(d),avantBoucles(d),suivantUV(o),avantBoucles(o));
      quads++;diagonales++;
    }else{
      origine.push(3*t,3*t+1,3*t+2);
      trianglesSeuls++;
    }
    fins.push(origine.length);
    if(affectation)matieres.push(affectation[t]);
  }
  if(attendu!==undefined&&attendu!==quads)throw Error('Quads attendus : '+attendu+', détectés : '+quads+'.');
  let sommets=pos.length/3,aretes=premier.length-diagonales,polygones=fins.length,cotes=origine.length;
  for(let n=0;n<niveaux;n++){
    sommets+=aretes+polygones;
    if(2*cotes>Math.min(200000,budget.triangles)||sommets>Math.min(300000,budget.sommets))
      throw Error('Maillage trop lourd : budget de sommets ou triangles de la scène dépassé.');
    aretes=2*aretes+cotes;
    polygones=cotes;
    cotes*=4;
  }
  let champs=[];
  if(base.attributs){
    const tailles={sommets,aretes:aretes+polygones,faces:2*polygones,coins:6*polygones};
    const plafond=16*1024*1024;
    let octets=4*Object.values(tailles).reduce((a,b)=>a+b,0);
    for(const c of base.attributs.champs)octets+=tailles[c.mode]*c.valeurs.BYTES_PER_ELEMENT*(c.type==='vecteur'?3:1);
    if(octets>plafond||verifierAttributs(base,false,true)>plafond)throw Error('Attributs limités à 16 Mio par base.');
    champs=base.attributs.champs.filter(c=>!provenance||!champsPolygoneOBJ.includes(c.nom)).map(c=>{
      const largeur=c.type==='vecteur'?3:1,carte=estCarteNommeeUV(c),v=c.valeurs;
      for(let d=0;d<drapeaux.length;d++){
        if(drapeaux[d]<2)continue;
        const o=oppose[d];
        for(let k=0;k<largeur;k++){
          let conflit=false;
          if(c.mode==='faces')conflit=v[largeur*Math.floor(d/3)+k]!==v[largeur*Math.floor(o/3)+k];
          if(c.mode==='aretes')conflit=v[largeur*coins[d]+k]!==0;
          if(c.mode==='coins')conflit=carte&&k===2?v[3*d+2]!==0:v[largeur*d+k]!==v[largeur*suivantUV(o)+k];
          if(conflit)throw Error('Transfert ambigu de « '+c.nom+' » sur une diagonale du polygone.');
        }
      }
      let valeurs=v;
      if(c.mode!=='sommets'){
        const sources=c.mode==='faces'?fins.map((_,p)=>Math.floor(origine[p?fins[p-1]:0]/3)):
          c.mode==='aretes'?origine.map(i=>coins[i]):origine;
        valeurs=v.constructor.from({length:largeur*sources.length},(_,i)=>v[largeur*sources[Math.floor(i/largeur)]+i%largeur]);
      }
      return {c,largeur,carte,valeurs};
    });
  }
  let poids;
  if(poidsPlis!==undefined){
    const parArete=new Float64Array(premier.length);
    plis.forEach((e,i)=>parArete[e]=poidsPlis[i]);
    poids=Float64Array.from(coins,e=>parArete[e]);
  }
  let parSommet;
  if(plisSommets!==undefined){
    verifierPlisSommets(plisSommets,pos.length/3);
    parSommet=new Float64Array(pos.length/3);
    for(const p of plisSommets)parSommet[p.sommet]=p.poids;
  }
  const resultat=catmullRattle(base,drapeaux,niveaux,poids,parSommet);
  const incoherent=()=>Error('Topologie de subdivision incohérente avec Rattle.');
  if(resultat.pos.length!==3*sommets||resultat.faces.length!==6*polygones)throw incoherent();
  const ilotsAvant=uv?ilotsUV(base).nombre:0;
  let ids=Uint32Array.from(origine,c=>faces[c]),carte=uv&&new Float64Array(2*origine.length);
  let cout=coutures&&Uint8Array.from(origine,c=>coutures[c]);
  if(uv)for(let i=0;i<origine.length;i++)carte.set(uv.subarray(2*origine[i],2*origine[i]+2),2*i);
  // Les sommets conservés gardent leur liaison. Pour chaque nouveau point, combiner les os
  // communs à ses parents avant d’écrire les quatre emplacements de liaison.
  const interpoler=(cible,sommet,parents)=>{
    const masse=new Map();
    for(const v of parents)for(let k=4*v;k<4*v+4;k++){
      const m=squelette.poids[k],os=squelette.indices[k];
      if(m)masse.set(os,(masse.get(os)||0)+m);
    }
    if(masse.size>4)throw Error('Subdivision impossible : plus de quatre influences de squelette sur un sommet.');
    const osTries=Array.from(masse.keys()).sort((a,b)=>masse.get(b)-masse.get(a)||a-b);
    for(const [k,os] of osTries.entries()){
      const poids=Math.fround(masse.get(os)/parents.length);
      if(poids){cible.indices[4*sommet+k]=os;cible.poids[4*sommet+k]=poids}
    }
  };
  let matieresParents=matieres;
  let nbSommets=pos.length/3;
  for(let n=0;n<niveaux;n++){
    const milieux=new Map(),points=new Uint32Array(ids.length),enfants=new Uint32Array(4*ids.length);
    const uvEnfants=uv&&new Float64Array(2*enfants.length),coutEnfants=cout&&new Uint8Array(enfants.length);
    const matieresEnfants=affectation&&new Uint8Array(ids.length);
    let p=0;
    for(let debut=0;debut<ids.length;p++){
      const fin=n===0?fins[p]:debut+4;
      for(let i=debut;i<fin;i++){
        const a=ids[i],b=ids[i+1===fin?debut:i+1],cle=Math.min(a,b)*300000+Math.max(a,b);
        let point=milieux.get(cle);
        if(point===undefined)milieux.set(cle,point=nbSommets+milieux.size);
        points[i]=point;
      }
      debut=fin;
    }
    const premierCentre=nbSommets+milieux.size;
    for(const champ of champs)subdiviserChampCatmull(champ,ids,n===0?fins:null,premierCentre,p,milieux);
    let liaison;
    if(squelette){
      const taille=4*(premierCentre+p);
      liaison={...squelette,indices:new Uint8Array(taille),poids:new Float32Array(taille)};
      liaison.indices.set(squelette.indices);liaison.poids.set(squelette.poids);
      for(const [cle,milieu] of milieux)interpoler(liaison,milieu,[Math.floor(cle/300000),cle%300000]);
    }
    for(let debut=0,p=0;debut<ids.length;p++){
      const fin=n===0?fins[p]:debut+4,centre=[0,0];
      if(affectation)matieresEnfants.fill(matieresParents[p],debut,fin);
      if(liaison)interpoler(liaison,premierCentre+p,ids.subarray(debut,fin));
      if(uv)for(let i=debut;i<fin;i++)for(let k=0;k<2;k++)centre[k]+=carte[2*i+k]/(fin-debut);
      for(let i=debut;i<fin;i++){
        const precedent=i===debut?fin-1:i-1,suivant=i+1===fin?debut:i+1,j=4*i;
        enfants.set([ids[i],points[i],premierCentre+p,points[precedent]],j);
        if(!uv)continue;
        coutEnfants[j]=cout[i];coutEnfants[j+3]=cout[precedent];
        for(let k=0;k<2;k++){
          const v=carte[2*i+k];
          uvEnfants[2*j+k]=v;
          uvEnfants[2*(j+1)+k]=(v+carte[2*suivant+k])/2;
          uvEnfants[2*(j+2)+k]=centre[k];
          uvEnfants[2*(j+3)+k]=(v+carte[2*precedent+k])/2;
        }
      }
      debut=fin;
    }
    matieresParents=matieresEnfants;
    squelette=liaison;
    nbSommets=premierCentre+p;
    ids=enfants;carte=uvEnfants;cout=coutEnfants;
  }
  const diagonale=[0,1,2,0,2,3],uvFinal=uv&&new Float32Array(2*resultat.faces.length);
  const coutFinal=cout&&new Uint8Array(resultat.faces.length);
  for(let i=0;i<resultat.faces.length;i++){
    const c=4*Math.floor(i/6)+diagonale[i%6];
    if(ids[c]!==resultat.faces[i])throw incoherent();
    if(!uv)continue;
    uvFinal[2*i]=carte[2*c];uvFinal[2*i+1]=carte[2*c+1];
    if(i%6!==2&&i%6!==3)coutFinal[i]=cout[c];
  }
  const sortie={...base,...resultat};
  if(affectation)sortie.affectation=Uint8Array.from({length:resultat.faces.length/3},(_,t)=>matieresParents[Math.floor(t/2)]);
  if(squelette)sortie.squelette=squelette;
  let ilotsApres=0;
  if(uv){
    sortie.uv=uvFinal;sortie.coutures=coutFinal;
    verifierCoutures(sortie);
    ilotsApres=ilotsUV(sortie).nombre;
    if(ilotsAvant!==ilotsApres)throw Error('Nombre d’îlots UV modifié par la subdivision.');
  }
  if(base.attributs){
    const a=provenance?attributsQuadsOBJ(base,sortie):creerAttributs(sortie,base.attributs.prochain);
    a.sommets.set(base.attributs.sommets);
    const topo=champs.some(({c})=>c.mode==='aretes')&&topologieElements(sortie);
    for(const {c,largeur,carte,valeurs} of champs){
      const mode=c.mode;
      const v=mode==='sommets'?valeurs:new valeurs.constructor(largeur*a[mode].length);
      if(mode==='faces')for(let t=0;t<a.faces.length;t++){
        const debut=largeur*Math.floor(t/2);
        v.set(valeurs.subarray(debut,debut+largeur),largeur*t);
      }
      if(mode==='coins'||mode==='aretes')for(let i=0;i<sortie.faces.length;i++){
        const interne=i%6===2||i%6===3;
        if(interne&&mode==='aretes')continue;
        const j=4*Math.floor(i/6)+diagonale[i%6],dest=mode==='aretes'?topo.coins[i]:i;
        for(let k=0;k<largeur;k++)v[largeur*dest+k]=interne&&carte&&k===2?0:valeurs[largeur*j+k];
      }
      a.champs.push({...c,valeurs:v});
    }
    sortie.attributs=a;
  }
  const bords=premier.reduce((nombre,c)=>nombre+(oppose[c]===-1),0);
  const rapport={quads,trianglesSeuls,plis:plis.length,bords,ilotsAvant,ilotsApres};
  if(poidsPlis!==undefined)rapport.plisProgressifs=poidsPlis.filter(w=>w>0&&w<1).length;
  if(plisSommets!==undefined)rapport.plisSommets=plisSommets.length;
  if(provenance)Object.assign(rapport,{polygonesOBJ:fins.length,ngons});
  return {base:sortie,rapport};
}

// Les valeurs de coins et de côtés suivent les contours orientés entre deux niveaux.
function subdiviserChampCatmull(champ,ids,fins,premierCentre,nFaces,milieux){
  const {c,largeur,carte,valeurs}=champ,mode=c.mode,selection=c.type==='selection';
  const taille=mode==='sommets'?premierCentre+nFaces:mode==='faces'?ids.length:4*ids.length;
  const v=new valeurs.constructor(largeur*taille);
  if(mode==='sommets'){
    v.set(valeurs);
    for(const [cle,milieu] of milieux)for(let k=0;k<largeur;k++){
      const a=valeurs[largeur*Math.floor(cle/300000)+k],b=valeurs[largeur*(cle%300000)+k];
      v[largeur*milieu+k]=selection?a*b:(a+b)/2;
    }
  }
  for(let debut=0,p=0;debut<ids.length;p++){
    const fin=fins?fins[p]:debut+4;
    for(let k=0;k<largeur;k++){
      if(mode==='faces'){
        for(let i=debut;i<fin;i++)v[largeur*i+k]=valeurs[largeur*p+k];
        continue;
      }
      let centre=0;
      if(mode==='sommets'||mode==='coins'){
        for(let i=debut;i<fin;i++)centre+=valeurs[largeur*(mode==='sommets'?ids[i]:i)+k];
        centre=selection?Number(centre===fin-debut):centre/(fin-debut);
      }
      if(mode==='sommets'){v[largeur*(premierCentre+p)+k]=centre;continue}
      for(let i=debut;i<fin;i++){
        const avant=i===debut?fin-1:i-1,apres=i+1===fin?debut:i+1;
        const a=valeurs[largeur*i+k],b=valeurs[largeur*apres+k],d=valeurs[largeur*avant+k],j=4*largeur*i+k;
        v[j]=a;
        if(mode==='aretes'||carte&&k===2){v[j+3*largeur]=d;continue}
        v[j+largeur]=selection?a*b:(a+b)/2;
        v[j+2*largeur]=centre;
        v[j+3*largeur]=selection?a*d:(a+d)/2;
      }
    }
    debut=fin;
  }
  champ.valeurs=v;
}
