// Réalisation de la pile sur une base munie d’identifiants persistants.
function realiserPileAttributs(base,pile){
  if(base.attributs===undefined)throw Error('Attributs de maillage attendus.');
  if(!Array.isArray(pile)||pile.length>16)throw Error('La pile doit contenir au plus 16 modificateurs.');
  const plafond=16*1024*1024;
  if(verifierAttributs(base,false,true)>plafond)throw Error('Attributs limités à 16 Mio par base.');
  const etapes=[],ambigue=()=>{throw Error('Correspondance de pile ambiguë.');};
  let mesh=base,lot=[];
  const appliquer=()=>{mesh=appliquerPile(mesh,lot);lot=[];};
  for(const entree of pile){
    const m=entree&&{...entree};
    if(m?.actif!==true||!['subdiviser','reseau','miroir'].includes(m.type)){lot.push(m);continue;}
    if(base.epingles)throw Error('Libérer les épingles UV avant de réaliser cette pile.');
    const subdivision=m.type==='subdiviser',deux=subdivision&&m.valeur===2;
    for(let i=0;i<(deux?2:1);i++){
      lot.push(deux?{...m,valeur:1}:m);
      appliquer();
      etapes.push({type:m.type,faces:mesh.faces,topo:topologieElements(mesh)});
    }
  }
  if(lot.length||!etapes.length)appliquer();
  if(!etapes.length)return conserverEpinglesUV(base,mesh);

  const modes=['sommets','aretes','faces','coins'];
  const tailles=({topo,faces})=>({sommets:topo.nombre,aretes:topo.aretes.length/2,faces:faces.length/3,coins:faces.length});
  const derniere=tailles(etapes[etapes.length-1]);
  let attributs=base.attributs,octets=4*modes.reduce((s,mode)=>s+derniere[mode],0);
  for(const c of attributs.champs)octets+=derniere[c.mode]*(c.type==='selection'?1:c.type==='vecteur'?24:8);
  if(octets>plafond)throw Error('Attributs limités à 16 Mio par base.');

  let avant={faces:base.faces,topo:topologieElements(base)};
  const coinsEnfants=[0,3,5,3,1,4,5,4,2,3,4,5]; // A, B, C puis AB, BC, CA dans le triangle parent
  const cotesEnfants=[0,-1,2,0,1,-1,-1,1,2,-1,-1,-1]; // côté parent de chaque demi-arête, -1 à l’intérieur
  for(const apres of etapes){
    const n=tailles(apres),v=avant.topo.nombre,aretes=avant.topo.aretes;
    const subdivision=apres.type==='subdiviser',miroir=apres.type==='miroir';
    const sortie={prochain:attributs.prochain,champs:[]};
    for(const mode of modes)sortie[mode]=new Uint32Array(n[mode]);
    const champs={sommets:[],aretes:[],faces:[],coins:[]},cartes=[];
    for(const c of attributs.champs){
      const largeur=c.type==='vecteur'?3:1;
      const valeurs=c.type==='selection'?new Uint8Array(n[c.mode]):new Float64Array(largeur*n[c.mode]);
      if(estCarteNommeeUV(c))cartes.push({source:c.valeurs,valeurs});
      else champs[c.mode].push({source:c.valeurs,valeurs,largeur,selection:c.type==='selection'});
      sortie.champs.push({...c,valeurs});
    }
    const transmettre=(mode,i,conserve,source,voisin=-1)=>{
      if(!conserve&&sortie.prochain>=1e9)throw Error('Limite d’identifiants atteinte.');
      sortie[mode][i]=conserve?attributs[mode][source]:sortie.prochain++;
      if(source<0)return;
      for(const {valeurs,largeur,selection,source:entree} of champs[mode])for(let k=0;k<largeur;k++){
        const a=entree[source*largeur+k],b=voisin<0?a:entree[voisin*largeur+k];
        valeurs[i*largeur+k]=voisin<0?a:selection?a*b:(a+b)/2;
      }
    };
    for(let i=0;i<n.sommets;i++){
      if(subdivision&&i>=v)transmettre('sommets',i,false,aretes[2*(i-v)],aretes[2*(i-v)+1]);
      else transmettre('sommets',i,i<v,i%v);
    }
    const parents=new Map();
    if(!subdivision)for(let i=0;i<aretes.length;i+=2)parents.set(aretes[i]*v+aretes[i+1],i/2);
    for(let i=0;i<n.aretes;i++){
      const a=apres.topo.aretes[2*i],b=apres.topo.aretes[2*i+1];
      if(subdivision){
        const e=b-v;
        if(e<0||e>=aretes.length/2||(a<v&&aretes[2*e]!==a&&aretes[2*e+1]!==a))ambigue();
        transmettre('aretes',i,false,a<v?e:-1);
      }else{
        const e=parents.get((a%v)*v+b%v);
        if(e===undefined||Math.floor(a/v)!==Math.floor(b/v))ambigue();
        transmettre('aretes',i,b<v,e);
      }
    }
    const f=avant.faces.length/3;
    for(let i=0;i<n.faces;i++)transmettre('faces',i,!subdivision&&i<f,subdivision?Math.floor(i/4):i%f);
    for(let i=0;i<n.coins;i++){
      let a,voisin=-1,couture,conserve;
      if(subdivision){
        const debut=3*Math.floor(i/12),coin=coinsEnfants[i%12],cote=cotesEnfants[i%12],milieu=coin>=3;
        a=debut+coin%3;
        if(apres.faces[i]!== (milieu?v+avant.topo.coins[a]:avant.faces[a])||
           avant.faces[a]===avant.faces[suivantUV(a)])ambigue();
        conserve=!milieu;
        if(milieu)voisin=suivantUV(a);
        couture=cote<0?-1:debut+cote;
      }else{
        const copie=Math.floor(i/avant.faces.length),j=i%avant.faces.length;
        a=miroir&&copie&&j%3?j-j%3+3-j%3:j;
        if(apres.faces[i]!==copie*v+avant.faces[a])ambigue();
        conserve=copie===0;
        couture=miroir&&copie?j-j%3+2-j%3:j;
      }
      transmettre('coins',i,conserve,a,voisin);
      for(const {source,valeurs} of cartes){
        for(let k=0;k<2;k++){
          const x=Math.fround(source[3*a+k]);
          valeurs[3*i+k]=voisin<0?x:Math.fround((x+Math.fround(source[3*voisin+k]))/2);
        }
        valeurs[3*i+2]=couture<0?0:source[3*couture+2];
      }
    }
    avant=apres;attributs=sortie;
  }
  return {...mesh,attributs};
}

// Les peaux alternent face par face. Chaque flanc commence par le côté source inversé.
function transfererCoque(base,coque,affectation,dernier=0){
  const a=base.attributs,v=base.pos.length/3,f=base.faces.length/3,h=coque.faces.length/3;
  const sortie={},limite=16*1024*1024;
  if(!a&&affectation===undefined)return sortie;
  if(affectation!==undefined&&(!(affectation instanceof Uint8Array)||affectation.length!==f))
    throw Error('Affectation de matières invalide.');
  const tailles={sommets:2*v,aretes:3*h/2,faces:h,coins:3*h};
  const cartes=[];
  let transmettre=()=>{},avant,apres;
  if(a){
    verifierAttributs(base,false,false);
    if(a.champs.some(c=>c.nom.startsWith('OBJ:')&&(!dernier||!champsPolygoneOBJ.includes(c.nom))))throw Error('Provenance OBJ incompatible avec l’épaisseur.');
    const total=Object.values(tailles).reduce((s,n)=>s+n,0);
    const octets=4*total+a.champs.reduce((s,c)=>s+tailles[c.mode]*(c.type==='selection'?1:c.type==='vecteur'?24:8),0);
    if(octets>limite)throw Error('Attributs limités à 16 Mio par base.');
    if(verifierAttributs(base,false,true)>limite)throw Error('Attributs limités à 16 Mio par base.');
    const frais=total-Object.keys(tailles).reduce((s,mode)=>s+a[mode].length,0);
    if(a.prochain+frais>1e9)throw Error('Limite d’identifiants atteinte.');
    avant=topologieElements(base);apres=topologieElements(coque);
    if(apres.aretes.length!==2*tailles.aretes)throw Error('Topologie de coque invalide.');
    const attributs={prochain:a.prochain,champs:[]},champs={sommets:[],aretes:[],faces:[],coins:[]};
    for(const [mode,n] of Object.entries(tailles))attributs[mode]=new Uint32Array(n);
    for(const c of a.champs){
      const largeur=c.type==='vecteur'?3:1;
      const valeurs=c.type==='selection'?new Uint8Array(tailles[c.mode]):new Float64Array(largeur*tailles[c.mode]);
      if(estCarteNommeeUV(c))cartes.push({source:c.valeurs,valeurs});
      else champs[c.mode].push({source:c.valeurs,valeurs,largeur});
      attributs.champs.push({...c,valeurs});
    }
    sortie.attributs=attributs;
    transmettre=(mode,i,source,conserve)=>{
      attributs[mode][i]=conserve?a[mode][source]:attributs.prochain++;
      if(source<0)return;
      for(const {valeurs,largeur,source:entree} of champs[mode])
        for(let k=0;k<largeur;k++)valeurs[i*largeur+k]=entree[source*largeur+k];
    };
    for(let i=0;i<2*v;i++)transmettre('sommets',i,i%v,i<v);
  }
  if(affectation!==undefined)sortie.affectation=new Uint8Array(h);
  const cote=(s,t)=>Math.min(s,t)*v+Math.max(s,t),coins=new Map();
  for(let i=0;i<base.faces.length;i++)coins.set(cote(base.faces[i],base.faces[suivantUV(i)]),i);
  if(cartes.length){
    const bord=new Set(),flancs=(h-2*f)/2;
    for(let i=0;i<flancs;i++){
      const c=6*(f+i);
      bord.add(cote(coque.faces[c],coque.faces[c+1]));
      const u0=Math.fround(i/flancs),u1=Math.fround((i+1)/flancs);
      for(const {valeurs} of cartes)valeurs.set([u0,0,1,u1,0,1,u1,1,0, u0,0,0,u1,1,1,u0,1,1],3*c);
    }
    for(let i=0;i<base.faces.length;i++){
      const debut=i-i%3,k=i%3,avant=(dernier?debut:2*debut)+k;
      const dos=dernier?3*f+debut:2*debut+3,coinDos=dos+(3-k)%3,areteDos=dos+2-k;
      const cle=cote(base.faces[i],base.faces[suivantUV(i)]);
      for(const {source,valeurs} of cartes){
        const u=source[3*i],v=source[3*i+1],couture=source[3*i+2];
        if(Math.abs(u)>1024||Math.abs(v)>1024)throw Error('Coordonnées de la carte UV nommée invalides.');
        if(couture!==0&&couture!==1||source[3*coins.get(cle)+2]!==couture)
          throw Error('Couture de la carte UV nommée invalide.');
        valeurs[3*avant]=valeurs[3*coinDos]=Math.fround(u);
        valeurs[3*avant+1]=valeurs[3*coinDos+1]=Math.fround(v);
        valeurs[3*avant+2]=valeurs[3*areteDos+2]=couture||Number(bord.has(cle));
      }
    }
  }
  if(a)for(let i=0;i<tailles.aretes;i++){
    const s=apres.aretes[2*i],t=apres.aretes[2*i+1],peau=(s<v)===(t<v);
    const source=peau?avant.coins[coins.get(cote(s%v,t%v))]:-1;
    transmettre('aretes',i,source,t<v);
  }
  for(let i=0;i<h;i++){
    const peau=i<2*f,conserve=dernier?i<f:peau&&i%2===0;
    let parent;
    if(peau)parent=dernier?i%f:Math.floor(i/2);
    else{
      const coin=3*(i-i%2);
      parent=Math.floor(coins.get(cote(coque.faces[coin],coque.faces[coin+1]))/3);
    }
    if(affectation!==undefined)sortie.affectation[i]=affectation[parent];
    if(!a)continue;
    transmettre('faces',i,parent,conserve);
    for(let k=0;k<3;k++){
      const c=3*i+k,s=coque.faces[c]%v;
      let j=3*parent;
      while(j<3*parent+3&&base.faces[j]!==s)j++;
      if(j===3*parent+3)throw Error('Correspondance de coque ambiguë.');
      transmettre('coins',c,j,conserve);
    }
  }
  return sortie;
}
