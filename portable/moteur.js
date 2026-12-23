function moteurGalbe() {
  if (!fabriquer.module) {
    const binary = Uint8Array.from(atob('/*WASM*/'), c => c.charCodeAt(0));
    fabriquer.module = new WebAssembly.Instance(new WebAssembly.Module(binary)).exports;
  }
  return fabriquer.module;
}

function debruiterRattle(p,source,out,seuil){
  const {largeur:w,hauteur:h,echantillons:N,matieres,vue}=p.meta,m=moteurGalbe();
  if(p.normale?.length!==3*w*h)throw Error('Plan de normales invalide.');
  // Bord d'un pixel, jamais de voisin pris dans une autre vue de planche.
  const largeur=vue==='planche'?w>>1:w,hauteur=vue==='planche'?h>>1:h;
  out.set(source);
  for(let y=0;y<h;){
    const y0=y<hauteur?0:hauteur,y1=y<hauteur?hauteur:h,haut=Math.max(y0,y-1),fin=Math.min(y+30,y1),H=Math.min(fin+1,y1)-haut;
    for(let x=0;x<w;){
      const x0=x<largeur?0:largeur,x1=x<largeur?largeur:w,gauche=Math.max(x0,x-1),dernier=Math.min(x+30,x1),W=Math.min(dernier+1,x1)-gauche;
      const bloc=new Float64Array(m.memory.buffer,m.bloc_ptr(),8*W*H);
      let k=0;
      for(let v=haut;v<haut+H;v++)for(let u=gauche;u<gauche+W;u++){
        const i=v*w+u,id=p.matiere[i];
        for(let c=0;c<3;c++)bloc[k++]=source[4*i+c];
        for(let c=0;c<3;c++)bloc[k++]=p.normale[3*i+c];
        bloc[k++]=p.profondeur[i];
        bloc[k++]=p.couverture[i]===N&&source[4*i+3]===1&&!matieres[id-1]?.emissive&&!matieres[id-1]?.translucide?id:0;
      }
      if(!m.filtre_bloc(W,H,seuil))throw Error('Filtre Rattle : guides ou pixels hors limites.');
      const rgb=new Float64Array(m.memory.buffer,m.bloc_ptr(),3*W*H);
      for(let v=y;v<fin;v++)for(let u=x;u<dernier;u++){
        const j=3*((v-haut)*W+u-gauche);
        for(let c=0;c<3;c++)out[4*(v*w+u)+c]=rgb[j+c];
      }
      x=dernier;
    }
    y=fin;
  }
}

function cadrageRattle(sx,sy){
  if(![sx,sy].every(v=>Number.isFinite(v)&&v>0&&v<=1000))throw Error('Pentes de cadrage invalides.');
  const m=moteurGalbe(),e=[-Infinity,Infinity,-Infinity,Infinity,Infinity];
  // Le bloc est partagé avec la transformation des poses. Seuls les cinq extrema survivent à un appel.
  function ajouter(points){
    if(!(points instanceof Float64Array)||!points.length||points.length%3||points.length>900000)
      throw Error('Points de cadrage invalides.');
    const bloc=new Float64Array(m.memory.buffer,m.bloc_ptr(),6144);
    for(let i=0;i<points.length;i+=bloc.length){
      const xyz=points.subarray(i,i+bloc.length);
      bloc.set(xyz);
      if(!m.cadrage_bloc(xyz.length/3,sx,sy))throw Error('Coordonnées de cadrage hors limites.');
      for(let j=0;j<5;j++)e[j]=(j===0||j===2?Math.max:Math.min)(e[j],bloc[j]);
    }
  }
  function finir(){
    const bloc=new Float64Array(m.memory.buffer,m.bloc_ptr(),5);
    bloc.set(e);
    if(!m.cadrage_fin(sx,sy))throw Error('Cadrage impossible ou aucun sommet.');
    return Array.from(bloc.subarray(0,3));
  }
  return {ajouter,finir};
}

function transformerPoints(pos, poids, pivot, echelle, rotation, delta) {
  const m = moteurGalbe(), bloc = new Float64Array(m.memory.buffer, m.bloc_ptr(), 12 + 4*2048);
  if(pos.length!==poids.length*3)throw Error('Nombre de poids incorrect.');
  bloc.set([...pivot,...echelle,...rotation,...delta]);
  const sortie = new Float64Array(pos.length);
  for(let i=0;i<poids.length;i+=2048){
    const n=Math.min(2048,poids.length-i);
    for(let j=0;j<n;j++){
      const a=3*(i+j),b=12+4*j;
      bloc[b]=pos[a];bloc[b+1]=pos[a+1];bloc[b+2]=pos[a+2];bloc[b+3]=poids[i+j];
    }
    if(!m.transformer_bloc(n))throw Error('Poids hors de [0,1] ou coordonnées hors limites.');
    for(let j=0;j<n;j++){
      const a=3*(i+j),b=12+4*j;
      sortie[a]=bloc[b];sortie[a+1]=bloc[b+1];sortie[a+2]=bloc[b+2];
    }
  }
  return sortie;
}

function fabriquer(recette, detail) {
  if (typeof recette !== 'string' || recette.length > 16384) throw Error('Recette limitée à 16 Kio');
  if (!Number.isInteger(detail) || detail < 12 || detail > 96) throw Error('Détail attendu entre 12 et 96');
  const bytes = new TextEncoder().encode(recette);
  if (bytes.length > 16384) throw Error('Recette limitée à 16 Kio');
  const m = moteurGalbe();
  const start = m.input_ptr();
  new Uint8Array(m.memory.buffer, start, bytes.length).set(bytes);
  return resultatMoteur(m,m.build(bytes.length,detail));
}

function resultatMoteur(m,ok) {
  if (!ok) {
    throw Error(new TextDecoder().decode(new Uint8Array(m.memory.buffer, m.err_ptr(), m.err_len())));
  }
  return {
    pos: new Float64Array(m.memory.buffer, m.pos_ptr(), m.pos_len()).slice(),
    faces: new Uint32Array(m.memory.buffer, m.idx_ptr(), m.idx_len()).slice()
  };
}

function railRattle(points,nombre,axe=[0,0,0],torsion=0,debut=0,fin=1,profil=null,echelles=[1,1]){
  const vecteur=(v,n)=>Array.isArray(v)&&v.length===n&&[...v].every(Number.isFinite);
  if(!Number.isInteger(nombre)||nombre<2||nombre>4097||!vecteur(axe,3)||!vecteur(echelles,2)||
     ![torsion,debut,fin].every(Number.isFinite)||!Array.isArray(points)||points.length<4||points.length>193||
     ![...points].every(p=>vecteur(p,3))||profil!==null&&(!Array.isArray(profil)||profil.length<3||
       profil.length>256||![...profil].every(p=>vecteur(p,2))))throw Error('Rail, profil ou paramètres invalides.');
  const m=moteurGalbe(),k=profil?.length??0;
  const bloc=new Float64Array(m.memory.buffer,m.bloc_ptr(),8+3*points.length+2*k);
  bloc.set([...axe,torsion,debut,fin,...echelles]);
  points.forEach((p,i)=>bloc.set(p,8+3*i));
  profil?.forEach((p,i)=>bloc.set(p,8+3*points.length+2*i));
  const ptr=m.rail_calculer(points.length,nombre,k);
  if(!ptr)resultatMoteur(m,false);
  const longueurMm=new Float64Array(m.memory.buffer,m.bilan_ptr(),1)[0];
  const reperes=new Float64Array(m.memory.buffer,ptr,nombre*12).slice();
  if(!k)return {longueurMm,reperes};
  const base=resultatMoteur(m,true);
  base.uv=new Float32Array(m.memory.buffer,m.rail_uv(),2*base.faces.length).slice();
  base.coutures=new Uint8Array(m.memory.buffer,m.rail_coutures(),base.faces.length).slice();
  return {longueurMm,reperes,base};
}

function panoramaRattle(octets){
  if(!(octets instanceof Uint8Array)||!octets.length||octets.length>4194304)
    throw Error('Panorama HDR attendu, 4 Mio maximum.');
  const m=moteurGalbe();
  const debut=m.panorama_preparer(octets.length);
  if(!debut)throw Error('Taille de panorama refusée.');
  new Uint8Array(m.memory.buffer,debut,octets.length).set(octets);
  const ptr=m.panorama_decoder();
  if(!ptr)resultatMoteur(m,false);
  const [largeur,hauteur]=new Float64Array(m.memory.buffer,m.bilan_ptr(),2);
  return {largeur,hauteur,pixels:new Float32Array(m.memory.buffer,ptr,3*largeur*hauteur).slice()};
}

function motifsRattle(largeur,hauteur,programme){
  if(!(programme instanceof Float64Array)||programme.length>65*12||
     ![largeur,hauteur].every(n=>Number.isInteger(n)&&n>=2&&n<=1024))
    throw Error('Dimensions ou programme de matière invalides.');
  const m=moteurGalbe();
  new Float64Array(m.memory.buffer,m.bloc_ptr(),programme.length).set(programme);
  const ptr=m.motifs_calculer(largeur,hauteur,programme.length);
  if(!ptr)resultatMoteur(m,false);
  return new Uint8Array(m.memory.buffer,ptr,9*largeur*hauteur).slice();
}

function calculerFluide(q){
  const m=moteurGalbe(),liquide=q.action==='liquide';
  const ok=liquide?m.liquide_calculer(q.n,q.pas,q.poses,q.taille,q.hauteur,q.apport,...q.source,q.duree):
    m.fumee_calculer(q.n,q.pas,q.taille,...q.vent,q.turbulence,q.seuil,q.graine);
  const base=resultatMoteur(m,ok);
  const bilan=new Float64Array(m.memory.buffer,m.bilan_ptr(),4).slice();
  const z=liquide?new Float64Array(m.memory.buffer,m.hauteurs_ptr(),q.poses*base.pos.length/3).slice():null;
  return {base,bilan,z};
}

function chargerSurfaces(a,b,nuage=false) {
  const sources=b==null?[a]:[a,b];
  if(sources.some(s=>
    Object.prototype.toString.call(s?.pos)!=='[object Float64Array]'||
    Object.prototype.toString.call(s?.faces)!=='[object Uint32Array]'||
    s.pos.length%3||s.faces.length%3||!s.faces.length&&!nuage))
    throw Error('Maillage ou paramètres de surface invalides.');
  const m=moteurGalbe();
  const ok=nuage&&!a.faces.length?m.nuage_preparer(a.pos.length/3):
    m.surface_preparer(a.pos.length/3,a.faces.length/3,b?b.pos.length/3:0,b?b.faces.length/3:0);
  if(!ok)
    throw Error('Maillages sources vides ou trop lourds.');
  sources.forEach(({pos,faces},i)=>{
    new Float64Array(m.memory.buffer,m.surface_pos(i),pos.length).set(pos);
    new Uint32Array(m.memory.buffer,m.surface_idx(i),faces.length).set(faces);
  });
  return m;
}

function catmullRattle(base,drapeaux,niveaux,poids,sommets){
  if(!Number.isInteger(niveaux)||niveaux<1||niveaux>3||
     !(drapeaux instanceof Uint8Array)||drapeaux.length!==base?.faces?.length)
    throw Error('Catmull-Clark attend 1 à 3 niveaux et un drapeau par coin.');
  if(poids!==undefined&&(!(poids instanceof Float64Array)||poids.length!==drapeaux.length))
    throw Error('Un poids de pli par coin attendu.');
  if(sommets!==undefined&&(!(sommets instanceof Float64Array)||3*sommets.length!==base.pos.length))
    throw Error('Un poids de pli par sommet attendu.');
  const m=chargerSurfaces(base,null),ptr=m.catmull_preparer();
  if(!ptr)throw Error('Tampon de subdivision indisponible.');
  new Uint8Array(m.memory.buffer,ptr,drapeaux.length).set(drapeaux);
  if(poids){
    const adresse=m.catmull_poids();
    if(!adresse)throw Error('Tampon de poids de pli indisponible.');
    new Float64Array(m.memory.buffer,adresse,poids.length).set(poids);
  }
  if(sommets){
    const adresse=m.catmull_sommets();
    if(!adresse)throw Error('Tampon de plis de sommet indisponible.');
    new Float64Array(m.memory.buffer,adresse,sommets.length).set(sommets);
  }
  return resultatMoteur(m,m.catmull_calculer(niveaux));
}

function valeursRattle(m,adresse){
  if(!adresse)resultatMoteur(m,false);
  return new Float64Array(m.memory.buffer,adresse,m.valeurs_len()).slice();
}

function alignerRattle(a,b,pa,pb,ia,ib,jeu,torsion){
  const trois=(p,test)=>Array.isArray(p)&&p.length===3&&Array.from(p).every(test);
  const xyz=p=>trois(p,Number.isFinite);
  if(!trois(a,xyz)||!trois(b,xyz)||!xyz(pa)||!xyz(pb)||![jeu,torsion].every(Number.isFinite)||
     ![ia,ib].every(i=>Number.isInteger(i)&&i>=0&&i<3))throw Error('Ancrages ou paramètres d’alignement invalides.');
  const m=moteurGalbe();
  new Float64Array(m.memory.buffer,m.bloc_ptr(),24).set([...a.flat(),...b.flat(),...pa,...pb]);
  return valeursRattle(m,m.aligner_bloc(ia,ib,jeu,torsion));
}

function trajetRattle(base,depart,arrivee){
  if(![depart,arrivee].every(i=>Number.isSafeInteger(i)&&i>=0&&i<base.pos.length/3))
    throw Error('Indices de sommets invalides.');
  const m=chargerSurfaces(base,null),v=valeursRattle(m,m.trajet_calculer(depart,arrivee));
  return {longueurMm:v[0],sommets:Array.from(v.subarray(1))};
}

function glisserSommetRattle(base,de,vers,facteur){
  if(![de,vers].every(i=>Number.isSafeInteger(i)&&i>=0&&i<base.pos.length/3)||!Number.isFinite(facteur))
    throw Error('Indices de sommets ou facteur de glissement invalides.');
  const m=chargerSurfaces(base,null);
  return resultatMoteur(m,m.glisser_sommet(de,vers,facteur)).pos;
}

function ajusterRattle(base,cercle,selection,options){
  if(typeof cercle!=='boolean'||!Array.isArray(selection)||selection.length>2*base.pos.length/3||
     !selection.every(Number.isSafeInteger)||!Array.isArray(options)||options.length!==11||!options.every(Number.isFinite))
    throw Error('Sélection ou réglages d’ajustement invalides.');
  const m=chargerSurfaces(base,null),ptr=m.champ_preparer();
  if(!ptr)throw Error('Tampon d’ajustement indisponible.');
  new Float64Array(m.memory.buffer,ptr,selection.length).set(selection);
  new Float64Array(m.memory.buffer,m.bloc_ptr(),11).set(options);
  const {pos}=resultatMoteur(m,m.ajuster_selection(cercle,selection.length));
  return {pos,bilan:Array.from(new Float64Array(m.memory.buffer,m.bloc_ptr(),12))};
}

function verifierTopologieRattle(base,ferme){
  const m=chargerSurfaces(base,null);
  if(!m.verifier_topologie(ferme))resultatMoteur(m,false);
}

function verifierSolideRattle(base){
  const m=chargerSurfaces(base,null);
  if(!m.verifier_solide())resultatMoteur(m,false);
}

function vrillerRattle(base,centre,axe,angle,poids){
  if(![centre,axe].every(v=>Array.isArray(v)&&v.length===3&&Array.from(v).every(Number.isFinite))||
     !Number.isFinite(angle)||!(poids instanceof Float64Array)||poids.length!==base.pos.length/3)
    throw Error('Centre, axe, angle ou poids de vrille invalides.');
  const m=chargerSurfaces(base,null),ptr=m.champ_preparer();
  if(!ptr)throw Error('Tampon de poids indisponible.');
  new Float64Array(m.memory.buffer,ptr,poids.length).set(poids);
  new Float64Array(m.memory.buffer,m.bloc_ptr(),6).set([...centre,...axe]);
  return resultatMoteur(m,m.vriller_calculer(angle)).pos;
}

function cheminsRattle(base,graines){
  if(!(graines instanceof Float64Array)||graines.length!==base.pos.length/3)throw Error('Indicateurs de graines invalides.');
  const m=chargerSurfaces(base,null),ptr=m.champ_preparer();
  if(!ptr)throw Error('Tampon des graines indisponible.');
  new Float64Array(m.memory.buffer,ptr,graines.length).set(graines);
  return valeursRattle(m,m.chemins_calculer());
}

function criteresRattle(base,mode,min,max){
  if(![0,1,2,3].includes(mode)||![min,max].every(Number.isFinite))throw Error('Critère ou paramètres de sélection invalides.');
  const m=chargerSurfaces(base,null);
  return valeursRattle(m,m.criteres_calculer(mode,min,max));
}

function cintrerRattle(base,points,axe,orientation,torsion,debut,fin){
  const xyz=p=>Array.isArray(p)&&p.length===3&&Array.from(p).every(Number.isFinite);
  if(![0,1,2].includes(axe)||!xyz(orientation)||![torsion,debut,fin].every(Number.isFinite)||
     !Array.isArray(points)||points.length<4||points.length>193||!Array.from(points).every(xyz))
    throw Error('Axe, rail ou paramètres du cintrage invalides.');
  const m=chargerSurfaces(base,null),bloc=new Float64Array(m.memory.buffer,m.bloc_ptr(),6+3*points.length);
  bloc.set([...orientation,torsion,debut,fin]);
  points.forEach((p,i)=>bloc.set(p,6+3*i));
  const {pos}=resultatMoteur(m,m.cintrer_calculer(points.length,axe));
  return {pos,longueurMm:new Float64Array(m.memory.buffer,m.bilan_ptr(),1)[0]};
}

function treillisRattle(a,grille,controles,masque){
  if(!Array.isArray(grille)||grille.length!==3||!Array.from(grille).every(d=>Number.isInteger(d)&&d>=2&&d<=8)||
     !(controles instanceof Float64Array)||controles.length!==3*grille[0]*grille[1]*grille[2]||
     masque!=null&&(!(masque instanceof Float64Array)||masque.length!==a.pos.length/3))
    throw Error('Dimensions du treillis ou du masque invalides.');
  const m=chargerSurfaces(a,null);
  if(masque){
    const ptr=m.champ_preparer();
    if(!ptr)throw Error('Tampon du masque indisponible.');
    new Float64Array(m.memory.buffer,ptr,masque.length).set(masque);
  }
  new Float64Array(m.memory.buffer,m.bloc_ptr(),controles.length).set(controles);
  return resultatMoteur(m,m.treillis_calculer(...grille,!!masque)).pos;
}

function champRattle(a,b,param,source,masque){
  const n=a.pos.length/3;
  if(!Array.isArray(param)||param.length!==12||!param.every(Number.isFinite)||
     [source,masque].some(v=>v!=null&&(!(v instanceof Float64Array)||v.length!==n)))
    throw Error('Paramètres ou longueurs de champ invalides.');
  const m=chargerSurfaces(a,b),ptr=m.champ_preparer();
  if(!ptr)throw Error('Tampons de champ indisponibles.');
  new Float64Array(m.memory.buffer,m.bloc_ptr(),12).set(param);
  if(source)new Float64Array(m.memory.buffer,ptr,n).set(source);
  if(masque)new Float64Array(m.memory.buffer,ptr+8*n,n).set(masque);
  const sortie=m.champ_calculer(!!source,!!masque);
  const {pos}=resultatMoteur(m,sortie);
  return {pos,valeurs:new Float64Array(m.memory.buffer,sortie,n).slice()};
}

function garnirRattle(support,champ,nombre,graine,axe,param=null,budget=200000,distanceMinMm=0){
  const n=support.pos.length/3,vec=(a,k)=>Array.isArray(a)&&a.length===k&&Array.from(a).every(Number.isFinite);
  if(!Number.isInteger(nombre)||nombre<1||nombre>20000||!Number.isInteger(graine)||graine<0||graine>4294967295||
     !Number.isFinite(distanceMinMm)||distanceMinMm<0||distanceMinMm>1e6||
     !vec(axe,3)||param!==null&&!vec(param,9)||champ!=null&&(!(champ instanceof Float64Array)||champ.length!==n))
    throw Error('Paramètres de garnissage invalides.');
  const m=chargerSurfaces(support,null),ptr=m.champ_preparer();
  if(!ptr)throw Error('Tampon de densité indisponible.');
  if(champ)new Float64Array(m.memory.buffer,ptr,n).set(champ);
  new Float64Array(m.memory.buffer,m.bloc_ptr(),4).set([...axe,distanceMinMm]);
  const sortie=m.racines_calculer(nombre,graine,!!champ);
  if(!sortie)resultatMoteur(m,false);
  const [len,total]=new Float64Array(m.memory.buffer,m.bilan_ptr(),2);
  const racines=new Float64Array(m.memory.buffer,sortie,len).slice();
  const filtre=distanceMinMm?{apresDensite:total}:null;
  if(!param)return {racines,...filtre};
  if((len/17)*(2*(param[7]+1)*param[8]-4)>budget)throw Error('Budget de triangles dépassé par les fibres.');
  new Float64Array(m.memory.buffer,m.bloc_ptr(),9).set(param);
  return {racines,base:resultatMoteur(m,m.fibres_calculer()),...filtre};
}

function projeterRayonsRattle(source,origines,directions,distanceMaxMm,occlusion){
  if(!(origines instanceof Float64Array)||!(directions instanceof Float64Array)||
     origines.length!==directions.length||origines.length%3||!origines.length||
     origines.length>3*262144||!Number.isFinite(distanceMaxMm))throw Error('Rayons ou portée invalides.');
  const m=chargerSurfaces(source,null),n=origines.length/3,ptr=m.rayons_preparer(n);
  if(!ptr)throw Error('Budget de rayons dépassé.');
  const v=new Float64Array(m.memory.buffer,ptr,n*6);
  for(let i=0;i<origines.length;i+=3)for(let k=0;k<3;k++){
    v[2*i+k]=origines[i+k];v[2*i+3+k]=directions[i+k];
  }
  const p=occlusion?m.occlusion_calculer(distanceMaxMm,occlusion.rayonMm,occlusion.echantillons):m.rayons_calculer(distanceMaxMm);
  if(!p)resultatMoteur(m,false);
  return new Float64Array(m.memory.buffer,p,n*(occlusion?6:5)).slice();
}

function projectionRattle(cible,source){
  if(!source)throw Error('Deux maillages attendus.');
  const m=chargerSurfaces(cible,source),ptr=m.projection_calculer();
  if(!ptr)resultatMoteur(m,false);
  return new Float64Array(m.memory.buffer,ptr,cible.pos.length/3*5).slice();
}

function contactRattle(a,b,margeMm,inclusion){
  if(!b||!Number.isFinite(margeMm)||margeMm<0||margeMm>1000||typeof inclusion!=='boolean')
    throw Error('Maillages, marge ou inclusion invalides.');
  const m=chargerSurfaces(a,b),ptr=m.contact_calculer(margeMm,+inclusion);
  if(!ptr)resultatMoteur(m,false);
  const [distanceMm,code,i,j,contacts,croisements,u,v]=new Float64Array(m.memory.buffer,ptr,8);
  return {distanceMm,etat:['separe','contact','croisement','inclusion'][code],faces:[i,j],contacts,croisements,interieurs:[u,v]};
}

function calculerSurface(a,b,mode,x=0,y=0,z=0) {
  const code=['union','difference','intersection','remailler','solidifier','reduire','projeter','ecart','reparer','enveloppe'].indexOf(mode);
  if(code<0||![x,y,z].every(Number.isFinite))throw Error('Maillage ou paramètres de surface invalides.');
  const m=chargerSurfaces(a,b,mode==='enveloppe'&&b==null);
  return bilanSurface(m,m.surface_calculer(code,x,y,z));
}

function sectionRattle(base,normale,decalage=0){
  if(!Array.isArray(normale)||normale.length!==3||![...normale,decalage].every(Number.isFinite))
    throw Error('Normale XYZ et décalage fini attendus.');
  const m=chargerSurfaces(base,null);
  return bilanSurface(m,m.section_calculer(...normale,decalage));
}

function bilanSurface(m,ok){
  const result=resultatMoteur(m,ok);
  result.bilan=new Float64Array(m.memory.buffer,m.bilan_ptr(),5).slice();
  return result;
}

// Toute allocation du moteur peut remplacer la mémoire linéaire. Reprendre les vues après calcul.
function peauGalbe(pos,rig,matrices){
  const n=pos.length/3,nb=rig.os.length,liaison=matrices===undefined,m=moteurGalbe();
  if(!Number.isInteger(n)||n>300000||nb>64||!m.peau_preparer(n,nb))throw Error('Taille de squelette invalide.');
  const vue=(i,T,len)=>new T(m.memory.buffer,m.peau_ptr(i),len);
  vue(0,Float64Array,3*n).set(pos);
  if(liaison)vue(1,Float64Array,7*nb).set(rig.os.flatMap(o=>[...o.tete,...o.queue,o.rayon]));
  else{
    if(matrices.length!==12*nb||rig.indices.length!==4*n||rig.poids.length!==4*n)throw Error('Liaison incomplète.');
    vue(2,Float64Array,12*nb).set(matrices);
    vue(3,Uint8Array,4*n).set(rig.indices);
    vue(4,Float32Array,4*n).set(rig.poids);
  }
  if(!m.peau_calculer(liaison,rig.exposant))throw Error(new TextDecoder().decode(new Uint8Array(m.memory.buffer,m.err_ptr(),m.err_len())));
  return liaison?{indices:vue(3,Uint8Array,4*n).slice(),poids:vue(4,Float32Array,4*n).slice()}:vue(0,Float64Array,3*n).slice();
}

function formesGalbe(pos,formes,poids){
  const type=v=>ArrayBuffer.isView(v)&&Object.prototype.toString.call(v);
  if(type(pos)!=='[object Float64Array]'||!pos.length||pos.length%3||pos.length>900000||
     !Array.isArray(formes)||formes.length<1||formes.length>8||!Array.isArray(poids)||poids.length!==formes.length)
    throw Error('Positions, formes ou poids invalides.');
  const valide=w=>Number.isFinite(w)&&w>=0&&w<=1;
  const noms=new Set();
  let maximum=0;
  for(let i=0;i<formes.length;i++){
    const f=formes[i];
    if(!f||typeof f.nom!=='string'||!f.nom.trim()||f.nom.length>64||noms.has(f.nom)||
       !valide(f.poids)||!valide(poids[i])||type(f.indices)!=='[object Uint32Array]'||
       type(f.delta)!=='[object Float64Array]'||!f.indices.length||f.indices.length>pos.length/3||
       f.delta.length!==3*f.indices.length)throw Error('Clé de forme invalide.');
    noms.add(f.nom);
    maximum=Math.max(maximum,f.indices.length);
  }
  const m=moteurGalbe();
  if(!m.formes_preparer(pos.length/3,maximum))throw Error('Taille de forme invalide.');
  const vue=(i,T,n)=>new T(m.memory.buffer,m.formes_ptr(i),n);
  vue(0,Float64Array,pos.length).set(pos);
  for(let i=0;i<formes.length;i++){
    const {indices,delta}=formes[i];
    vue(1,Uint32Array,indices.length).set(indices);
    vue(2,Float64Array,delta.length).set(delta);
    if(!m.formes_ajouter(indices.length,poids[i],i===formes.length-1))
      throw Error(new TextDecoder().decode(new Uint8Array(m.memory.buffer,m.err_ptr(),m.err_len())));
  }
  return vue(0,Float64Array,pos.length).slice();
}
