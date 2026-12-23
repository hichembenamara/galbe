// À décalage fixe, chaque sommet de la coque suit une droite en fonction de l’épaisseur.
function extremesEpaisseur(o){
  const indice=o.pile.findIndex(m=>m.actif&&m.type==='solidifier'&&m.cles);
  if(indice<0)throw Error('Modificateur Solidifier animé attendu.');
  const {cles,...coque}=o.pile[indice],valeurs=[coque.valeur,...cles.map(c=>c.valeur)];
  const min=Math.min(...valeurs),max=Math.max(...valeurs);
  function cuire(valeur){
    const pile=o.pile.map((m,i)=>i===indice?{...coque,valeur}:m);
    return appliquerPile(o.base,pile,false,o.squelette,o.affectation);
  }
  const {squelette,affectation,...base}=cuire(min);
  const sortie={...o,pile:[],base,...squelette?{squelette}:{},...affectation?{affectation}:{}};
  const haut=min===max?base:cuire(max);
  function egal(a,b){return a===b||a&&b&&a.length===b.length&&a.every((x,i)=>x===b[i])}
  if(base.pos.length!==haut.pos.length||!egal(base.faces,haut.faces)||!egal(base.uv,haut.uv)||!egal(base.coutures,haut.coutures))
    throw Error('Topologie ou UV de coque variables avec l’épaisseur.');
  return {sortie,base,haut,min,max,coque,cles};
}

function cuireEpaisseur(o){
  const {sortie,base,haut,min,max,coque,cles}=extremesEpaisseur(o);
  if(min===max)return sortie;
  const indices=[],delta=[];
  for(let i=0;i<base.pos.length;i+=3){
    const x=haut.pos[i]-base.pos[i],y=haut.pos[i+1]-base.pos[i+1],z=haut.pos[i+2]-base.pos[i+2];
    if(x||y||z){indices.push(i/3);delta.push(x,y,z)}
  }
  if(!indices.length)throw Error('Épaisseurs extrêmes indiscernables sur les sommets de la coque.');
  const poids=v=>(v-min)/(max-min),duree=cles.at(-1).t;
  const formes=[{nom:'Épaisseur',poids:poids(cles.at(-1).valeur),
    indices:Uint32Array.from(indices),delta:Float64Array.from(delta)}];
  const piste={canal:'forme.0',cles:[{t:0,v:poids(coque.valeur),mode:'lineaire'},
    ...cles.map(({t,valeur})=>({t,v:poids(valeur),mode:'lineaire'}))]};
  lierAnimationPile(sortie,'Épaisseur',formes,[piste],duree);
  return sortie;
}

function lierAnimationPile(sortie,titre,formes,pistes,duree){
  const mouvement=sortie.mouvement??{actions:[],bandes:[],pilotes:[]};
  const noms=new Set(mouvement.actions.map(a=>a.nom));
  let nom=titre;
  for(let i=2;noms.has(nom);i++)nom=titre+' '+i;
  sortie.formes=formes;
  sortie.mouvement={...mouvement,actions:[...mouvement.actions,{nom,duree,pistes}],
    bandes:[...mouvement.bandes,{action:nom,debut:0,duree}]};
  verifierFormes(sortie,false,true);verifierMouvement(sortie);instantsMouvement(sortie);
}

// Les clés gardent les unités de la pile (degrés, % ou mm).
function valeurPile(m,t){
  let debut=0,v=m.valeur;
  for(const c of m.cles){
    if(t===c.t)return c.valeur;
    if(t<c.t)return v+(c.valeur-v)*((t-debut)/(c.t-debut));
    debut=c.t;v=c.valeur;
  }
  return v;
}

function positionDeformee(reference,m,valeur){
  const pos=reference.slice(),k='xyz'.indexOf(m.axe);
  deformerPile(pos,m.type,k,valeur,etenduePile(reference,k),m);
  return pos;
}

function deformationInstantanee(o,m,t){
  if(pileComposee(o,m))return preparerPileComposee(o,m)(t);
  const piece=appliquerPileObjet({...o,pile:o.pile.filter(x=>x!==m)});
  return {...piece,base:{...piece.base,pos:positionDeformee(piece.base.pos,m,valeurPile(m,t))}};
}

// Coefficients des polynômes cardinaux de Lagrange dans la base de Bernstein.
// Les poids de forme restent ainsi dans [0,1], même lorsque la courbe change de sens.
function controlesPile(n){
  return Array.from({length:n+1},(_,i)=>{
    let a=[1];
    for(let j=0;j<=n;j++)if(j!==i){
      const d=a.length;
      a=Array.from({length:d+1},(_,k)=>
        (k*(n-j)*(a[k-1]??0)-(d-k)*j*(a[k]??0))/(d*(i-j)));
    }
    return a;
  });
}

// L'atelier et le rendu évaluent la déformation exacte. Seuls le GLB et la réalisation
// de la pile ont besoin de formes et de pistes linéaires.
function cuireDeformation(o,m){
  const piece=appliquerPileObjet({...o,pile:o.pile.filter(x=>x!==m)});
  const reference=piece.base.pos,k='xyz'.indexOf(m.axe);
  const {debut,fin,largeur,ok,ou,ov}=repererZonePile(m.type,k,etenduePile(reference,k),m);
  const cles=[{t:0,valeur:m.valeur},...m.cles],valeurs=cles.map(c=>c.valeur);
  const min=Math.min(...valeurs),max=Math.max(...valeurs),duree=cles.at(-1).t;
  const pos=positionDeformee(reference,m,min);
  piece.base={...piece.base,pos};
  if(min===max||!largeur)return piece;
  // Borne des dérivées d'ordre j par rayon * angle^j. Le cintrage ajoute
  // l'intégrale des directions tournées sur la longueur axiale du sommet.
  let rayon=0,angle=0;
  if(m.type!=='effiler')for(let i=0;i<reference.length;i+=3){
    const z=reference[i+k],borne=m.limites||m.origine?Math.max(debut,Math.min(fin,z)):z;
    const a=Math.abs(borne-ok),x=reference[i+(k+1)%3]-ou,y=reference[i+(k+2)%3]-ov;
    rayon=Math.max(rayon,m.type==='torsion'?Math.hypot(x,y):Math.abs(x)+a+Math.abs(z-borne));
    angle=Math.max(angle,a/largeur*(max-min)*Math.PI/180);
  }
  // 0,01 mm pour l'interpolation aux n+1 nœuds équidistants et 0,01 mm pour les cordes temporelles.
  // Sur chaque intervalle, les deux facteurs voisins du reste de Lagrange valent au plus 1/(4n²) ensemble.
  let n=1;
  while(n<=8&&rayon*(angle/n)**(n+1)/(4*(n+1))>.01)n++;
  if(n>8)throw Error('Déformation trop ample pour huit formes à 0,02 mm. Réduire la course ou rapprocher la base de l’origine.');
  const temps=[0],us=[(m.valeur-min)/(max-min)];
  for(let i=1;i<cles.length;i++){
    const a=cles[i-1],b=cles[i],du=(b.valeur-a.valeur)/(max-min);
    const pas=Math.max(1,Math.ceil(Math.abs(du)*angle*Math.sqrt(rayon/.08)));
    if(temps.length+pas>301)throw Error('Déformation trop rapide pour 301 clés de forme à 0,02 mm.');
    for(let j=1;j<=pas;j++){
      temps.push(j===pas?b.t:a.t+(b.t-a.t)*j/pas);
      us.push(Math.max(0,Math.min(1,((j===pas?b.valeur:a.valeur+(b.valeur-a.valeur)*j/pas)-min)/(max-min))));
    }
  }
  const matrice=controlesPile(n),echantillons=[];
  for(let i=1;i<=n;i++)echantillons.push(positionDeformee(reference,m,i===n?max:min+(max-min)*i/n));
  const titre={torsion:'Torsion',courber:'Cintrage',effiler:'Effilage'}[m.type];
  const formes=[],pistes=[];
  let binomial=1,total=0;
  for(let j=1;j<=n;j++){
    binomial=binomial*(n+1-j)/j;
    const indices=[],delta=[];
    for(let i=0;i<pos.length;i+=3){
      const d=[0,0,0];
      for(let l=0;l<n;l++)for(let a=0;a<3;a++)d[a]+=(echantillons[l][i+a]-pos[i+a])*matrice[l+1][j];
      if(d[0]||d[1]||d[2]){
        if(++total>600000)throw Error('Déformation limitée à 600 000 décalages de forme.');
        indices.push(i/3);delta.push(...d);
      }
    }
    if(!indices.length)continue;
    const courbe=temps.map((t,i)=>({t,v:binomial*us[i]**j*(1-us[i])**(n-j),mode:'lineaire'}));
    pistes.push({canal:'forme.'+formes.length,cles:courbe});
    formes.push({nom:titre+' '+j,poids:courbe.at(-1).v,indices:Uint32Array.from(indices),delta:Float64Array.from(delta)});
  }
  if(formes.length)lierAnimationPile(piece,titre,formes,pistes,duree);
  return piece;
}

// Réutiliser la cage et les deux extrêmes tant que l’entrée de la coque est fixe.
function preparerPileComposee(o,anime){
  const i=o.pile.indexOf(anime),prefixe=o.pile.slice(0,i);
  const coque=anime.type==='solidifier'?extremesEpaisseur({...o,pile:[...prefixe,anime]}):null;
  const piece=coque?coque.sortie:realiserPileFixe({...o,pile:prefixe});
  const suite=o.pile.slice(i+(coque?1:0));
  return (t,phases)=>{
    let entree=piece.base;
    if(coque&&coque.min!==coque.max){
      const u=(valeurPile(anime,t)-coque.min)/(coque.max-coque.min);
      const pos=entree.pos.slice();
      for(let j=0;j<pos.length;j++)pos[j]+=u*(coque.haut.pos[j]-pos[j]);
      entree={...entree,pos};
    }
    const pile=suite.map(m=>m.actif&&m.cles?{...m,valeur:valeurPile(m,t)}:m);
    const {squelette,affectation,...base}=appliquerPile(entree,pile,false,piece.squelette,piece.affectation,phases);
    return {...piece,base:{...entree,...base},...squelette?{squelette}:{},...affectation?{affectation}:{}};
  };
}

// Les déplacements successifs ne s’additionnent pas. Échantillonner la pile complète
// aux clés de toutes les pistes, puis raffiner les intervalles trop courbes.
function cuirePileComposee(o,anime){
  const lire=preparerPileComposee(o,anime),instants=new Set([0]);
  for(const m of o.pile)if(m.actif&&m.cles)for(const c of m.cles)instants.add(c.t);
  const cles=Array.from(instants).sort((a,b)=>a-b);
  let phases=[];
  const sortie=lire(0,phases),base=sortie.base;
  const temps=[0],poses=[base.pos];
  const trop=()=>Error('Pile animée trop rapide ou clés trop proches pour 301 instants distincts.');
  if(cles.length>301)throw trop();
  let travail=0;
  function egal(a,b){return a===b||a&&b&&a.length===b.length&&a.every((v,j)=>v===b[j])}
  function calculer(t){
    travail+=base.pos.length/3+base.faces.length/3;
    if(travail>16000000)throw Error('Cuisson de pile trop lourde. Réduire la géométrie ou le mouvement.');
    const angles=[],piece=lire(t,angles),b=piece.base;
    if(base.pos.length!==b.pos.length||!egal(base.faces,b.faces)||!egal(base.uv,b.uv)||
       !egal(base.coutures,b.coutures)||!egal(sortie.affectation,piece.affectation))
      throw Error('Topologie, carte UV ou matières variables pendant la cuisson.');
    if(!b.pos.every(v=>Number.isFinite(v)&&Math.abs(v)<=1e6))throw Error('Position animée hors limites.');
    return {pos:b.pos,angles};
  }
  function ecart(a,b,p,u){
    for(let k=0;k<a.length;k+=3){
      let d=0;
      for(let j=k;j<k+3;j++)d+=(a[j]+(b[j]-a[j])*u-p[j])**2;
      if(d>.009**2)return true;
    }
    return false;
  }
  function intervalle(t,b,profondeur){
    const debut=temps.at(-1),a=poses.at(-1),dt=t-debut;
    if(temps.length>=301||profondeur>18||Math.fround(t)<=Math.fround(debut))throw trop();
    const milieu=debut+dt/2,p=calculer(milieu);
    // Deux positions identiques peuvent cacher des tours entiers autour d’une origine éloignée.
    const rotation=b.angles.some((v,j)=>Math.max(Math.abs(v-phases[j]),Math.abs(p.angles[j]-phases[j]))>90);
    const u=(3-Math.sqrt(3))/6;
    if(rotation||ecart(a,b.pos,p.pos,.5)||ecart(a,b.pos,calculer(debut+dt*u).pos,u)||ecart(a,b.pos,calculer(t-dt*u).pos,1-u)){
      intervalle(milieu,p,profondeur+1);
      intervalle(t,b,profondeur+1);
    }else{
      if((poses.length+1)*b.pos.length>6000000)throw Error('Plus de 6 millions de coordonnées pour la cuisson de pile.');
      temps.push(t);poses.push(b.pos);phases=b.angles;
    }
  }
  for(const t of cles.slice(1))intervalle(t,calculer(t),0);

  // Gram-Schmidt avec pivot sur la pose la moins bien reproduite.
  const directions=[],poids=[];
  // Écarter le bruit des sinus et cosinus entre moteurs avant de choisir les pivots.
  for(const p of poses)for(let j=0;j<p.length;j++)p[j]=Math.round(p[j]*1e9)/1e9+0;
  for(const p of poses.slice(1))for(let j=0;j<p.length;j++)p[j]-=base.pos[j];
  for(;;){
    let pire=0,pivot;
    for(const p of poses.slice(1))for(let j=0;j<p.length;j+=3){
      const d=p[j]**2+p[j+1]**2+p[j+2]**2;
      if(d>pire){pire=d;pivot=p}
    }
    if(pire<=(directions.length ? .006**2 : 1e-24))break;
    if(directions.length===8)throw Error('Huit formes insuffisantes pour cette pile à 0,02 mm.');
    const axe=pivot.slice(),norme=Math.sqrt(axe.reduce((s,v)=>s+v*v,0));
    for(let j=0;j<axe.length;j++)axe[j]/=norme;
    const valeurs=[0];
    for(const p of poses.slice(1)){
      let v=0;
      for(let j=0;j<p.length;j++)v+=p[j]*axe[j];
      for(let j=0;j<p.length;j++)p[j]-=v*axe[j];
      valeurs.push(v);
    }
    directions.push(axe);poids.push(valeurs);
  }
  const formes=[],pistes=[];
  let total=0;
  for(const [k,axe] of directions.entries()){
    const valeurs=poids[k],min=Math.min(...valeurs),amplitude=Math.max(...valeurs)-min;
    const indices=[],delta=[];
    for(let j=0;j<axe.length;j+=3)if(axe[j]||axe[j+1]||axe[j+2]){
      if(++total>600000)throw Error('Pile limitée à 600 000 décalages de forme.');
      indices.push(j/3);
      for(let a=j;a<j+3;a++){
        base.pos[a]+=min*axe[a];
        delta.push(amplitude*axe[a]+0);
      }
    }
    const courbe=temps.map((t,j)=>({t,v:(valeurs[j]-min)/amplitude,mode:'lineaire'}));
    formes.push({nom:'Pile '+(k+1),poids:courbe.at(-1).v,indices:Uint32Array.from(indices),delta:Float64Array.from(delta)});
    pistes.push({canal:'forme.'+k,cles:courbe});
  }
  if(formes.length)lierAnimationPile(sortie,'Pile',formes,pistes,temps.at(-1));
  return sortie;
}
