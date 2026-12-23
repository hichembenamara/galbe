// Chaque plan utilise les sommets évalués et la caméra du rendu pour ses annotations.
function monterFilm(document,dossier,sortie,courante,revision=null,travailleurs=1,lot=null){
  if(!Number.isInteger(travailleurs)||travailleurs<1||travailleurs>4||travailleurs>1&&(sortie===null||courante))
    throw Error('De 1 à 4 travailleurs pour un montage AVI sur fichiers.');
  function champs(o,cles){
    if(!o||typeof o!=='object'||Array.isArray(o)||Object.keys(o).some(k=>!cles.includes(k)))
      throw Error('Montage invalide ou champ inconnu.');
  }
  champs(document,['largeur','fps','echantillons','plans','pistes','fond']);
  const {largeur=640,fps=24,echantillons=1,plans,pistes=[],fond=[0,0,0]}=document;
  const hauteur=Math.round(largeur*.75),simulation=!lot&&(sortie===null||travailleurs>1);
  if(!Number.isInteger(largeur)||largeur<32||largeur>1600||![1,4,12,96].includes(echantillons)||
     !Number.isInteger(fps)||fps<1||fps>60||48000%fps)throw Error('Largeur, échantillonnage ou cadence de montage invalide.');
  if(!Array.isArray(fond)||fond.length!==3||!fond.every(v=>Number.isInteger(v)&&v>=0&&v<=255))
    throw Error('Fond RVB invalide.');
  if(!Array.isArray(plans)||!plans.length||plans.length>32)throw Error('De 1 à 32 plans attendus.');
  if(sortie!==null){
    if(typeof sortie!=='string'||!/\.avi$/i.test(sortie))throw Error('Sortie AVI requise.');
    if(fs.lstatSync(sortie,{throwIfNoEntry:false}))throw Error('La sortie existe déjà.');
  }
  let images=0,imagesPlans=0,geometrie=0,dessin=0,octets=0;
  const expositions=[];
  const departs=plans.map((p,index)=>{
    champs(p,['source','images','debut','vue','vitesse','traits','camera','cameraFin','suivre','entree','sortie','graphe','ouverture','miseAuPoint','miseAuPointFin','obturateur','pasTemporels','croise','pistes']);
    const {debut=0,vitesse=1,entree=0,sortie=0,croise=0}=p;
    const fin=debut+(p.images-1)*vitesse/fps;
    if(!Number.isInteger(p.images)||p.images<1||!Number.isFinite(vitesse)||Math.abs(vitesse)>100||
       !Number.isFinite(debut)||debut<0||debut>10||fin<0||fin>10||
       ![entree,sortie].every(v=>Number.isFinite(v)&&v>=0&&v<=p.images/fps))
      throw Error('Intervalle ou fondu de plan invalide.');
    const exposition=obturateurFilm(p,p.images);
    if(exposition.obturateur&&p.graphe!==undefined)throw Error('Graphe incompatible avec le flou de mouvement.');
    expositions.push(exposition);
    if(p.camera!==undefined)verifierPlateau({camera:p.camera});
    if(p.cameraFin!==undefined){
      verifierPlateau({camera:p.cameraFin});
      if(p.images<2)throw Error('Mouvement de caméra sans deuxième image.');
    }
    if(p.suivre!==undefined)champs(p.suivre,['objet','sommet']);
    const precedent=plans[index-1];
    if(!Number.isInteger(croise)||croise<0||croise>p.images||
       croise>(precedent?precedent.images-(precedent.croise??0):0))
      throw Error('Fondu croisé hors des deux plans ou trois plans simultanés.');
    imagesPlans+=p.images;
    images+=p.images-croise;
    return images-p.images;
  });
  if(images>120||imagesPlans*largeur*hauteur*echantillons>120_000_000)
    throw Error('Montage limité à 120 images et 120 millions de pixels échantillonnés.');
  const sources=new Map(),empreintes={};
  function lire(nom,son){
    if(typeof nom!=='string'||!(/^[a-zA-Z0-9_-]{1,100}\.[a-z0-9]+$/i.test(nom))||
       /^(con|prn|aux|nul|com\d|lpt\d)\./i.test(nom)||!(son?/\.wav$/i:/\.galbescene$/i).test(nom))
      throw Error('Nom de source de montage invalide.');
    if(!sources.has(nom)){
      const b=lireOctetsRendu(join(dossier,nom),son?32:48,true);
      octets+=b.length;
      if(octets>96*1024*1024)throw Error('Sources de montage limitées à 96 Mio cumulés.');
      empreintes[nom]=require('node:crypto').createHash('sha256').update(b).digest('hex');
      if(lot&&lot.empreintes[nom]!==empreintes[nom])throw Error('Source modifiée pendant le rendu : '+nom);
      sources.set(nom,b);
    }
    return sources.get(nom);
  }
  const groupes=plans.flatMap((p,i)=>p.pistes===undefined?[]:[{
    pistes:p.pistes,premiere:departs[i],images:p.images,entree:p.croise??0,sortie:plans[i+1]?.croise??0
  }]);
  const {pcm,crete}=lot?{}:mixerAudio(pistes,images,fps,nom=>lire(nom,true),groupes);
  const rapport={sortie,simulation:sortie===null,revision,largeur,hauteur,fps,images,echantillons,duree:images/fps,
    echantillonsAudio:images*48000/fps,crete,empreintes,plans:[]};
  if(plans.some(p=>p.croise)||expositions.some(e=>e.obturateur))rapport.transitions=plans.slice(1).map((p,i)=>{
    const image=departs[i+1],sortie=plans[i].sortie??0,entree=p.entree??0;
    const raccord={image,temps:image/fps,planAvant:i,planApres:i+1,sortie,entree};
    if(p.croise)return {...raccord,type:'fonduCroise',croise:p.croise};
    return {...raccord,type:sortie||entree?'fonduAuFond':'coupe'};
  });
  let pixels=0,composition=0;
  function ouvrir(index){
    const p=plans[index];
    let scene=courante;
    if(p.source!==undefined)scene=lireScene(new TextDecoder('utf-8',{fatal:true}).decode(lire(p.source,false)));
    if(!scene)throw Error('Source de scène requise dans ce plan.');
    const exposition=expositions[index];
    pixels+=coutFilm(scene,p.images,largeur,hauteur,echantillons)*(exposition.pasTemporels??1);
    if(pixels>120_000_000)throw Error('Budget du montage dépassé. Un échantillon compte quatre fois pour un plan avec transparence partielle.');
    const {debut=0,vitesse=1}=p,sauvee=scene.vue;
    const plateau=p.camera?{...scene.plateau,camera:p.camera}:scene.plateau;
    if(p.cameraFin&&(p.cameraFin.cles||plateau?.camera?.cles))throw Error('cameraFin exige deux caméras fixes.');
    const vue=p.vue===undefined?(plateau?.camera?'camera':sauvee?'enregistree':'iso'):p.vue;
    if(typeof vue!=='string'||!(vue==='camera'?plateau?.camera:vue==='enregistree'?sauvee:Object.hasOwn(angles,vue))||
       (p.camera||p.cameraFin||p.suivre)&&vue!=='camera')throw Error('Vue de montage absente ou incompatible.');
    const optique=optiqueRendu(p,vue,echantillons,p.images);
    const plan=preparerPlan(scene,{debut,vitesse,images:p.images,fps,...exposition},n=>{
      if((geometrie+=n)>8_000_000)throw Error('Huit millions de sommets et triangles cumulés par montage.');
    });
    const suivi=[],info={source:p.source??null,vue,debut,vitesse,images:p.images,premiere:departs[index],suivi,...optique,...exposition};
    if(p.croise)info.croise=p.croise;
    if(p.pistes!==undefined)info.pistes=p.pistes.length;
    let meta;
    if(p.graphe!==undefined){
      meta={largeur,hauteur,vue,temps:debut,echantillons,transparent:sauvee?.fond==='transparent',
        galbeScene:scene.galbeScene,revision,matieres:tablePasses(plan.evaluer(0)),hdr:true};
      const validation=composerGraphe({meta},p.graphe,true);
      info.noeuds=validation.noeuds;
      composition+=p.images*validation.travail;
      if(composition>480_000_000)throw Error('Budget de composition du montage dépassé.');
    }
    rapport.plans.push(info);
    return {...plan,index,sauvee,plateau,vue,suivi,meta};
  }
  function pose(actuel,p,indice){
    const {vue,sauvee,cadre}=actuel,elements=actuel.evaluer(indice);
    function repere(id,sommet){
      const o=elements.find(o=>o.id===id);
      if(!o||!Number.isInteger(sommet)||sommet<0||sommet>=o.pos.length/3)throw Error('Repère hors de la géométrie visible.');
      return Array.from(o.pos.subarray(3*sommet,3*sommet+3));
    }
    let plateau=plateauAuTemps(actuel.plateau,(p.debut??0)+indice*(p.vitesse??1)/fps);
    if(p.cameraFin){
      const a=plateau.camera,b=p.cameraFin,u=indice/(p.images-1),k=u*u*(3-2*u);
      const meler=(x,y)=>x+(y-x)*k,vecteur=(x,y)=>x.map((v,i)=>meler(v,y[i]));
      plateau={...plateau,camera:{...a,position:vecteur(a.position,b.position),cible:vecteur(a.cible,b.cible),
        focale:meler(a.focale,b.focale),capteur:meler(a.capteur,b.capteur),roulis:meler(a.roulis,b.roulis)}};
    }
    if(p.suivre)plateau={...plateau,camera:{...plateau.camera,cible:repere(p.suivre.objet,p.suivre.sommet)}};
    const cam=cameraImage(largeur,hauteur,vue,plateau,sauvee,cadre,.82);
    return {elements,plateau,cam,repere,optique:foyerImage(p,indice,p.images)};
  }
  function rendrePlan(actuel,i){
    const {index}=actuel;
    const p=plans[index],j=i-departs[index],t=j/fps,{cadre,sauvee,vue,suivi}=actuel;
    const nominale=pose(actuel,p,j),instants=instantsFilm(expositions[index],j,p.images);
    const poseA=indice=>indice===j?nominale:pose(actuel,p,indice);
    let pixels;
    if(simulation){
      for(const indice of instants)poseA(indice);
      pixels=new Uint8ClampedArray(largeur*hauteur*4);
    }else{
      pixels=exposerFilm(instants,indice=>{
        const {elements,plateau,cam,optique}=poseA(indice);
        const passes=actuel.meta?creerPasses({...actuel.meta,...optique,temps:(p.debut??0)+t*(p.vitesse??1)}):null;
        const rendu=encoderImage(reunirScene(elements),cadre,{largeur,hauteur,vue,sauvee,echantillons,plateau,passes,...optique},cam);
        return passes?afficherHDR(composerGraphe(rendu,p.graphe),passes.meta):rendu;
      });
    }
    suivi.push(tracerTraits(pixels,nominale.cam,p.traits===undefined?[]:p.traits,t,nominale.repere,n=>{
      if((dessin+=n)>120_000_000)throw Error('Budget de dessin du montage dépassé.');
    }));
    if(simulation)return;
    return pixels;
  }
  function gainPlan(index,i){
    const p=plans[index],j=i-departs[index],t=j/fps;
    return Math.min(1,p.entree?t/p.entree:1,p.sortie?(p.images-1-j)/(fps*p.sortie):1);
  }
  const actifs=[],fondLineaire=fond.map(c=>albedoTexture[c]);
  let suivant=0;
  function image(i,calculer=true){
    while(actifs.length&&i===departs[actifs[0].index]+plans[actifs[0].index].images)actifs.shift();
    while(departs[suivant]===i)actifs.push(ouvrir(suivant++));
    if(!calculer)return;
    const [avant,apres]=actifs;
    const pixels=rendrePlan(avant,i),autres=apres&&rendrePlan(apres,i);
    if(simulation)return;
    const gain=gainPlan(avant.index,i);
    if(apres||plans[avant.index].croise||plans[avant.index+1]?.croise){
      const poids=apres?(i-departs[apres.index]+.5)/plans[apres.index].croise:0;
      const gainA=(1-poids)*gain,gainB=apres?poids*gainPlan(apres.index,i):0;
      for(let k=0;k<pixels.length;k+=4){
        const a=gainA*pixels[k+3]/255,b=apres?gainB*autres[k+3]/255:0;
        if(a===1)continue;
        for(let c=0;c<3;c++){
          const v=a*albedoTexture[pixels[k+c]]+(b?b*albedoTexture[autres[k+c]]:0)+(1-a-b)*fondLineaire[c];
          pixels[k+c]=255*(v<=.0031308?12.92*v:1.055*v**(1/2.4)-.055);
        }
        pixels[k+3]=255;
      }
      return pixels;
    }
    for(let k=0;k<pixels.length;k+=4){
      const a=gain*pixels[k+3]/255;
      if(a===1)continue;
      for(let c=0;c<3;c++)pixels[k+c]=pixels[k+c]*a+fond[c]*(1-a);
      pixels[k+3]=255;
    }
    return pixels;
  }
  if(lot){
    // L'indice augmente dans chaque fil, même lorsque deux plans se recouvrent.
    let prochain=Atomics.add(lot.compteur,0,1);
    for(let i=0;i<images&&prochain<images;i++){
      const rgba=image(i,i===prochain);
      if(i!==prochain)continue;
      fs.writeFileSync(join(lot.temp,String(i)),rgba,{flag:'wx',mode:0o600});
      prochain=Atomics.add(lot.compteur,0,1);
    }
    return;
  }
  function publier(lireImage){
    publierImage(sortie,fd=>{
      rapport.octets=ecrireAVI(fd,largeur,hauteur,fps,images,pcm,lireImage).octets;
    });
    return rapport;
  }
  if(!simulation)return publier(image);
  for(let i=0;i<images;i++)image(i);
  if(sortie===null)return rapport;
  return repartirMontage(document,dossier,rapport,Math.min(travailleurs,images),publier);
}

async function repartirMontage(document,dossier,{sortie,empreintes},nombre,publier){
  const {Worker}=require('node:worker_threads');
  const compteur=new Int32Array(new SharedArrayBuffer(4)),fils=[];
  const temp=fs.mkdtempSync(join(dirname(sortie),'.galbe-images-'));
  try{
    const workerData={galbeMontage:true,document,dossier,empreintes,compteur,temp};
    await Promise.all(Array.from({length:nombre},()=>new Promise((resolve,reject)=>{
      const fil=new Worker(__filename,{workerData});
      fils.push(fil);
      fil.once('error',reject);
      fil.once('exit',code=>code===0?resolve():reject(Error('Rendu interrompu.')));
    })));
    return publier(i=>{
      const chemin=join(temp,String(i)),b=fs.readFileSync(chemin);
      fs.unlinkSync(chemin);
      return new Uint8ClampedArray(b.buffer,b.byteOffset,b.byteLength);
    });
  }finally{
    await Promise.allSettled(fils.map(f=>f.terminate()));
    fs.rmSync(temp,{recursive:true,force:true});
  }
}
