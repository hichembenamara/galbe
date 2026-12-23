// Le gabarit reste celui du premier PNG. Une occultation ne peut donc pas le contaminer.
function motifSuivi(gris,largeur,x,y,rayon){
  const cote=2*rayon+1,modele=new Float64Array(cote*cote);
  let somme=0,energie=0;
  for(let dy=-rayon,k=0;dy<=rayon;dy++)for(let dx=-rayon;dx<=rayon;dx++){
    modele[k++]=gris[(y+dy)*largeur+x+dx];
    somme+=modele[k-1];
  }
  const moyenne=somme/modele.length;
  for(let k=0;k<modele.length;k++){
    modele[k]-=moyenne;
    energie+=modele[k]*modele[k];
  }
  if(energie<16*modele.length)throw Error('Motif de référence trop plat.');
  return {modele,energie};
}

function chercherSuivi(gris,w,h,centre,rayon,recherche,{modele,energie}){
  const x0=Math.max(rayon,centre[0]-recherche),x1=Math.min(w-rayon-1,centre[0]+recherche);
  const y0=Math.max(rayon,centre[1]-recherche),y1=Math.min(h-rayon-1,centre[1]+recherche);
  if(x1<x0||y1<y0)return {confiance:0,marge:0,x:centre[0],y:centre[1]};
  const pas=x1-x0+1,scores=new Float64Array(pas*(y1-y0+1)),n=modele.length;
  let meilleur=-2,bx=x0,by=y0;
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
    let somme=0,carres=0,produit=0;
    for(let dy=-rayon,k=0;dy<=rayon;dy++){
      const debut=(y+dy)*w+x-rayon;
      for(let i=debut;i<=debut+2*rayon;i++){
        const v=gris[i];
        somme+=v;carres+=v*v;produit+=modele[k++]*v;
      }
    }
    const variance=carres-somme*somme/n;
    const score=variance<16*n?-1:Math.min(1,produit/Math.sqrt(energie*variance));
    scores[(y-y0)*pas+x-x0]=score;
    if(score>meilleur){meilleur=score;bx=x;by=y}
  }
  let rival=-1,sommetsExacts=0;
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
    const score=scores[(y-y0)*pas+x-x0];
    if(score>=1-1e-10)sommetsExacts++;
    if(Math.max(Math.abs(x-bx),Math.abs(y-by))>2)rival=Math.max(rival,score);
  }
  const pic=(by-y0)*pas+bx-x0;
  function affiner(s){
    const a=scores[pic-s],b=scores[pic+s],courbure=a-2*meilleur+b;
    if(meilleur>=1-1e-10||a<=-1||b<=-1||courbure>=-1e-10)return 0;
    return Math.max(-.5,Math.min(.5,(a-b)/(2*courbure)));
  }
  return {confiance:Math.max(0,meilleur),marge:sommetsExacts>1?0:meilleur-rival,
    x:bx+(bx>x0&&bx<x1?affiner(1):0),y:by+(by>y0&&by<y1?affiner(pas):0)};
}

// x' = a*x - b*y + tx, y' = b*x + a*y + ty, dans le repère pixel (Y vers le bas).
function projeterSuivi({a,b,tx,ty},[x,y]){
  return [a*x-b*y+tx,b*x+a*y+ty];
}

function ajusterSuivi(paires){
  let x=0,y=0,u=0,v=0;
  for(const p of paires){x+=p.x;y+=p.y;u+=p.u;v+=p.v}
  const n=paires.length;
  x/=n;y/=n;u/=n;v/=n;
  let a=0,b=0,energie=0;
  for(const p of paires){
    const dx=p.x-x,dy=p.y-y,du=p.u-u,dv=p.v-v;
    a+=dx*du+dy*dv;b+=dx*dv-dy*du;energie+=dx*dx+dy*dy;
  }
  if(!energie)return null;
  a/=energie;b/=energie;
  if(a*a+b*b<1e-8)return null;
  return {a,b,tx:u-a*x+b*y,ty:v-b*x-a*y};
}

function consensusSuivi(paires,minimum,tolerance){
  const ecart=(m,p)=>Math.hypot(m.a*p.x-m.b*p.y+m.tx-p.u,m.b*p.x+m.a*p.y+m.ty-p.v);
  let groupe=[],erreur=Infinity;
  for(let i=0;i<paires.length;i++)for(let j=i+1;j<paires.length;j++){
    const essai=ajusterSuivi([paires[i],paires[j]]);
    if(!essai)continue;
    const accord=paires.filter(p=>ecart(essai,p)<=tolerance);
    const somme=accord.reduce((s,p)=>s+ecart(essai,p)**2,0);
    if(accord.length>groupe.length||accord.length===groupe.length&&somme<erreur){
      groupe=accord;erreur=somme;
    }
  }
  // Deux correspondances définissent toujours un modèle, sans départager une troisième discordante.
  if(groupe.length===2&&paires.length>2)return null;
  while(groupe.length>=minimum){
    const mesure=ajusterSuivi(groupe);
    if(!mesure)return null;
    const retenus=groupe.filter(p=>ecart(mesure,p)<=tolerance);
    if(retenus.length===groupe.length)return {mesure,inliers:groupe.map(p=>p.index)};
    groupe=retenus;
  }
  return null;
}

function appliquerHomographie(m,x,y){
  const z=m[6]*x+m[7]*y+m[8];
  return [(m[0]*x+m[1]*y+m[2])/z,(m[3]*x+m[4]*y+m[5])/z];
}

function produitHomographies(a,b){
  return a.map((_,k)=>{
    const i=k-k%3,j=k%3;
    return a[i]*b[j]+a[i+1]*b[j+3]+a[i+2]*b[j+6];
  });
}

function normaliserHomographie(m,w,h){
  // Le dénominateur est affine : son minimum sur le cadre est à un sommet.
  const n=m.map(v=>v/m[8]);
  if(!n.every(Number.isFinite))return null;
  const min=1+Math.min(0,n[6]*(w-1))+Math.min(0,n[7]*(h-1));
  return min>1e-8?n:null;
}

function ajusterHomographie(paires,w,h){
  const n=paires.length;
  function repere(i,j){
    const x=paires.reduce((s,p)=>s+p[i],0)/n,y=paires.reduce((s,p)=>s+p[j],0)/n;
    const distance=paires.reduce((s,p)=>s+Math.hypot(p[i]-x,p[j]-y),0)/n;
    return {x,y,k:Math.SQRT2/distance};
  }
  const src=repere('x','y'),dst=repere('u','v');
  if(!Number.isFinite(src.k)||!Number.isFinite(dst.k))return null;
  // Ajustement normalisé à huit inconnues, avec h33 = 1 au centre des repères.
  const systeme=Array.from({length:8},()=>new Float64Array(9));
  for(const p of paires){
    const x=(p.x-src.x)*src.k,y=(p.y-src.y)*src.k,u=(p.u-dst.x)*dst.k,v=(p.v-dst.y)*dst.k;
    const horizontal=[x,y,1,0,0,0,-u*x,-u*y,u],vertical=[0,0,0,x,y,1,-v*x,-v*y,v];
    for(let i=0;i<8;i++)for(let j=0;j<9;j++)
      systeme[i][j]+=horizontal[i]*horizontal[j]+vertical[i]*vertical[j];
  }
  for(let i=0;i<8;i++){
    let pivot=i;
    for(let j=i+1;j<8;j++)if(Math.abs(systeme[j][i])>Math.abs(systeme[pivot][i]))pivot=j;
    if(Math.abs(systeme[pivot][i])<1e-9*n)return null;
    [systeme[i],systeme[pivot]]=[systeme[pivot],systeme[i]];
    const ligne=systeme[i],diviseur=ligne[i];
    for(let j=i;j<9;j++)ligne[j]/=diviseur;
    for(let k=0;k<8;k++)if(k!==i){
      const facteur=systeme[k][i];
      for(let j=i;j<9;j++)systeme[k][j]-=facteur*ligne[j];
    }
  }
  const m=systeme.map(l=>l[8]).concat(1);
  const [a,b,c,d,e,f,g,j]=m;
  const adj=[e-f*j,c*j-b,b*f-c*e,f*g-d,a-c*g,c*d-a*f,d*j-e*g,b*g-a*j,a*e-b*d];
  if(Math.abs(a*adj[0]+b*adj[3]+c*adj[6])<1e-8)return null;
  function denormaliser(m,s,t){
    const entree=[s.k,0,-s.k*s.x,0,s.k,-s.k*s.y,0,0,1];
    const sortie=[1/t.k,0,t.x,0,1/t.k,t.y,0,0,1];
    return normaliserHomographie(produitHomographies(sortie,produitHomographies(m,entree)),w,h);
  }
  const mesure=denormaliser(m,src,dst),inverse=denormaliser(adj,dst,src);
  return mesure&&inverse?{mesure,inverse}:null;
}

function consensusHomographie(paires,minimum,tolerance,w,h){
  if(paires.length<minimum)return null;
  const erreur2=(m,p)=>{
    const [u,v]=appliquerHomographie(m,p.x,p.y);
    return (u-p.u)**2+(v-p.v)**2;
  };
  let groupe=[],erreur=Infinity;
  // Quatre correspondances définissent l'essai, une cinquième doit le confirmer.
  essais:for(let i=0;i<paires.length;i++)for(let j=i+1;j<paires.length;j++)
    for(let k=j+1;k<paires.length;k++)for(let l=k+1;l<paires.length;l++){
      const essai=ajusterHomographie([paires[i],paires[j],paires[k],paires[l]],w,h);
      if(!essai)continue;
      const accord=paires.filter(p=>erreur2(essai.mesure,p)<=tolerance**2);
      if(accord.length<minimum||accord.length<groupe.length)continue;
      const somme=accord.reduce((s,p)=>s+erreur2(essai.mesure,p),0);
      if(accord.length>groupe.length||somme<erreur){groupe=accord;erreur=somme}
      if(groupe.length===paires.length)break essais;
    }
  while(groupe.length>=minimum){
    const resultat=ajusterHomographie(groupe,w,h);
    if(!resultat)return null;
    const retenus=groupe.filter(p=>erreur2(resultat.mesure,p)<=tolerance**2);
    if(retenus.length===groupe.length)return {...resultat,inliers:groupe.map(p=>p.index),
      erreurRmsPx:Math.sqrt(groupe.reduce((s,p)=>s+erreur2(resultat.mesure,p),0)/groupe.length)};
    groupe=retenus;
  }
  return null;
}

function suiviMultiple(points,origines,rayon,recherche,seuil,minimum,tolerance,arrondi,perspective){
  let modeles,mouvement=perspective?[1,0,0,0,1,0,0,0,1]:{a:1,b:0,tx:0,ty:0},inversePlan=mouvement;
  const decrire=({a,b,tx,ty})=>({translation:[arrondi(tx),arrondi(ty)],
    rotationDeg:arrondi(Math.atan2(b,a)*180/Math.PI),echelle:arrondi(Math.hypot(a,b))});
  return (gris,w,h,image)=>{
    const reference=!modeles;
    if(reference)modeles=origines.map(p=>motifSuivi(gris,w,...p,rayon));
    const paires=[],positions=[],confiances=[];
    for(const [index,origine] of origines.entries()){
      const centre=(perspective?appliquerHomographie(mouvement,...origine):projeterSuivi(mouvement,origine)).map(Math.round);
      const pic=chercherSuivi(gris,w,h,centre,rayon,recherche,modeles[index]);
      confiances.push(arrondi(pic.confiance));
      if(pic.confiance+1e-10<seuil||pic.marge<.045){
        if(reference)throw Error('Référence inexploitable au point '+index+' — motif ambigu ou faible.');
        positions.push(null);
        continue;
      }
      const [x,y]=points[index],u=x+(pic.x-origine[0]),v=y+(pic.y-origine[1]);
      paires.push({index,x,y,u,v});positions.push([arrondi(u),arrondi(v)]);
    }
    if(perspective){
      const accord=consensusHomographie(paires,minimum,tolerance,w,h);
      if(reference&&!accord)throw Error('Repères de perspective dégénérés ou colinéaires.');
      if(accord&&!reference){mouvement=accord.mesure;inversePlan=accord.inverse}
      return {mouvement,ligne:{image,etat:accord?(reference?'reference':'suivi'):'perdu',
        points:positions,confiances,inliers:accord?.inliers??[],erreurRmsPx:accord?arrondi(accord.erreurRmsPx):null,
        mouvement:{homographie:mouvement},correction:{homographie:inversePlan},...accord?{}:{motif:'consensus insuffisant'}}};
    }
    const accord=consensusSuivi(paires,minimum,tolerance);
    if(accord)mouvement=accord.mesure;
    const {a,b,tx,ty}=mouvement,norme=a*a+b*b;
    const inverse={a:a/norme,b:-b/norme,tx:(-a*tx-b*ty)/norme,ty:(b*tx-a*ty)/norme};
    return {mouvement,ligne:{image,etat:accord?(reference?'reference':'suivi'):'perdu',
      points:positions,confiances,inliers:accord?.inliers??[],mouvement:decrire(mouvement),
      correction:decrire(inverse),...accord?{}:{motif:'consensus insuffisant'}}};
  };
}

// Échantillonnage inverse : pour un pixel de sortie stabilisé, chercher sa position dans le PNG.
// Les quatre contributions sont pondérées en alpha prémultiplié.
function stabiliserSuivi(info,donnees,mouvement){
  const plan=Array.isArray(mouvement),{a,b,tx,ty}=mouvement;
  const {largeur:w,hauteur:h,canaux,ligne}=info,sortie=Buffer.alloc(4*w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    let du,dv;
    if(plan){
      const [u,v]=appliquerHomographie(mouvement,x,y);
      du=u-x;dv=v-y;
    }else{du=(a-1)*x-b*y+tx;dv=b*x+(a-1)*y+ty}
    const dx=Math.floor(du),dy=Math.floor(dv),fx=du-dx,fy=dv-dy;
    let alpha=0,rouge=0,vert=0,bleu=0;
    for(let k=0;k<4;k++){
      const sx=x+dx+(k&1),sy=y+dy+(k>>1),poids=(k&1?fx:1-fx)*(k>>1?fy:1-fy);
      if(!poids||sx<0||sx>=w||sy<0||sy>=h)continue;
      const i=sy*ligne+1+sx*canaux;
      const contribution=poids*(canaux%2?255:donnees[i+canaux-1]);
      alpha+=contribution;rouge+=contribution*donnees[i];
      vert+=contribution*donnees[i+(canaux<3?0:1)];bleu+=contribution*donnees[i+(canaux<3?0:2)];
    }
    const i=4*(y*w+x);
    if(alpha>0){
      sortie[i]=Math.round(rouge/alpha);sortie[i+1]=Math.round(vert/alpha);sortie[i+2]=Math.round(bleu/alpha);
      sortie[i+3]=Math.round(alpha);
    }
  }
  return pngRGBA(w,h,sortie);
}

async function suivreImages(q,dossier,valide){
  const {action,images,point,points,rayon=5,recherche=12,seuil=.78,fps=12,nom}=q;
  if(action!=='suivreImages'||Object.keys(q).some(k=>!['action','images','point','points','modele','minInliers','tolerancePx','rayon','recherche','seuil','fps','nom'].includes(k)))
    throw Error('Champ inattendu pour le suivi.');
  if(!dossier)throw Error('Le suivi exige --dossier au lancement.');
  if(!Array.isArray(images)||images.length<2||images.length>120||images.some(n=>!valide(n,/\.png$/i)))
    throw Error('Fournir 2 à 120 noms de PNG locaux.');
  if(nom!==undefined&&!valide(nom,/\.apng$/i))throw Error('Nom de sortie APNG invalide.');
  const estPoint=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
  const multiple=points!==undefined,perspective=q.modele==='perspective';
  if(q.modele!==undefined&&!perspective)throw Error('Modèle de suivi inconnu.');
  if(perspective&&(!Array.isArray(points)||points.length<5||points.length>16))
    throw Error('La perspective exige 5 à 16 repères.');
  if(multiple){
    if(point!==undefined||!Array.isArray(points)||points.length<2||points.length>16||!points.every(estPoint))
      throw Error('Fournir soit point, soit points (2 à 16 paires [x,y]).');
    if(new Set(points.map(p=>p.map(Math.round).join(','))).size!==points.length)throw Error('Points confondus sur le PNG.');
  }else if(!estPoint(point)||q.minInliers!==undefined||q.tolerancePx!==undefined)throw Error('Point initial [x,y] ou options multipoints invalides.');
  const entier=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
  if(!entier(rayon,2,16)||!entier(recherche,1,48)||!Number.isFinite(seuil)||seuil<=0||seuil>1||
      !Number.isFinite(fps)||fps<1||fps>60)throw Error('Rayon (2–16), recherche (1–48), seuil (0–1 excluant 0) ou fps (1–60) invalide.');
  const {minInliers=multiple?Math.max(perspective?5:2,Math.floor(points.length/2)+1):0,tolerancePx=2}=q;
  if(multiple&&(!entier(minInliers,perspective?5:2,points.length)||!Number.isFinite(tolerancePx)||tolerancePx<=0||tolerancePx>16))
    throw Error('minInliers ou tolerancePx (0–16 excluant 0) invalide.');
  if((multiple?points.length:1)*images.length*(2*recherche+1)**2*(2*rayon+1)**2>100e6)throw Error('Budget de recherche dépassé.');
  const sortie=nom===undefined?null:join(dossier,nom);
  if(sortie&&fs.lstatSync(sortie,{throwIfNoEntry:false}))throw Error('La sortie existe déjà.');
  const film=sortie&&creerAPNG(images.length,fps,true),trajectoire=[];
  const arrondi=n=>Math.round(n*1e4)/1e4;
  const origines=(multiple?points:[point]).map(p=>p.map(Math.round));
  const origine=origines[0];
  const suivre=multiple&&suiviMultiple(points,origines,rayon,recherche,seuil,minInliers,tolerancePx,arrondi,perspective);
  let largeur,hauteur,modele,centre=origine,translation=[0,0],pertes=0,total=0;
  for(const image of images){
    let source;
    try{source=lireOctetsRendu(join(dossier,image),24,true)}
    catch(e){if(e.code)throw Error('PNG local indisponible — '+image+'.');throw e}
    total+=source.length;
    if(total>128*2**20)throw Error('Sources limitées à 128 Mio au total.');
    const info=analyserPNG(source);
    if(!trajectoire.length){
      largeur=info.largeur;hauteur=info.hauteur;
      if(largeur*hauteur*images.length>32*2**20)throw Error('Séquence limitée à 32 mégapixels cumulés.');
      if(origines.some(([x,y])=>x<rayon||y<rayon||x>=largeur-rayon||y>=hauteur-rayon))
        throw Error('Le motif initial dépasse les bords du PNG.');
    }else if(info.largeur!==largeur||info.hauteur!==hauteur)throw Error('Dimensions des PNG différentes.');
    const donnees=require('node:zlib').inflateSync(Buffer.concat(info.blocs),{maxOutputLength:info.taille});
    const {pixels}=pixelsPNG(info,donnees,false),gris=new Uint8Array(largeur*hauteur);
    for(let i=0;i<gris.length;i++)gris[i]=(54*pixels[3*i]+183*pixels[3*i+1]+19*pixels[3*i+2]+128)>>8;
    if(multiple){
      const {ligne,mouvement}=suivre(gris,largeur,hauteur,image);
      if(ligne.etat==='perdu')pertes++;
      trajectoire.push(ligne);
      if(film)film.ajouter(stabiliserSuivi(info,donnees,mouvement));
      continue;
    }
    const reference=!modele;
    if(reference)modele=motifSuivi(gris,largeur,...origine,rayon);
    const pic=chercherSuivi(gris,largeur,hauteur,centre,rayon,recherche,modele);
    const motif=pic.confiance+1e-10<seuil?'correlation faible':pic.marge<.045?'motif ambigu':null;
    if(reference&&motif)throw Error('Référence inexploitable — '+motif+'.');
    let position=null;
    if(motif)pertes++;
    else{
      const dx=reference?0:pic.x-origine[0],dy=reference?0:pic.y-origine[1];
      position=[arrondi(point[0]+dx),arrondi(point[1]+dy)];
      translation=[arrondi(-dx),arrondi(-dy)];
      centre=[Math.round(pic.x),Math.round(pic.y)];
    }
    trajectoire.push({image,etat:motif?'perdu':reference?'reference':'suivi',point:position,
      confiance:arrondi(pic.confiance),translation,...motif?{motif}:{}});
    if(film)film.ajouter(stabiliserSuivi(info,donnees,{a:1,b:0,tx:-translation[0],ty:-translation[1]}));
  }
  const rapport={action,largeur,hauteur,rayon,recherche,seuil,fps,...perspective?{modele:'perspective'}:{},...multiple?{minInliers,tolerancePx}:{},trajectoire,pertes,sortie:nom??null};
  if(film){
    const octets=Buffer.from(await film.finir().arrayBuffer());
    publierImage(sortie,octets);rapport.octets=octets.length;
  }
  return rapport;
}
