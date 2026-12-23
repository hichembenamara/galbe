// Coordonnées monde en mm, focales en mm, angles en degrés et couleurs sRGB.
function verifierPlateau(p){
  const exiger=(b,msg)=>{if(!b)throw Error('Plateau invalide — '+msg+'.')};
  const champs=(o,n)=>exiger(o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>n.includes(k)),'champ inconnu ou objet absent');
  const borne=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b;
  const point=v=>Array.isArray(v)&&v.length===3&&v.every(x=>borne(x,-1e6,1e6));
  const noms=new Set();
  function source(o,orientee){
    exiger(typeof o.nom==='string'&&o.nom.trim()&&o.nom.length<=80&&!noms.has(o.nom),'nom absent ou répété');
    noms.add(o.nom);
    exiger(point(o.position)&&(!orientee||point(o.cible)&&Math.hypot(...o.cible.map((x,i)=>x-o.position[i]))>1e-6),'position ou cible');
  }
  function couleur(o,max){
    exiger(point(o.rgb)&&o.rgb.every(x=>Number.isInteger(x)&&borne(x,0,255))&&borne(o.intensite,0,max),'couleur ou intensité');
  }
  champs(p,['camera','lumieres','environnement']);
  const {camera:c,lumieres:l,environnement:e}=p;
  if(c!==undefined){
    champs(c,['nom','position','cible','focale','capteur','roulis','cles']);
    source(c,true);
    exiger(borne(c.focale,1,2000)&&borne(c.capteur,1,200)&&borne(c.roulis,-360,360),'objectif ou roulis');
    if(Object.hasOwn(c,'cles')){
      exiger(Array.isArray(c.cles)&&c.cles.length>=2&&c.cles.length<=128,'de 2 à 128 clés de caméra');
      const xyz=v=>point(v)&&[0,1,2].every(i=>Number.isFinite(v[i]));
      let precedent,instant=-1;
      for(const k of c.cles){
        champs(k,['t','position','cible','roulis']);
        exiger(borne(k.t,0,10)&&k.t>instant&&xyz(k.position)&&xyz(k.cible)&&borne(k.roulis,-360,360),'temps, position, cible ou roulis de clé');
        const axe=k.position.map((v,i)=>v-k.cible[i]);
        exiger(Math.hypot(...axe)>1e-6,'axe de caméra nul sur une clé');
        if(precedent){
          // Distance du segment des axes à l’origine. Une collision peut tomber entre deux images.
          function minimum(a,b){
            const d=b.map((v,i)=>v-a[i]),dd=d.reduce((s,v)=>s+v*v,0);
            const u=dd?Math.max(0,Math.min(1,-d.reduce((s,v,i)=>s+v*a[i],0)/dd)):0;
            return Math.hypot(...a.map((v,i)=>v+u*d[i]));
          }
          exiger(minimum(precedent,axe)>1e-6,'position et cible confondues entre deux clés');
          const h=axe.slice(0,2),hp=precedent.slice(0,2);
          const pole=h.every(v=>v===0)&&hp.every(v=>v===0);
          exiger(pole||minimum(hp,h)>1e-8*Math.max(Math.hypot(...axe),Math.hypot(...precedent)),
            'passage par le pôle du repère de caméra entre deux clés');
        }
        precedent=axe;instant=k.t;
      }
    }
  }
  if(l!==undefined){
    exiger(Array.isArray(l)&&l.length<=8,'huit lumières au maximum');
    for(const a of l){
      exiger(['soleil','point','spot'].includes(a?.type),'type de lumière');
      const spot=a.type==='spot';
      champs(a,['nom','type','position','rgb','intensite',a.type==='soleil'?'angle':'rayon',...a.type==='point'?[]:['cible'],...spot?['interieur','exterieur']:[]]);
      source(a,a.type!=='point');couleur(a,1e7);
      if(a.angle!==undefined)exiger(borne(a.angle,0,45),'demi-angle du soleil, de 0 à 45 degrés');
      if(a.rayon!==undefined)exiger(borne(a.rayon,0,1e6),'rayon de la source, de 0 à 1 000 000 mm');
      if(spot)exiger(borne(a.interieur,0,90)&&borne(a.exterieur,0,90)&&a.exterieur-a.interieur>=.001,'cônes du spot');
    }
  }
  if(e!==undefined){
    champs(e,['rgb','intensite','sol','hdr','rotation']);couleur(e,10);
    if(e.rotation!==undefined)exiger(e.hdr!==undefined&&borne(e.rotation,-360,360),'rotation HDR en degrés');
    if(e.hdr!==undefined)lirePanorama(e);
    exiger(typeof e.sol==='boolean','sol');
  }
  exiger(c||l?.length||e,'plateau vide');
}

function verifierMatiere(m){
  if(typeof m?.nom!=='string'||!m.nom.trim()||m.nom.length>80||Object.keys(m).some(k=>!['nom','rgb','metal','rough','opacite','emission'].includes(k))||
     !Array.isArray(m.rgb)||m.rgb.length!==3||m.rgb.some(x=>!Number.isInteger(x)||x<0||x>255)||
     !Number.isFinite(m.metal)||m.metal<0||m.metal>1||!Number.isFinite(m.rough)||m.rough<.05||m.rough>1||
     m.emission!==undefined&&(!Array.isArray(m.emission)||m.emission.length!==3||![0,1,2].every(k=>Number.isFinite(m.emission[k])&&m.emission[k]>=0&&m.emission[k]<=64))||
     m.opacite!==undefined&&(!Number.isFinite(m.opacite)||m.opacite<0||m.opacite>1))
    throw Error('Matière de face invalide.');
}

function verifierMatieres(o,json,profond){
  const {matieres:m,affectation:a}=o;
  if(!Array.isArray(m)||!m.length||m.length>16||!(json?Array.isArray(a):a instanceof Uint8Array)||a.length!==o.base.faces.length/3)
    throw Error('Une à seize matières et un indice par triangle sont requis.');
  if(o.pile.some(p=>p?.actif&&['miroir','reseau','subdiviser'].includes(p.type)))
    throw Error('Retirer les matières de face avant de multiplier les triangles.');
  if(!profond)return;
  m.forEach(verifierMatiere);
  if(new Set(m.map(x=>x.nom)).size!==m.length||a.some(i=>!Number.isInteger(i)||i<0||i>m.length))
    throw Error('Nom de matière répété ou indice hors palette.');
}

function affecterMatiere(o,{faces,matiere:m}){
  const objet={...o},n=o.base.faces.length/3;
  if(faces===undefined&&m===null){
    delete objet.matieres;delete objet.affectation;
    return {objet,rapport:{faces:n,matieres:0}};
  }
  if(!Array.isArray(faces)||!faces.length||faces.length>n||faces.some(i=>!Number.isInteger(i)||i<0||i>=n)||new Set(faces).size!==faces.length)
    throw Error('Liste de triangles vide, invalide ou répétée.');
  const palette=(o.matieres||[]).slice(),a=o.affectation?.slice()||new Uint8Array(n);
  let slot=0;
  if(m!==null){
    if(typeof m==='string'){
      slot=1+palette.findIndex(x=>x.nom===m);
      if(!slot)throw Error('Matière inconnue.');
    }else{
      verifierMatiere(m);
      if(palette.some(x=>x.nom===m.nom))throw Error('Nom déjà utilisé. Indiquer son nom seul pour réutiliser cette matière.');
      slot=palette.push({...m,rgb:m.rgb.slice()});
    }
  }
  for(const i of faces)a[i]=slot;
  // Retirer les emplacements inutilisés sans changer l'ordre des autres.
  const utilises=new Set(a),rang=[0],matieres=[];
  palette.forEach((v,i)=>{if(utilises.has(i+1))rang[i+1]=matieres.push(v)});
  if(matieres.length>16)throw Error('Au plus seize matières de face par objet.');
  if(matieres.length){
    objet.matieres=matieres;
    objet.affectation=a.map(i=>rang[i]);
  }else{delete objet.matieres;delete objet.affectation}
  return {objet,rapport:{faces:faces.length,matieres:matieres.length,indice:rang[slot]}};
}
