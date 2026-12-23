// Pile de modificateurs sur le maillage partagé {pos,faces}, en mm XYZ, dans son repère local.
const etenduePile=(pos,k)=>{
  let min=Infinity, max=-Infinity;
  for(let i=k;i<pos.length;i+=3){ if(pos[i]<min) min=pos[i]; if(pos[i]>max) max=pos[i]; }
  return {min,L:max-min};
};

const verifierZonePile=({type,limites,origine})=>{
  if(limites===undefined&&origine===undefined)return;
  if(!['torsion','courber','effiler'].includes(type))throw Error('limites et origine réservées aux déformations.');
  const zone={};
  if(limites!==undefined){
    if(!Array.isArray(limites)||limites.length!==2)throw Error('deux limites attendues.');
    const [bas,haut]=limites;
    if(!Number.isFinite(bas)||!Number.isFinite(haut)||!(0<=bas&&bas<haut&&haut<=1))
      throw Error('limites attendues : 0 ≤ min < max ≤ 1.');
    zone.limites=[bas,haut];
  }
  if(origine!==undefined){
    if(!Array.isArray(origine)||origine.length!==3)throw Error('origine attendue en trois coordonnées locales.');
    zone.origine=Array.from(origine);
    if(zone.origine.some(x=>!Number.isFinite(x)||Math.abs(x)>1e6))throw Error('origine hors des bornes de ±1 000 000 mm.');
  }
  return zone;
};

const repererZonePile=(type,k,{min,L},m)=>{
  const [bas,haut]=m?.limites??[0,1], origine=m?.origine;
  // SimpleDeform borne le diviseur par FLT_EPSILON, même sur une zone plus courte.
  const largeur=m?.limites!==undefined||origine!==undefined?Math.max(2**-23,L*(haut-bas)):L;
  return {debut:min+L*bas,fin:min+L*haut,largeur,ok:origine?.[k]??(type==='effiler'?min:0),
    ou:origine?.[(k+1)%3]??0,ov:origine?.[(k+2)%3]??0};
};

// La déformation totale sur la longueur active vaut `valeur`.
// torsion, courber : la section qui passe par l'origine ne bouge pas. effiler : c'est la base.
// shortcut: courber retourne la matière située au-delà du centre de courbure (pièce épaisse,
// angle fort), borner l'angle par l'épaisseur si des pièces massives sont courbées.
const deformerPile=(pos,type,k,valeur,{min,L},m)=>{
  const u=(k+1)%3, v=(k+2)%3;
  if(!valeur) return;
  const rad=valeur*Math.PI/180;
  if(m?.limites!==undefined||m?.origine!==undefined){
    const {debut,fin,largeur,ok,ou,ov}=repererZonePile(type,k,{min,L},m);
    for(let i=0;i<pos.length;i+=3){
      const a=pos[i+k], borne=Math.min(fin,Math.max(debut,a)), q=borne-ok;
      const x=pos[i+u]-ou, y=pos[i+v]-ov;
      if(type==='effiler'){
        const e=1+valeur/100*q/largeur;
        pos[i+u]=ou+e*x; pos[i+v]=ov+e*y;
      }else{
        const theta=rad*q/largeur, c=Math.cos(theta), s=Math.sin(theta);
        if(type==='torsion'){pos[i+u]=ou+c*x-s*y; pos[i+v]=ov+s*x+c*y;}
        else{
          // La partie extérieure continue suivant la tangente de la dernière section déformée.
          const delta=a-borne;
          pos[i+k]=ok+q*(theta?s/theta:1)-s*x+delta*c;
          pos[i+u]=ou+x*c+(theta?q*(2*Math.sin(theta/2)**2/theta):0)+delta*s;
        }
      }
    }
    return;
  }
  if(!(L>0))return;
  const R=L/rad;
  for(let i=0;i<pos.length;i+=3){
    const a=pos[i+k], x=pos[i+u], y=pos[i+v], c=Math.cos(rad*a/L), s=Math.sin(rad*a/L);
    if(type==='effiler'){ const e=1+valeur/100*(a-min)/L; pos[i+u]=e*x; pos[i+v]=e*y; }
    else if(type==='torsion'){ pos[i+u]=c*x-s*y; pos[i+v]=s*x+c*y; }
    else if(Math.abs(rad)<1e-6){
      const theta=rad*a/L;
      pos[i+k]=a*(theta?s/theta:1)-s*x;
      pos[i+u]=x*c+(theta?a*2*Math.sin(theta/2)**2/theta:0);
    }else { pos[i+k]=s*(R-x); pos[i+u]=R-c*(R-x); }
  }
};

function appliquerPile(mesh, pile, lineaire=false, squelette, affectation, phases) {
  const MAX_T=200000, MAX_V=300000;
  // [min, max, entier]
  const REGLES={miroir:[0,0,true], reseau:[2,12,true], lisser:[1,8,true], subdiviser:[1,2,true],
    torsion:[-360,360], courber:[-360,360], effiler:[-90,200],
    catmullClark:[1,3,true], solidifier:[Number.MIN_VALUE,Number.MAX_VALUE]};

  if(!mesh || !mesh.pos || !mesh.faces || !(mesh.faces.length>0) || mesh.pos.length%3 || mesh.faces.length%3)
    throw Error('Maillage invalide.');
  let T=mesh.faces.length/3, V=mesh.pos.length/3;
  const borner=quoi=>{
    if(T>MAX_T) throw Error(quoi+' : limite de 200 000 triangles dépassée.');
    if(V>MAX_V) throw Error(quoi+' : limite de 300 000 sommets dépassée.');
  };
  borner('Maillage');
  for(let i=0;i<mesh.pos.length;i++)
    if(!Number.isFinite(mesh.pos[i])) throw Error('Maillage invalide : coordonnée non finie.');
  for(let i=0;i<mesh.faces.length;i++){
    const f=mesh.faces[i];
    if(!(Number.isInteger(f) && f>=0 && f<V)) throw Error('Maillage invalide : indice de sommet hors bornes.');
  }

  if(!Array.isArray(pile)) throw Error('La pile de modificateurs doit être une liste.');
  if(pile.length>16) throw Error('La pile est limitée à 16 modificateurs.');
  // Chaque élément est lu une seule fois, inactifs compris : ce qui est validé est ce qui est appliqué.
  const etapes=Array.from(pile,(m,i)=>{
    const refus=texte=>{ throw Error('Modificateur '+(i+1)+' : '+texte); };
    if(!m || typeof m!=='object') refus('élément invalide.');
    const {type,actif,axe,valeur}=m, k=['x','y','z'].indexOf(axe);
    if(typeof type!=='string' || !Object.hasOwn(REGLES,type)) refus('type inconnu.');
    const [min,max,entier]=REGLES[type];
    if(typeof actif!=='boolean') refus('« actif » doit être vrai ou faux.');
    if(k<0) refus('axe attendu : x, y ou z.');
    if(typeof valeur!=='number' || !(valeur>=min && valeur<=max) || (entier && !Number.isInteger(valeur))){
      if(type==='solidifier') refus('épaisseur finie strictement positive attendue.');
      refus('la valeur de « '+type+' » doit être '+(min===max ? min : (entier ? 'un entier' : 'un nombre')+' de '+min+' à '+max)+'.');
    }
    let zone;
    try{zone=verifierZonePile({type,limites:m.limites,origine:m.origine});}catch(e){refus(e.message);}
    if(type==='catmullClark'||type==='solidifier'){
      if(axe!=='z') refus('axe z attendu pour « '+type+' ».');
      if(type==='solidifier'){
        const {decalage=0,constant=false}=m;
        if(typeof constant!=='boolean')refus('épaisseur constante à préciser par un booléen.');
        if(!Number.isFinite(decalage)||Math.abs(decalage)>1) refus('décalage hors de [-1, 1].');
        return {type,actif,k,valeur,decalage,constant};
      }
      const {plis=[],attendu,poidsPlis,plisSommets}=m;
      if(!Array.isArray(plis)||plis.length>3*MAX_T) refus('liste de plis invalide.');
      const indices=Array.from(plis);
      if(indices.some(v=>!Number.isInteger(v)||v<0||v>=3*MAX_T)||new Set(indices).size!==indices.length)
        refus('indice de pli invalide ou répété.');
      if(attendu!==undefined&&(!Number.isInteger(attendu)||attendu<0||attendu>MAX_T/2)) refus('nombre de quads attendu invalide.');
      if(poidsPlis!==undefined&&(!Array.isArray(poidsPlis)||poidsPlis.length!==indices.length||
         Array.from(poidsPlis).some(w=>!Number.isFinite(w)||w<0||w>1)))refus('un poids de 0 à 1 par arête de pli attendu.');
      if(plisSommets!==undefined){
        try{verifierPlisSommets(plisSommets);}catch(e){refus(e.message);}
      }
      return {type,actif,k,valeur,plis:indices,attendu,poidsPlis,plisSommets};
    }
    if(squelette&&!['torsion','courber','effiler'].includes(type))refus('ce modificateur ne transfère pas les poids du squelette.');
    return {type,actif,k,valeur,...zone};
  });

  const aretes=(faces,V)=>{
    const carte=new Map();
    for(let i=0;i<faces.length;i+=3) for(let k=0;k<3;k++){
      const a=faces[i+k], b=faces[i+(k+1)%3], cle=a<b ? a*V+b : b*V+a;
      if(!carte.has(cle)) carte.set(cle,carte.size);
    }
    return carte;
  };

  // Entre deux opérations Rattle, les tailles sont prévisibles avant la première allocation.
  const verifierLot=(base,debut)=>{
    T=base.faces.length/3; V=base.pos.length/3;
    let fin=debut;
    while(fin<etapes.length && !(etapes[fin].actif && ['catmullClark','solidifier'].includes(etapes[fin].type))) fin++;
    const lot=etapes.slice(debut,fin);
    let E=lot.some(e=>e.actif && e.type==='subdiviser') ? aretes(base.faces,V).size : 0;
    lot.forEach((e,i)=>{
      if(!e.actif) return;
      const n=e.type==='miroir' ? 2 : e.type==='reseau' ? e.valeur : 1;
      T*=n; V*=n; E*=n;
      if(e.type==='subdiviser') for(let p=0;p<e.valeur;p++){ V+=E; E=2*E+3*T; T*=4; }
      borner('Modificateur '+(debut+i+1)+' (« '+e.type+' »)');
    });
  };
  verifierLot(mesh,0);

  let pos=new Float64Array(mesh.pos), faces=new Uint32Array(mesh.faces);
  let uv=mesh.uv?.slice(), coutures=mesh.coutures?.slice();
  let attributs=etapes.some(m=>m.actif&&['catmullClark','solidifier'].includes(m.type))?mesh.attributs:undefined;
  if((attributs||affectation)&&etapes.some(m=>m.actif&&['miroir','reseau','subdiviser'].includes(m.type)))
    throw Error('Réaliser séparément les copies ou la subdivision triangulaire avant le transfert de la cage.');

  const etendue=k=>etenduePile(pos,k);

  // n exemplaires décalés de pas sur l'axe k ; en miroir, le second est réfléchi par le plan
  // de l'origine et ses faces changent de sens pour que les normales restent sortantes.
  const copies=(n,k,pas,miroir)=>{
    const V=pos.length/3, p=new Float64Array(n*pos.length), f=new Uint32Array(n*faces.length);
    const u=uv && new Float32Array(2*f.length), s=uv && new Uint8Array(f.length);
    for(let c=0;c<n;c++){
      const inverse=miroir && c>0;
      p.set(pos,c*pos.length);
      for(let i=c*pos.length+k;i<(c+1)*pos.length;i+=3) p[i]=inverse ? -p[i] : p[i]+c*pas;
      if(u && !inverse){ u.set(uv,2*c*faces.length); s.set(coutures,c*faces.length); }
      for(let i=0;i<faces.length;i+=3){
        const o=c*faces.length+i;
        f[o]=faces[i]+c*V; f[o+1]=faces[i+(inverse ? 2 : 1)]+c*V; f[o+2]=faces[i+(inverse ? 1 : 2)]+c*V;
        if(u && inverse){
          const j=2*i;
          u.set([uv[j],uv[j+1],uv[j+4],uv[j+5],uv[j+2],uv[j+3]],2*o);
          s.set([coutures[i+2],coutures[i+1],coutures[i]],o);
        }
      }
    }
    pos=p; faces=f; uv=u; coutures=s;
  };

  // Laplacien uniforme, demi-pas vers la moyenne des voisins.
  // shortcut: la forme rétrécit un peu à chaque itération, passer à Taubin si le volume doit tenir.
  const lisser=()=>{
    const somme=new Float64Array(pos.length), n=new Uint32Array(pos.length/3);
    for(let i=0;i<faces.length;i+=3) for(let k=0;k<3;k++){
      const a=faces[i+k], b=faces[i+(k+1)%3];
      n[a]++; n[b]++;
      for(let j=0;j<3;j++){ somme[3*a+j]+=pos[3*b+j]; somme[3*b+j]+=pos[3*a+j]; }
    }
    const p=new Float64Array(pos.length);
    for(let i=0;i<pos.length;i++){ const c=n[i/3|0]; p[i]=c ? (pos[i]+somme[i]/c)/2 : pos[i]; }
    pos=p;
  };

  // Subdivision de Loop. Une arête qui n'a pas exactement deux faces (bord, jonction multiple)
  // est vive : coupée en son milieu, ses sommets suivent la règle de bord ou ne bougent pas.
  const boucle=()=>{
    const V=pos.length/3, carte=aretes(faces,V), E=carte.size;
    const p=new Float64Array(3*(V+E)), f=new Uint32Array(4*faces.length);
    const u=uv && new Float32Array(2*f.length), s=uv && new Uint8Array(f.length);
    const coins=[0,3,5, 3,1,4, 5,4,2, 3,4,5];
    const pointsUV=u && new Float32Array(12);
    const nb=new Uint32Array(E), bouts=new Uint32Array(2*E);
    for(let i=0;i<faces.length;i+=3){
      const m=[0,0,0];
      for(let k=0;k<3;k++){
        const a=faces[i+k], b=faces[i+(k+1)%3], c=faces[i+(k+2)%3], e=carte.get(a<b ? a*V+b : b*V+a);
        m[k]=V+e; nb[e]++; bouts[2*e]=a; bouts[2*e+1]=b;
        for(let j=0;j<3;j++) p[3*(V+e)+j]+=pos[3*c+j]; // sommets opposés, pondérés plus bas
      }
      const a=faces[i], b=faces[i+1], c=faces[i+2], [ab,bc,ca]=m;
      f.set([a,ab,ca, ab,b,bc, ca,bc,c, ab,bc,ca],4*i);
      if(u){
        // Chaque face interpole dans son île UV, y compris au milieu d'une couture.
        for(let j=0;j<6;j++){
          pointsUV[j]=uv[2*i+j];
          pointsUV[6+j]=(uv[2*i+j]+uv[2*i+(j+2)%6])/2;
        }
        for(let j=0;j<coins.length;j++){
          const k=2*coins[j], o=8*i+2*j;
          u[o]=pointsUV[k]; u[o+1]=pointsUV[k+1];
        }
        const o=4*i;
        s[o]=s[o+3]=coutures[i];
        s[o+4]=s[o+7]=coutures[i+1];
        s[o+2]=s[o+8]=coutures[i+2];
      }
    }
    const val=new Uint32Array(V), vif=new Uint32Array(V), autour=new Float64Array(3*V), bord=new Float64Array(3*V);
    for(let e=0;e<E;e++){
      const a=bouts[2*e], b=bouts[2*e+1], lisse=!lineaire&&nb[e]===2;
      val[a]++; val[b]++;
      if(!lisse){ vif[a]++; vif[b]++; }
      for(let j=0;j<3;j++){
        const x=pos[3*a+j], y=pos[3*b+j], o=3*(V+e)+j;
        autour[3*a+j]+=y; autour[3*b+j]+=x;
        if(!lisse){ bord[3*a+j]+=y; bord[3*b+j]+=x; }
        p[o]=lisse ? .375*(x+y)+.125*p[o] : (x+y)/2;
      }
    }
    for(let v=0;v<V;v++){
      const n=val[v], beta=n===3 ? 3/16 : 3/(8*n);
      for(let j=3*v;j<3*v+3;j++)
        p[j]=lineaire ? pos[j] : vif[v]===2 ? .75*pos[j]+.125*bord[j] : vif[v] || !n ? pos[j] : (1-n*beta)*pos[j]+beta*autour[j];
    }
    pos=p; faces=f; uv=u; coutures=s;
  };

  const solidifier=(base,epaisseur,decalage,constant)=>{
    if(uv===undefined ? coutures!==undefined : uv.length!==2*faces.length||coutures?.length!==faces.length)
      throw Error('Longueur de carte UV ou de coutures invalide.');
    verifierBaseScene(base);
    const coque=calculerSurface(base,null,'solidifier',epaisseur,decalage,+constant);
    const dernier=attributs?.champs.some(c=>c.nom==='OBJ:face')?regrouperPeauxOBJ(base,coque):0;
    if(attributs||affectation)Object.assign(coque,transfererCoque(base,coque,affectation,dernier));
    if(dernier)contoursCoqueOBJ(coque.attributs,faces.length/3,dernier);
    if(squelette){
      const indices=new Uint8Array(2*squelette.indices.length),poids=new Float32Array(2*squelette.poids.length);
      for(const debut of [0,squelette.indices.length]){
        indices.set(squelette.indices,debut);
        poids.set(squelette.poids,debut);
      }
      coque.squelette={...squelette,indices,poids};
    }
    if(!uv) return coque;
    const u=new Float32Array(2*coque.faces.length), s=new Uint8Array(coque.faces.length);
    const debutFlancs=2*faces.length, flancs=(coque.faces.length-debutFlancs)/6, bord=new Set();
    for(let i=0;i<flancs;i++){
      const c=debutFlancs+6*i;
      // Rattle émet [b,a,a+n] puis [b,a+n,b+n] pour chaque arête de bord.
      bord.add(areteUV(coque.faces,c));
      const u0=i/flancs, u1=(i+1)/flancs;
      u.set([u0,0,u1,0,u1,1, u0,0,u1,1,u0,1],2*c);
      s.set([1,1,0,0,1,1],c);
    }
    // Au dos, les coins et les arêtes changent de sens.
    const coinDos=[0,2,1],areteDos=[2,1,0];
    for(let i=0;i<faces.length;i+=3) for(let k=0;k<3;k++){
      const c=i+k,avant=(dernier?i:2*i)+k,dos=dernier?faces.length+i:2*i+3,arriere=dos+coinDos[k];
      const marque=coutures[c]||bord.has(areteUV(faces,c));
      u[2*avant]=u[2*arriere]=uv[2*c];
      u[2*avant+1]=u[2*arriere+1]=uv[2*c+1];
      s[avant]=s[dos+areteDos[k]]=marque;
    }
    return {...coque,uv:u,coutures:s};
  };

  for(const [i,m] of etapes.entries()){
    const {type,actif,k,valeur,plis,attendu,poidsPlis,plisSommets,decalage,constant}=m;
    if(!actif) continue;
    if(type==='miroir') copies(2,k,0,true);
    else if(type==='reseau'){
      const {L}=etendue(k);
      if(!(L>0)) throw Error('Réseau impossible : dimension nulle sur cet axe.');
      copies(valeur,k,1.15*L,false);
    }
    else if(type==='lisser') for(let n=0;n<valeur;n++) lisser();
    else if(type==='subdiviser') for(let n=0;n<valeur;n++) boucle();
    else if(type==='catmullClark'||type==='solidifier'){
      const base={pos,faces,uv,coutures};
      if(attributs)base.attributs=attributs;
      const suite=type==='catmullClark' ? subdiviserCatmull(base,valeur,plis,attendu,undefined,squelette,affectation,poidsPlis,plisSommets).base : solidifier(base,valeur,decalage,constant);
      ({pos,faces,uv,coutures,squelette,attributs,affectation}=suite);
      verifierLot(suite,i+1);
    }
    else{
      const zone=etendue(k);
      if(phases&&type!=='effiler'){
        const {debut,fin,largeur,ok}=repererZonePile(type,k,zone,m);
        const degres=largeur?valeur/largeur:0;
        phases.push((debut-ok)*degres,(fin-ok)*degres);
      }
      deformerPile(pos,type,k,valeur,zone,m);
    }
  }
  const resultat=uv ? {pos,faces,uv,coutures} : {pos,faces};
  if(squelette) resultat.squelette=squelette;
  if(attributs) resultat.attributs=attributs;
  if(affectation) resultat.affectation=affectation;
  return resultat;
}
