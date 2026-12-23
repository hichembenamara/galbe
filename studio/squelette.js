// Les os et les cibles sont exprimés dans le même repère objet en mm.
// À la liaison, seules les origines diffèrent. Les axes au repos sont parallèles.
function verifierOs(rig){
  const exiger=(b,msg)=>{if(!b)throw Error('Squelette invalide — '+msg+'.')};
  const champs=(o,cles)=>exiger(o&&typeof o==='object'&&!Array.isArray(o)&&
    Object.keys(o).every(k=>cles.includes(k)),'champ inconnu ou enregistrement incomplet');
  const nombre=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b;
  const vec=(v,m=1e6)=>Array.isArray(v)&&v.length===3&&v.every(x=>nombre(x,-m,m));
  const liste=(v,n,m)=>Array.isArray(v)&&v.length>=n&&v.length<=m;
  const indice=(v,n)=>Number.isInteger(v)&&v>=0&&v<n;
  const temps=new Set([0]);
  let total=0;
  function piste(cles,champ){
    exiger(liste(cles,champ==='p'?1:0,301),'piste de 301 clés maximum');
    let t=-1;
    for(const c of cles){
      champs(c,['t',champ]);
      exiger(nombre(c.t,0,10)&&Math.fround(c.t)>Math.fround(t)&&vec(c[champ],champ==='p'?1e6:36000),
        'clés distinctes et ordonnées entre 0 et 10 s attendues');
      t=c.t;temps.add(t);
    }
    total+=cles.length;
  }
  champs(rig,['os','ik','exposant','indices','poids']);
  const {os,ik}=rig;
  exiger(liste(os,1,64)&&liste(ik,0,16)&&nombre(rig.exposant,1,16),'1 à 64 os, 16 chaînes au plus et exposant entre 1 et 16');
  const noms=new Set(),pilotes=new Set();
  for(const [i,b] of os.entries()){
    champs(b,['nom','tete','queue','rayon','parent','cles','limites','copier']);
    exiger(typeof b.nom==='string'&&b.nom.trim()&&b.nom.length<=64&&!noms.has(b.nom),'nom d’os absent ou répété');
    noms.add(b.nom);
    exiger(i?indice(b.parent,i):b.parent===-1,'une racine en tête puis chaque parent avant ses enfants');
    exiger(vec(b.tete)&&vec(b.queue)&&Math.hypot(...b.queue.map((x,j)=>x-b.tete[j]))>1e-6&&
      nombre(b.rayon,1e-6,1e6),'segment ou rayon incorrect pour '+b.nom);
    piste(b.cles,'r');
    if(b.limites!==undefined){
      champs(b.limites,['min','max']);
      const {min,max}=b.limites;
      exiger(vec(min,360)&&vec(max,360)&&min.every((x,j)=>x<=max[j]),'butées incohérentes');
    }
    if(b.copier!==undefined){
      champs(b.copier,['os','force']);
      exiger(indice(b.copier.os,i)&&nombre(b.copier.force,0,1),'copie depuis un os antérieur attendue');
    }
  }
  for(const c of ik){
    champs(c,['chaine','pole','force','cibles']);
    exiger(liste(c.chaine,2,16)&&vec(c.pole)&&nombre(c.force,0,1),'chaîne, pôle ou influence incorrects');
    for(const [k,i] of c.chaine.entries()){
      const b=os[i],parent=c.chaine[k-1];
      exiger(indice(i,os.length)&&!pilotes.has(i)&&!b.copier,'os inconnu ou piloté plusieurs fois');
      exiger(!k||b.parent===parent&&b.tete.every((x,j)=>Math.abs(x-os[parent].queue[j])<=1e-7),'chaîne non contiguë');
      pilotes.add(i);
    }
    piste(c.cibles,'p');
  }
  exiger(total<=4096&&temps.size<=601,'trop de clés ou d’instants par squelette');
  return total;
}

function pileCompatiblePeau(o){
  return !o.generateur&&o.pile.every(m=>['catmullClark','solidifier','torsion','courber','effiler'].includes(m?.type));
}
function verifierSquelette(o,json,profond){
  const r=o.squelette,n=o.base.pos.length/3;
  if(!r||!Array.isArray(r.os)||!pileCompatiblePeau(o))throw Error('Squelette incompatible avec cette pile ou un graphe actif.');
  const {indices,poids}=r;
  if(!(json?Array.isArray(indices)&&Array.isArray(poids):indices instanceof Uint8Array&&poids instanceof Float32Array)||
     indices.length!==4*n||poids.length!==4*n)throw Error('Quatre influences par sommet attendues.');
  if(!profond)return;
  verifierOs(r);
  for(let i=0;i<indices.length;i+=4){
    let somme=0;
    for(let k=i;k<i+4;k++){
      const index=indices[k],p=poids[k];
      if(!Number.isInteger(index)||index<0||index>=r.os.length||
         !Number.isFinite(p)||p<0||p>1||Math.fround(p)===0&&index!==0)
        throw Error('Indice ou poids de squelette invalide.');
      if(p)for(let j=i;j<k;j++)if(poids[j]&&indices[j]===index)throw Error('Influence répétée.');
      somme+=Math.fround(p);
    }
    if(Math.abs(somme-1)>1e-6)throw Error('Somme des poids différente de un.');
  }
}

// Matrice de la pose absolue composée avec la translation inverse de liaison.
function matricesOs(rig,poses){
  const sortie=new Float64Array(12*poses.length);
  for(const [i,{tete,monde:[x,y,z,w]}] of poses.entries()){
    const [a,b,c]=rig.os[i].tete;
    const lignes=[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w),
      2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w),
      2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)];
    for(let j=0;j<3;j++){
      const u=lignes[3*j],v=lignes[3*j+1],s=lignes[3*j+2];
      sortie.set([u,v,s,tete[j]-(u*a+v*b+s*c)],12*i+4*j);
    }
  }
  return sortie;
}

function poseOs(o,t){
  return evaluerOs(o.squelette,t,o.mouvement?evaluerCanaux(o,t).os:undefined);
}

function poserPeau(o,t,pose){
  const pos=o.formes?formesGalbe(o.base.pos,o.formes,evaluerCanaux(o,t).formes):o.base.pos;
  if(!o.squelette)return pos;
  return peauGalbe(pos,o.squelette,matricesOs(o.squelette,(pose??poseOs(o,t)).poses));
}

function mesurerPose(scene,req,champs){
  champs(req,['action','objet','temps','fin','cadence','maxMm','sommets'],'la mesure de pose');
  const {objet,temps=scene.vue?.t??0,fin=temps,cadence=30,maxMm,sommets=[]}=req;
  const source=scene.objets.find(x=>x.id===objet);
  const anime=source?.squelette&&modificateurAnime(source);
  const o=anime&&(anime.type!=='solidifier'||pileComposee(source,anime))?deformationInstantanee(source,anime,temps):
    source?.squelette&&source.pile.length?appliquerPileObjet(source):source,rig=o?.squelette;
  if(!rig)throw Error('Objet articulé introuvable.');
  if(!Number.isFinite(temps)||!Number.isFinite(fin)||temps<0||fin<temps||fin>10||
     !Number.isInteger(cadence)||cadence<1||cadence>30||maxMm!==undefined&&(!Number.isFinite(maxMm)||maxMm<0))
    throw Error('Intervalle, cadence ou seuil de pose invalide.');
  if(!Array.isArray(sommets)||sommets.length>256||!sommets.every(i=>Number.isInteger(i)&&i>=0&&3*i<o.base.pos.length))
    throw Error('Choisir jusqu’à 256 indices de sommets valides.');
  const n=Math.ceil((fin-temps)*cadence-1e-10),pose=poseOs(o,temps);
  let pire=temps,maximum=0;
  for(let j=0;j<=n;j++){
    const t=j===n?fin:temps+j/cadence;
    for(const e of (j?poseOs(o,t):pose).erreurs){
      if(!Number.isFinite(e.ecartMm))throw Error('Pose hors limites.');
      if(e.ecartMm>maximum){maximum=e.ecartMm;pire=t}
    }
  }
  if(maxMm!==undefined&&(!rig.ik.length||maximum>maxMm))
    throw Error(rig.ik.length?'Écart IK de '+maximum+' mm à '+pire+' s supérieur au seuil.':'Aucune cible IK à contrôler.');
  const pos=sommets.length?poserPeau(o,temps,pose):null;
  return {scene,rapport:{action:req.action,objet,temps,fin,echantillons:n+1,maxMm:maximum,pire,
    os:pose.poses.map((p,i)=>({nom:rig.os[i].nom,parent:rig.os[i].parent,...p})),ik:pose.erreurs,
    sommets:sommets.map(i=>({i,p:Array.from(pos.subarray(i*3,i*3+3)),
      indices:Array.from(rig.indices.subarray(i*4,i*4+4)),poids:Array.from(rig.poids.subarray(i*4,i*4+4))}))}};
}

function protegerLiaison(avant,apres){
  if(!(apres?.squelette||apres?.formes||apres?.matieres)||avant.base===apres.base)return;
  const a=avant.base,b=apres.base;
  if(a.pos.length!==b.pos.length||a.faces.length!==b.faces.length||
    a.faces!==b.faces&&a.faces.some((v,i)=>v!==b.faces[i]))
    throw Error(apres.matieres?'Retirer les matières de face avant de modifier la topologie.':'Délier le squelette et retirer les formes avant de modifier la topologie.');
}

function construireSquelette(o,e,champs,compter){
  const {action}=e,n=o.base.pos.length/3,ancien=o.squelette;
  const options=cles=>champs(e,['action','objet',...cles],action);
  const chaines=ik=>{
    if(!Array.isArray(ik)||ik.length>16)throw Error('Liste de 16 chaînes au plus attendue.');
    return ik.map(c=>({force:1,...c}));
  };
  if(action==='lier'?ancien:!ancien)throw Error(ancien?'Objet déjà lié.':'Aucun squelette lié.');
  let rig={...ancien},sommets=n;
  if(action==='delier'){
    options(['figer','temps']);
    const {figer=false,temps=0}=e;
    if(typeof figer!=='boolean'||!Number.isFinite(temps)||temps<0||temps>10||!figer&&e.temps!==undefined)
      throw Error('Figer une pose entre 0 et 10 s ou revenir au repos sans temps.');
    const {squelette,...objet}=o;
    if(figer&&o.formes)throw Error('Retirer les formes avant de figer la peau.');
    if(figer&&o.pile.some(m=>m.actif))throw Error('Appliquer la pile avant de figer la peau.');
    if(figer)objet.base={...o.base,pos:poserPeau(o,temps)};
    return {objet,rapport:{figer,...figer?{temps}:{}}};
  }
  if(action==='lier'||action==='enveloppes'){
    if(action==='lier'){
      options(['os','ik','exposant']);
      if(!pileCompatiblePeau(o))throw Error('Appliquer cette pile et détacher le graphe avant liaison.');
      const {os,ik=[],exposant=6}=e;
      if(!Array.isArray(os)||os.length>64)throw Error('Liste de 64 os au plus attendue.');
      rig={os:os.map(b=>({cles:[],...b})),ik:chaines(ik),exposant};
    }else{
      options(['rayons','exposant']);
      if(e.exposant!==undefined)rig.exposant=e.exposant;
      if(e.rayons!==undefined){
        if(!Array.isArray(e.rayons)||e.rayons.length!==rig.os.length)throw Error('Un rayon par os attendu.');
        rig.os=rig.os.map((b,i)=>({...b,rayon:e.rayons[i]}));
      }
    }
    verifierOs(rig);
    compter(Math.ceil(n*rig.os.length/4));
    Object.assign(rig,peauGalbe(o.base.pos,rig));
  }else if(action==='peser'){
    options(['indices','ids','zone','tous','selection','attendu','influences']);
    const inf=e.influences;
    if(!Array.isArray(inf)||inf.length<1||inf.length>4)throw Error('Une à quatre influences attendues.');
    const ids=new Set();
    let total=0;
    for(const v of inf){
      champs(v,['os','poids'],'une influence');
      if(!Number.isInteger(v.os)||!rig.os[v.os]||ids.has(v.os)||!(v.poids>0&&Number.isFinite(v.poids)))
        throw Error('Os distincts et poids strictement positifs attendus.');
      ids.add(v.os);total+=v.poids;
    }
    const poids=inf.map(v=>Math.fround(v.poids/total));
    if(poids.includes(0))throw Error('Poids trop disproportionnés.');
    const selection=indicesAttributs(o.base,'sommets',e);
    sommets=selection.length;
    rig.indices=rig.indices.slice();rig.poids=rig.poids.slice();
    for(const i of selection)for(let k=0;k<4;k++){
      rig.indices[4*i+k]=inf[k]?.os??0;
      rig.poids[4*i+k]=poids[k]??0;
    }
  }else if(action==='articuler'){
    options(['os','cles','limites','copier']);
    const i=e.os;
    if(!Number.isInteger(i)||!rig.os[i]||Object.keys(e).length<4)throw Error('Os et réglage attendus.');
    const b={...rig.os[i]};
    for(const k of ['cles','limites','copier'])if(Object.hasOwn(e,k)){
      if(e[k]===null&&k!=='cles')delete b[k];else b[k]=e[k];
    }
    rig.os=rig.os.slice();rig.os[i]=b;
  }else{
    options(['ik']);
    rig.ik=chaines(e.ik);
  }
  const objet={...o,squelette:rig};
  verifierSquelette(objet,false,true);
  return {objet,rapport:{os:rig.os.length,chaines:rig.ik.length,sommets,exposant:rig.exposant}};
}
