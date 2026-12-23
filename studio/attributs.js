// Les identifiants sont locaux à l'objet et au domaine. Un indice ne vaut que pour la base courante.
function taillesAttributs(base){
  return {sommets:base.pos.length/3,aretes:topologieElements(base).aretes.length/2,
    faces:base.faces.length/3,coins:base.faces.length};
}

function creerAttributs(base,debut=1){
  const tailles=taillesAttributs(base),a={};
  const prochain=debut+Math.max(...Object.values(tailles));
  if(prochain>1e9)throw Error('Limite d’identifiants atteinte.');
  for(const [mode,n] of Object.entries(tailles))a[mode]=Uint32Array.from({length:n},(_,i)=>i+debut);
  return {...a,prochain,champs:[]};
}

function nomAttribut(n){
  if(typeof n!=='string'||!n.length||n.length>64||n!==n.trim()||/[\x00-\x1f\x7f]/.test(n))
    throw Error('Nom d’attribut invalide (1 à 64 caractères).');
  return n;
}

function tableauxAttributs(a){
  return [a.sommets,a.aretes,a.faces,a.coins,...a.champs.map(c=>c.valeurs)];
}

function verifierAttributs(base,json,profond){
  const a=base.attributs;
  const ok=b=>{if(!b)throw Error('Attributs de maillage invalides.')};
  const exact=(o,noms)=>ok(o&&Object.keys(o).length===noms.length&&noms.every(k=>Object.hasOwn(o,k)));
  const modes=['sommets','aretes','faces','coins'];
  exact(a,[...modes,'prochain','champs']);
  ok(Number.isInteger(a.prochain)&&a.prochain>=2&&a.prochain<=1e9&&Array.isArray(a.champs)&&a.champs.length<=32);
  const tailles=profond?taillesAttributs(base):{sommets:base.pos.length/3,faces:base.faces.length/3,coins:base.faces.length};
  let octets=0;
  for(const mode of modes){
    const t=a[mode];
    ok(json?Array.isArray(t):t instanceof Uint32Array);
    ok(t.length===(tailles[mode]??t.length)&&t.length<=600000);
    if(profond)ok(t.every(x=>Number.isInteger(x)&&x>0&&x<a.prochain)&&new Set(t).size===t.length);
    octets+=4*t.length;
  }
  const noms=new Set();
  for(const c of a.champs){
    exact(c,['nom','mode','type','valeurs']);
    ok(!noms.has(nomAttribut(c.nom))&&modes.includes(c.mode)&&['selection','nombre','vecteur'].includes(c.type));
    noms.add(c.nom);
    const choix=c.type==='selection',v=c.valeurs;
    ok(json?Array.isArray(v):v instanceof (choix?Uint8Array:Float64Array));
    ok(v.length===a[c.mode].length*(c.type==='vecteur'?3:1));
    if(profond)ok(v.every(x=>choix?x===0||x===1:Number.isFinite(x)&&Math.abs(x)<=1e9));
    octets+=v.length*(choix?1:8);
  }
  return octets;
}

function lireAttributs(a){
  for(const mode of ['sommets','aretes','faces','coins'])a[mode]=new Uint32Array(a[mode]);
  for(const c of a.champs)c.valeurs=c.type==='selection'?new Uint8Array(c.valeurs):new Float64Array(c.valeurs);
  return a;
}

const prefixeCarteUV='UV:';

function estCarteNommeeUV(c){
  if(c.mode!=='coins'||c.type!=='vecteur'||!c.nom.startsWith(prefixeCarteUV))return false;
  const nom=c.nom.slice(prefixeCarteUV.length);
  return !!nom.length&&nom===nom.trim();
}

function cartesNommeesUV(base){
  return (base.attributs?.champs??[]).filter(estCarteNommeeUV).map(c=>c.nom.slice(prefixeCarteUV.length)).sort();
}

function champAttribut(base,nom,mode){
  const c=base.attributs?.champs.find(c=>c.nom===nom);
  if(!c||c.mode!==mode)throw Error('Attribut absent ou de domaine différent.');
  return c;
}

function bilanAttributs(base){
  return base.attributs.champs.map(({nom,mode,type,valeurs})=>({nom,mode,type,
    ...(type==='selection'?{selection:valeurs.reduce((n,x)=>n+x,0)}:{})}));
}

function valeurAttribut(c,i){
  return c.type==='vecteur'?Array.from(c.valeurs.subarray(3*i,3*i+3)):
    c.type==='selection'?!!c.valeurs[i]:c.valeurs[i];
}

function indicesAttributs(base,mode,req){
  if(!['sommets','faces','aretes','coins'].includes(mode))throw Error('Domaine d’attribut invalide.');
  const cles=['indices','ids','zone','tous','selection'].filter(k=>Object.hasOwn(req,k));
  if(cles.length!==1)throw Error('Préciser une seule source parmi indices, ids, zone, tous ou selection.');
  const a=base.attributs,n=a?.[mode].length??taillesAttributs(base)[mode];
  const liste=(v)=>{if(!Array.isArray(v)||v.length>n||new Set(v).size!==v.length)throw Error('Liste trop longue ou référence répétée.');return v};
  let indices=[];
  switch(cles[0]){
    case 'indices':
      indices=liste(req.indices);
      for(const i of indices)if(!Number.isInteger(i)||i<0||i>=n)throw Error('Indice hors limites.');
      break;
    case 'ids':{
      if(!a)throw Error('Aucun identifiant persistant sur cette base.');
      const ids=liste(req.ids),index=new Map();
      a[mode].forEach((id,i)=>index.set(id,i));
      indices=ids.map(id=>{
        if(!index.has(id))throw Error('Identifiant absent ou périmé.');
        return index.get(id);
      });
      break;
    }
    case 'selection':{
      const c=champAttribut(base,req.selection,mode);
      if(c.type!=='selection')throw Error('Sélection nommée attendue.');
      c.valeurs.forEach((v,i)=>{if(v)indices.push(i)});
      break;
    }
    case 'tous':
      if(req.tous!==true)throw Error('tous doit valoir true.');
      for(let i=0;i<n;i++)indices.push(i);
      break;
    case 'zone':{
      const z=req.zone;
      if(!z||Object.keys(z).length!==2||![z.min,z.max].every(v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite))||
         z.min.some((x,i)=>x>z.max[i]))throw Error('Zone invalide.');
      const dedans=i=>z.min.every((x,k)=>x<=base.pos[3*i+k]&&base.pos[3*i+k]<=z.max[k]);
      const e=mode==='aretes'?topologieElements(base).aretes:null,f=base.faces;
      for(let i=0;i<n;i++)if(mode==='sommets'?dedans(i):mode==='coins'?dedans(f[i]):
        e?dedans(e[2*i])&&dedans(e[2*i+1]):dedans(f[3*i])&&dedans(f[3*i+1])&&dedans(f[3*i+2]))indices.push(i);
    }
  }
  if(!indices.length)throw Error('Sélection vide.');
  if(req.attendu!==undefined&&req.attendu!==indices.length)throw Error('Effectif de sélection inattendu.');
  return indices;
}

// Dans un lot, matérialiser le masque entier pour que les étapes suivantes le retrouvent par nom.
function selectionGeometrique(o,e,compter,champs){
  const {base}=o,{critere,remplacer=false}=e;
  const k=['angle','aire','composante','bord'].indexOf(critere);
  if(k<0||typeof remplacer!=='boolean')throw Error('Critère géométrique ou option remplacer invalide.');
  champs(e,['action','objet','nom','critere','attendu','remplacer','zone','selection',
    ...k<2?['min','max']:k===2?['face']:[]],'la sélection géométrique');
  const nom=nomAttribut(e.nom),mode=k===0||k===3?'aretes':'faces';
  const min=k<2?e.min:k===2?e.face:0,max=k<2?e.max:0;
  return enregistrerSelection(o,e,nom,mode,compter,(a,valeurs)=>{
    const filtre=e.zone!==undefined||e.selection!==undefined?
      indicesAttributs({...base,attributs:a},mode,{...e,attendu:undefined}):null;
    const masque=criteresRattle(base,k,min,max);
    if(masque.length!==valeurs.length)throw Error('Domaine de sélection incohérent.');
    if(filtre)for(const i of filtre)valeurs[i]=masque[i];
    else valeurs.set(masque);
    return {critere};
  });
}

function enregistrerSelection(o,{attendu,remplacer=false},nom,mode,compter,remplir){
  const {base}=o;
  const actuel=base.attributs?.champs.find(c=>c.nom===nom);
  if(actuel&&!remplacer)throw Error('Attribut déjà présent. Préciser remplacer.');
  if(actuel&&(actuel.mode!==mode||actuel.type!=='selection'))throw Error('Type ou domaine de sélection incompatible.');
  compter(base.pos.length/3+base.faces.length*3);
  const a=base.attributs??creerAttributs(base,o.prochainElement),n=a[mode].length;
  if(!actuel&&a.champs.length>=32)throw Error('32 attributs maximum par objet.');
  if(attendu!==undefined&&(!Number.isSafeInteger(attendu)||attendu<0||attendu>n))throw Error('Effectif attendu invalide.');
  const valeurs=new Uint8Array(n);
  const details=remplir(a,valeurs);
  let selection=0;
  const apercu=[];
  valeurs.forEach((v,i)=>{if(v){selection++;if(apercu.length<16)apercu.push(i)}});
  if(attendu!==undefined&&selection!==attendu)throw Error('Effectif de sélection inattendu ('+selection+').');
  const c={nom,mode,type:'selection',valeurs};
  const liste=actuel?a.champs.map(v=>v===actuel?c:v):[...a.champs,c];
  const objet={...o,base:{...base,attributs:{...a,champs:liste}}};
  delete objet.prochainElement;
  return {objet,rapport:{nom,mode,...details,selection,total:n,apercu,repere:'local-cible'}};
}

function modifierAttribut(base,q,debut){
  const {action,mode,type}=q;
  if(action==='effacerAttributs'){
    const {attributs,...reste}=base;
    if(!attributs)throw Error('Aucun attribut à effacer.');
    return reste;
  }
  const nom=nomAttribut(q.nom),a=base.attributs??creerAttributs(base,debut);
  const actuel=a.champs.find(c=>c.nom===nom);
  if(action==='retirerAttribut'){
    if(!actuel)throw Error('Attribut absent.');
    return {...base,attributs:{...a,champs:a.champs.filter(c=>c!==actuel)}};
  }
  if(!['selection','nombre','vecteur'].includes(type))throw Error('Type selection, nombre ou vecteur attendu.');
  if(actuel&&(actuel.mode!==mode||actuel.type!==type))throw Error('Nom déjà utilisé avec un autre type ou domaine.');
  if(!actuel&&a.champs.length>=32)throw Error('32 attributs maximum par objet.');
  const indices=indicesAttributs(base,mode,q),taille=type==='vecteur'?3:1;
  if((q.valeur===undefined)===(q.valeurs===undefined)||q.valeurs!==undefined&&
     (!Array.isArray(q.valeurs)||q.valeurs.length!==indices.length))throw Error('Fournir valeur ou une liste valeurs de même longueur que la sélection.');
  const valeurs=actuel?actuel.valeurs.slice():type==='selection'?new Uint8Array(a[mode].length):new Float64Array(taille*a[mode].length);
  const nombre=x=>Number.isFinite(x)&&Math.abs(x)<=1e9;
  for(let j=0;j<indices.length;j++){
    const i=indices[j],v=q.valeurs===undefined?q.valeur:q.valeurs[j];
    if(type==='selection'?typeof v!=='boolean':taille===3?!(Array.isArray(v)&&v.length===3&&v.every(nombre)):!nombre(v))
      throw Error('Valeur d’attribut invalide.');
    if(taille===3)valeurs.set(v,3*i);else valeurs[i]=v;
  }
  const champ={nom,mode,type,valeurs};
  const champs=actuel?a.champs.map(c=>c===actuel?champ:c):[...a.champs,champ];
  return {...base,attributs:{...a,champs}};
}

function transformerSelection(base,q){
  const {mode,pivot=[0,0,0],echelle=[1,1,1],rotation=[0,0,0],delta=[0,0,0]}=q;
  if(![pivot,echelle,rotation,delta].every(v=>Array.isArray(v)&&v.length===3&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e6))||
     echelle.some(x=>x<=0))throw Error('Transformation locale invalide.');
  const indices=indicesAttributs(base,mode,q);
  const poids=new Float64Array(base.pos.length/3);
  const c=q.poids===undefined?null:champAttribut(base,q.poids,'sommets');
  if(c&&c.type!=='nombre')throw Error('Poids numériques par sommet attendus.');
  const e=mode==='aretes'?topologieElements(base).aretes:null;
  const marquer=i=>{poids[i]=c?c.valeurs[i]:1};
  for(const i of indices){
    if(mode==='sommets')marquer(i);
    else if(mode==='coins')marquer(base.faces[i]);
    else if(e){marquer(e[2*i]);marquer(e[2*i+1])}
    else for(let j=3*i;j<3*i+3;j++)marquer(base.faces[j]);
  }
  const pos=transformerPoints(base.pos,poids,pivot,echelle,rotation,delta);
  if(!pos.some((x,i)=>x!==base.pos[i]))throw Error('Transformation sans effet.');
  const f=base.faces;
  for(let j=0;j<f.length;j+=3)if(poids[f[j]]||poids[f[j+1]]||poids[f[j+2]])
    verifierTriangleElements(pos,f[j],f[j+1],f[j+2]);
  return {...base,pos};
}
