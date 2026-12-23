// Les objets et leurs bases suivent la convention immuable de l’historique de scène.
function empreinteDonneesActif(valeur,memo){
  const sha=()=>require('node:crypto').createHash('sha256');
  // JSON efface -0 et omet les propriétés undefined. Les vues numériques restent bornées par bloc.
  function canonique(_,v){
    if(ArrayBuffer.isView(v)){
      if(!memo.has(v)){
        const h=sha();
        if(v instanceof Uint8Array)h.update(v);
        else for(let i=0;i<v.length;i+=4096)h.update(JSON.stringify(Array.from(v.subarray(i,i+4096))));
        memo.set(v,h.digest('hex'));
      }
      return {$tableau:memo.get(v)};
    }
    if(v&&typeof v==='object'&&!Array.isArray(v))
      return Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]]));
    return v;
  }
  return sha().update(JSON.stringify(valeur,canonique)).digest('hex');
}

function etatLocalActif(objets,actif,memo=new Map()){
  const ids=new Set(actif.liens.map(l=>l.objet)),bases=new Map(),locaux=[];
  for(const o of objets)if(ids.has(o.id)){
    if(!bases.has(o.base))bases.set(o.base,bases.size);
    locaux.push({...o,base:bases.get(o.base)});
  }
  const {id,source,empreinte,version,liens}=actif;
  return empreinteDonneesActif([id,source,empreinte,version,liens,[...bases.keys()],locaux],memo);
}

function appliquerActif(scene,q,source){
  const action=q?.action;
  const actions={
    lierActif:['source','empreinte'],actualiserActif:['actif','precedente','empreinte'],
    varierActif:['actif','objet','reglages'],detacherActif:['actif'],listerActifs:[]
  };
  if(typeof action!=='string'||!Object.hasOwn(actions,action)||!Object.hasOwn(q,'action')||
    Object.keys(q).length!==actions[action].length+1||!actions[action].every(k=>Object.hasOwn(q,k)))
    throw Error('Action ou champ d’actif invalide.');
  const identifiant=i=>Number.isSafeInteger(i)&&i>=1&&i<=1e9;
  for(const k of ['actif','objet'])if(Object.hasOwn(q,k)&&!identifiant(q[k]))throw Error('Identifiant d’actif ou d’objet invalide.');
  for(const k of ['empreinte','precedente'])if(Object.hasOwn(q,k)&&(typeof q[k]!=='string'||!/^[a-f0-9]{64}$/.test(q[k])))
    throw Error('Empreinte SHA-256 invalide.');
  const actifs=scene.actifs??[],memo=new Map();
  const modifie=a=>etatLocalActif(scene.objets,a,memo)!==a.etat;
  if(action==='listerActifs')return {scene,rapport:{action,actifs:actifs.map(a=>({...a,modifie:modifie(a)}))}};

  let actif=actifs.find(a=>a.id===q.actif);
  if(action!=='lierActif'&&!actif)throw Error('Actif local introuvable.');
  if(action==='actualiserActif'&&actif.empreinte!==q.precedente)throw Error('Empreinte précédente différente de la révision liée.');
  if(actif&&action!=='detacherActif'&&modifie(actif))throw Error('Actif modifié localement. Le détacher pour conserver les retouches.');
  const locaux=new Map(scene.objets.map(o=>[o.id,o]));
  let objets=scene.objets,prochainObjet=scene.prochainObjet??Math.max(0,...locaux.keys())+1;
  let selection=scene.actif;
  function verifierPose(o,cles){
    if(cles.some(k=>['p','r','s'].includes(k))&&(o.parent||o.cles.length||o.mouvement||o.pilotes||
      o.squelette?.os.some(b=>b.cles.length)||o.squelette?.ik.some(c=>c.cibles.length>1)))
      throw Error('La transformation propre exige une racine non animée.');
  }
  if(action==='varierActif'){
    const lien=actif.liens.find(l=>l.objet===q.objet);
    if(!lien)throw Error('Cet objet ne fait pas partie de l’actif.');
    const reglages=q.reglages;
    if(!reglages||typeof reglages!=='object'||Array.isArray(reglages))throw Error('Réglages propres invalides.');
    const cles=Object.keys(reglages);
    if(!cles.length||cles.some(k=>!champsSurchargeActif.includes(k)||reglages[k]===undefined))
      throw Error('Champ de variante inconnu ou vide.');
    const o=locaux.get(q.objet);
    verifierPose(o,cles);
    objets=objets.map(x=>x===o?{...o,...reglages}:x);
    actif={...actif,liens:actif.liens.map(l=>l===lien?{...l,propres:[...new Set([...l.propres,...cles])].sort()}:l)};
  }
  if(action==='lierActif'||action==='actualiserActif'){
    const nom=actif?.source??q.source;
    if(!source||source.nom!==nom||source.empreinte!==q.empreinte)throw Error('Source ou empreinte différente de la révision demandée.');
    const s=source.scene,glb=/\.glb$/i.test(nom);
    if(!s?.objets?.length||s.actifs?.length)throw Error('Source vide ou actifs imbriqués.');
    if(s.objets.some(o=>o.attache))throw Error('Cuire ou détacher les attaches de face avant de lier cet actif.');
    verifierScene(s,false,true);
    if(actif&&(glb||actif.version<8||s.galbeScene<8))throw Error('Actualisation réservée aux sources .galbescene V8 ou supérieure.');
    if(!actif&&(objets.length+s.objets.length>64||prochainObjet+s.objets.length>1e9+1))
      throw Error('Limite d’objets ou d’identifiants de scène dépassée.');
    const liens=actif?.liens??s.objets.map(o=>({origine:o.id,objet:prochainObjet++,propres:[]}));
    const origines=new Map(liens.map(l=>[l.origine,l]));
    if(s.objets.length!==liens.length||s.objets.some(o=>!origines.has(o.id)))
      throw Error('Les identifiants de la source ont changé. Détacher ou lier séparément la nouvelle révision.');

    // Une instance retouchée peut encore partager une base intacte avec la nouvelle insertion.
    const ressources=new Map(),dejaPartagees=new Set(),empreintes=new Map();
    function empreinte(v){
      if(!empreintes.has(v))empreintes.set(v,empreinteDonneesActif(v,memo));
      return empreintes.get(v);
    }
    const temoins=actifs.filter(a=>a.source===nom&&a.empreinte===q.empreinte)
      .map(a=>new Map(a.liens.map(l=>[l.origine,locaux.get(l.objet)])));
    function partager(orig,k){
      const v=orig[k];
      if(!ressources.has(v)){
        let partage=v;
        for(const temoin of temoins){
          const autre=temoin.get(orig.id)?.[k];
          if(autre&&!dejaPartagees.has(autre)&&(autre===v||empreinte(autre)===empreinte(v))){
            partage=autre;break;
          }
        }
        ressources.set(v,partage);dejaPartagees.add(partage);
      }
      return ressources.get(v);
    }
    const ajouts=s.objets.map(o=>{
      const lien=origines.get(o.id),nouveau={...o,id:lien.objet,parent:o.parent?origines.get(o.parent).objet:0};
      if(o.pilotes)nouveau.pilotes=o.pilotes.map(p=>({...p,source:origines.get(p.source).objet}));
      if(o.generateur)nouveau.generateur={...o.generateur,ids:o.generateur.ids.map(id=>origines.get(id).objet)};
      for(const k of ['base','texture','carteRugosite','carteNormale','carteMetal','carteEmission'])if(o[k]!==undefined)nouveau[k]=partager(o,k);
      verifierPose(nouveau,lien.propres);
      for(const k of lien.propres)nouveau[k]=locaux.get(lien.objet)[k];
      return nouveau;
    });
    const remplacements=new Map(ajouts.map(o=>[o.id,o]));
    objets=actif?objets.map(o=>remplacements.get(o.id)??o):[...objets,...ajouts];
    actif={id:liens[0].objet,source:nom,empreinte:q.empreinte,version:glb?0:s.galbeScene,liens};
    if(action==='lierActif')selection=actif.id;
  }

  let suivants;
  if(action==='detacherActif')suivants=actifs.filter(a=>a.id!==actif.id);
  else{
    actif={...actif,etat:etatLocalActif(objets,actif,memo)};
    suivants=action==='lierActif'?[...actifs,actif]:actifs.map(a=>a.id===actif.id?actif:a);
  }
  const resultat={...scene,objets,actif:selection,prochainObjet};
  if(suivants.length)resultat.actifs=suivants;
  else delete resultat.actifs;
  resultat.galbeScene=versionScene(objets,prochainObjet,resultat.plateau,resultat.actifs);
  ecrireScene(resultat);
  evaluerScene(resultat,resultat.vue?.t??0);
  return {scene:resultat,rapport:{action,actif:actif.id,applique:true,liens:actif.liens,empreinte:actif.empreinte}};
}
