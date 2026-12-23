// Une forme par pose hors repos. Deux poses voisines se partagent le poids.
function animerFormes(o,formes,nom,duree,instants){
  const pistes=formes.map((_,k)=>({canal:'forme.'+k,
    cles:Array.from({length:formes.length+1},(_,i)=>({
      t:instants?instants[i]:i===formes.length?duree:i*duree/formes.length,v:i===k+1?1:0,mode:'lineaire'
    }))}));
  const anime={...o,formes,mouvement:{actions:[{nom,duree,pistes}],bandes:[{action:nom,debut:0,duree}],pilotes:[]}};
  verifierFormes(anime,false,true);verifierMouvement(anime);
  return anime;
}

// Les décalages suivent la base au repos, avant la déformation par les os.
function verifierFormes(o,json,profond){
  const n=o.base.pos.length/3, noms=new Set();
  if(!Array.isArray(o.formes)||!o.formes.length||o.formes.length>8||o.pile.length||o.generateur)
    throw Error('Une à huit formes sur une pièce sans pile ni graphe attendues.');
  let entrees=0;
  for(const f of o.formes){
    if(!f||Object.keys(f).some(k=>!['nom','indices','delta','poids'].includes(k))||
       typeof f.nom!=='string'||!f.nom.trim()||f.nom.length>64||noms.has(f.nom)||
       !Number.isFinite(f.poids)||f.poids<0||f.poids>1)
      throw Error('Nom unique et poids de forme entre 0 et 1 attendus.');
    noms.add(f.nom);
    const {indices,delta}=f;
    if(!(json?Array.isArray(indices)&&Array.isArray(delta):indices instanceof Uint32Array&&delta instanceof Float64Array)||
       !indices.length||indices.length>n||delta.length!==3*indices.length)
      throw Error('Une position relative XYZ par sommet de la forme attendue.');
    entrees+=indices.length;
    if(profond){
      const vus=new Uint8Array(n);
      for(const i of indices){
        if(!Number.isInteger(i)||i<0||i>=n||vus[i])throw Error('Indice de forme répété ou hors limites.');
        vus[i]=1;
      }
      if(!delta.every(v=>Number.isFinite(v)&&Math.abs(v)<=1e6))throw Error('Décalage de forme incorrect.');
    }
  }
  return entrees;
}

function construireMouvement(o,e,champs,compter){
  const options=cles=>champs(e,['action','objet',...cles],e.action);
  const objet={...o},rapport={};
  if(e.action==='mixer'){
    options(['actions','bandes','pilotes']);
    const {actions=[],bandes=[],pilotes=[]}=e;
    if(!Object.hasOwn(e,'actions')&&!Object.hasOwn(e,'pilotes'))throw Error('Actions ou pilotes attendus.');
    objet.mouvement={actions,bandes,pilotes};
    verifierMouvement(objet);
    const temps=instantsMouvement(objet);
    compter(temps.length*(1+bandes.length+pilotes.length));
    Object.assign(rapport,{actions:actions.length,bandes:bandes.length,pilotes:pilotes.length,echantillons:temps.length});
  }else if(e.action==='retirerMouvement'){
    options([]);
    if(!o.mouvement)throw Error('Aucun mixage sur cet objet.');
    delete objet.mouvement;
  }else{
    const formes=o.formes?.slice()||[];
    let i=formes.findIndex(f=>f.nom===e.nom);
    if(e.action==='forme'){
      options(['nom','indices','ids','zone','tous','selection','attendu','delta','deltas','poids','fondu','influence']);
      if(i!==-1||formes.length>=8)throw Error('Nom de forme déjà pris ou limite de huit formes atteinte.');
      const indices=indicesAttributs(o.base,'sommets',e);
      const vec=v=>Array.isArray(v)&&v.length===3&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e6);
      if(Object.hasOwn(e,'delta')===Object.hasOwn(e,'deltas')||
         !(e.delta!==undefined?vec(e.delta):Array.isArray(e.deltas)&&e.deltas.length===indices.length&&e.deltas.every(vec)))
        throw Error('Indiquer un delta XYZ ou une liste deltas de même longueur que la sélection.');
      compter(indices.length);
      const delta=new Float64Array(indices.length*3);
      if(e.fondu!==undefined&&(!e.zone||!Number.isFinite(e.fondu)||e.fondu<=0||e.fondu>1e6))
        throw Error('Fondu positif en mm sur une zone attendu.');
      const influence=e.influence===undefined?null:champAttribut(o.base,e.influence,'sommets');
      if(influence&&(influence.type!=='nombre'||!influence.valeurs.every(v=>v>=0&&v<=1)))
        throw Error('Influence numérique par sommet entre 0 et 1 attendue.');
      for(let k=0;k<indices.length;k++){
        let poids=influence?influence.valeurs[indices[k]]:1;
        if(e.fondu!==undefined){
          let distance=e.fondu;
          for(let j=0;j<3;j++){
            const p=o.base.pos[3*indices[k]+j];
            distance=Math.min(distance,p-e.zone.min[j],e.zone.max[j]-p);
          }
          const u=distance/e.fondu;
          poids*=u*u*(3-2*u);
        }
        if(poids===0)continue; // Le projet JSON relit -0 comme +0. Garder les mêmes octets dans le GLB.
        const d=e.delta||e.deltas[k];
        for(let j=0;j<3;j++)delta[3*k+j]=poids*d[j];
      }
      const {poids=0}=e;
      i=formes.push({nom:e.nom,indices:Uint32Array.from(indices),delta,poids})-1;
    }else{
      if(i<0)throw Error('Forme introuvable.');
      if(e.action==='poidsForme'){
        options(['nom','poids']);
        formes[i]={...formes[i],poids:e.poids};
      }else{
        options(['nom']);
        if(o.mouvement)throw Error('Retirer le mixage avant de renuméroter les formes.');
        formes.splice(i,1);
      }
    }
    rapport.forme=i;
    if(formes.length){
      objet.formes=formes;
      verifierFormes(objet,false,true);
    }else delete objet.formes;
    if(e.action!=='retirerForme')rapport.sommets=formes[i].indices.length;
  }
  return {objet,rapport};
}

// Vérifier les points réellement rendus, y compris les poses des parents.
function mesurerMouvement(scene,q,champs){
  champs(q,['action','objet','temps','fin','cadence','maxPasMm','maxRetourMm','sommets'],'la mesure du mouvement');
  const {objet,temps=scene.vue?.t??0,fin=temps,cadence=30,maxPasMm,maxRetourMm,sommets=[]}=q;
  const o=scene.objets.find(x=>x.id===objet);
  if(!o?.visible)throw Error('Objet visible attendu.');
  if(!Number.isFinite(temps)||!Number.isFinite(fin)||temps<0||fin<temps||fin>10||
     !Number.isInteger(cadence)||cadence<1||cadence>30||
     [maxPasMm,maxRetourMm].some(x=>x!==undefined&&(!Number.isFinite(x)||x<0||temps===fin)))
    throw Error('Intervalle, cadence ou seuil de mouvement incorrect.');
  const n=fin===temps?0:Math.max(1,Math.ceil((fin-temps)*cadence-1e-10)),cache=new Map();
  let origine,avant,pose,pasMm=0,retourMm=0,pire=temps;
  for(let k=0;k<=n;k++){
    const t=k===n?fin:temps+k/cadence;
    const {pos}=evaluerScene(scene,t,0,cache).find(m=>m.id===objet);
    if(!k){
      const taille=[...cache.values()].reduce((s,{mesh})=>s+(mesh.pos.length+mesh.faces.length)/3,0);
      if(taille*(n+1)>8e6)throw Error('Réduire la cadence ou la durée de la mesure.');
      if(!Array.isArray(sommets)||sommets.length>256||!sommets.every(i=>Number.isInteger(i)&&i>=0&&3*i<pos.length))
        throw Error('Choisir jusqu’à 256 indices de sommets valides.');
      origine=pos;pose=cache.get(o.id).pose;
    }else{
      const ecart=(v,j)=>Math.hypot(pos[j]-v[j],pos[j+1]-v[j+1],pos[j+2]-v[j+2]);
      for(let i=0;i<pos.length;i+=3){
        const d=ecart(avant,i);
        if(d>pasMm){pasMm=d;pire=t}
        if(k===n)retourMm=Math.max(retourMm,ecart(origine,i));
      }
    }
    avant=pos;
  }
  if(pasMm>maxPasMm||retourMm>maxRetourMm)
    throw Error('Mouvement hors seuil — pas '+pasMm+' mm, retour '+retourMm+' mm.');
  const canaux=evaluerCanaux(o,temps);
  if(o.pilotes||o.attache)Object.assign(canaux,pose);
  return {scene,rapport:{action:q.action,objet,temps,fin,echantillons:n+1,pasMm,pire,retourMm,
    canaux,sommets:sommets.map(i=>({i,p:Array.from(origine.subarray(i*3,i*3+3))}))}};
}
