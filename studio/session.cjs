// Une transaction par ligne. Les chemins de travail sont fournis au démarrage.
const estConstruction=req=>req?.action==='construire'||req?.action==='simuler'&&req.operation==='construire';
const traiterOrdre=(s,req)=>estConstruction(req)?construireScene(s,req):commandeMaillage(s,req);
function erreurAgent(e){
  if(e.code==='EEXIST')return {erreur:'La sortie existe déjà.',diagnostic:{code:'SORTIE_EXISTANTE'}};
  if(e instanceof SyntaxError)return {erreur:'JSON invalide.',diagnostic:{code:'JSON_INVALIDE'}};
  return {erreur:e.message.slice(0,400),diagnostic:e.diagnostic??{code:'REFUS'}};
}

async function lireSourceAgent(fichier){
  if(/\.glb$/i.test(fichier))return lireGLB(lireOctets(fichier,96));
  if(!/\.(obj|stl|ply)$/i.test(fichier))return lireScene(lireDocument(fichier,48));
  const {base,source}=/\.ply$/i.test(fichier)?piecePLY(lireOctets(fichier,48)):
    {base:/\.obj$/i.test(fichier)?lireOBJ(lireDocument(fichier,96),true):lireSTL(lireOctets(fichier,64))};
  const nom=require('node:path').basename(fichier).slice(0,80);
  const objets=[{...objetScene(1,nom,base),...source}];
  const scene={galbeScene:versionScene(objets),actif:1,objets};
  if(scene.galbeScene>=8)scene.prochainObjet=2;
  verifierScene(scene);
  return scene;
}

function sauverAgent(scene,sortie,temps){
  const format=/\.(obj|stl|glb|ply)$/i.exec(sortie)?.[1].toLowerCase()??'galbescene';
  const instantane=['obj','stl','ply'].includes(format);
  if(!instantane&&temps!==undefined)throw Error('Seuls OBJ, STL et PLY acceptent un temps.');
  const data=instantane?exporterMaillage(scene,format,temps):format==='glb'?exporterSceneAnimee(scene):ecrireScene(scene);
  ecrireSortieAgent(sortie,data);
  return {format,octets:Buffer.byteLength(data),...(instantane?{temps:temps??scene.vue?.t??0}:{}),
    ...format==='ply'?{couleurs:'sRGB8',nonExportes:['objets distincts','animation','UV','textures','opacité','réglages de matière']}:{}};
}

function ecrireSortieAgent(sortie,data){
  const fd=fs.openSync(sortie,'wx',0o600);
  try{fs.writeFileSync(fd,data)}
  catch(e){fs.closeSync(fd);fs.unlinkSync(sortie);throw e}
  fs.closeSync(fd);
}

function exporterInstancesAgent(scene,req,sortie){
  if(!sortie||!/[.]glb$/i.test(sortie))throw Error('Une sortie GLB est requise pour les instances.');
  const {donnees,rapport}=instancierGLB(scene,req);
  ecrireSortieAgent(sortie,donnees);
  return rapport;
}

function serieAgent(scene,req,dossier){
  if(!dossier)throw Error('Préciser le dossier de série avec --dossier.');
  for(const nom of ['galbe-rendu.cjs','galbe-serie.cjs'])
    if(!fs.existsSync(require('node:path').join(__dirname,nom)))throw Error('Placer '+nom+' à côté du moteur.');
  return require('./galbe-serie.cjs')(scene,req,dossier);
}

async function sessionAgent(args){
  const fichier=args.length&&args[0]!=='--dossier'?args.shift():null;
  if(args.length&&(args.length!==2||args[0]!=='--dossier'||!args[1]))
    throw Error('Usage --session [source.galbescene|source.glb|source.obj|source.stl|source.ply] [--dossier destination]');
  const dossier=args[1]&&fs.realpathSync(args[1]);
  if(dossier&&!fs.statSync(dossier).isDirectory())throw Error('Dossier de sortie invalide.');
  const h=historiqueScene(fichier?await lireSourceAgent(fichier):undefined);
  let revision=0;
  const objet=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
  const mesures=['mesurer','mesurerPose','mesurerMouvement','mesurerCadrage','mesurerStereo','ecartSurface','mesurerVisibilite','mesurerContact','mesurerAncrage'];
  const valide=(nom,extension)=>typeof nom==='string'&&/^[a-zA-Z0-9_-]{1,100}\.[a-z0-9]+$/i.test(nom)&&
    !/^(con|prn|aux|nul|com\d|lpt\d)\./i.test(nom)&&extension.test(nom);
  async function chargerActif(nom,attendue){
    if(!dossier)throw Error('La lecture des actifs exige --dossier au lancement.');
    if(!nomSourceActif(nom))throw Error('Nom de source d’actif invalide.');
    const glb=/\.glb$/i.test(nom);
    let b;
    try{b=lireOctets(require('node:path').join(dossier,nom),glb?96:48,true)}
    catch(e){if(e.code)throw Error('Source locale indisponible — '+nom+'.');throw e}
    const empreinte=require('node:crypto').createHash('sha256').update(b).digest('hex');
    if(attendue!==undefined&&attendue!==empreinte)throw Error('Empreinte de source différente — '+nom+'.');
    const scene=glb?await lireGLB(b):lireScene(new TextDecoder('utf-8',{fatal:true}).decode(b));
    return {nom,empreinte,scene};
  }
  async function traiterActif(q){
    const simulation=q.action==='simuler';
    const {operation,...ordre}=q;
    if(simulation)ordre.action=operation;
    else if(operation!==undefined)throw Error('Champ operation réservé à la simulation.');
    let source=null;
    if(ordre.action==='lierActif'||ordre.action==='actualiserActif'){
      const ancien=ordre.action==='actualiserActif';
      const lien=ancien&&h.scene.actifs?.find(a=>a.id===ordre.actif);
      if(ancien&&(!lien||lien.empreinte!==ordre.precedente))
        throw Error('Actif absent ou empreinte précédente incorrecte.');
      if(typeof ordre.empreinte!=='string'||!/^[0-9a-f]{64}$/.test(ordre.empreinte))
        throw Error('Empreinte SHA-256 de la source requise.');
      source=await chargerActif(ancien?lien.source:ordre.source,ordre.empreinte);
    }
    const resultat=appliquerActif(h.scene,ordre,source);
    if(!simulation)return resultat;
    return {scene:h.scene,apercu:resultat.scene,rapport:{...resultat.rapport,action:'simuler',operation,applique:false}};
  }
  async function executer(enveloppe){
    const {requete:q,revision:base,controles=[]}=enveloppe;
    if(Object.keys(enveloppe).some(k=>!['requete','revision','id','controles'].includes(k))||
       !objet(q)||typeof q.action!=='string'||!Array.isArray(controles)||controles.length>8||
       controles.some(c=>!objet(c)||!mesures.includes(c.action)))throw Error('Requête ou contrôles invalides. Huit mesures maximum.');
    const {action}=q;
    const lecture=action==='suivreImages'&&q.nom===undefined||['etat','outils','contrat','inspecter','polygones','simuler','verifierMontage','echantillonnerRail','capturerPrise','decrireActif','listerActifs',...mesures,'selectionner'].includes(action);
    if((!lecture||base!==undefined)&&base!==revision)
      throw Object.assign(Error('Révision attendue : '+revision+'.'),{diagnostic:{code:'REVISION',attendue:revision}});
    if(controles.length&&!(action==='simuler'||!lecture&&!['annuler','retablir','exporter','exporterPolygones','rendre','composer','monter','suivreImages','serie','instancier'].includes(action)))
      throw Error('Les contrôles accompagnent une simulation ou une modification.');
    const champs=(...noms)=>{
      const k=Object.keys(q).find(k=>k!=='action'&&!noms.includes(k));
      if(k!==undefined)throw Object.assign(Error('Champ inattendu pour '+action+'.'),
        {diagnostic:{code:'CHAMP_INCONNU',champ:k.slice(0,80)}});
    };
    if(action==='etat'){
      champs();
      return {action,actif:h.scene.actif,objets:h.scene.objets.length,annuler:h.peutAnnuler,retablir:h.peutRetablir,export:dossier!==undefined};
    }
    if(action==='outils'){
      champs('filtre');
      if(q.filtre!==undefined&&(typeof q.filtre!=='string'||q.filtre.length>180))throw Error('Filtre invalide.');
      return {action,resultats:outilsGalbe(q.filtre)};
    }
    if(action==='contrat'){
      champs('operation');
      return contratAgent(q.operation);
    }
    if(action==='serie')return serieAgent(h.scene,q,dossier);
    if(action==='polygones')return polygonesAgent(h.scene,q);
    if(action==='exporterPolygones'){
      const {nom,...req}=q;
      if(!dossier||!valide(nom,/[.]obj$/i))throw Error('Nom OBJ et --dossier requis.');
      return {...polygonesAgent(h.scene,req,require('node:path').join(dossier,nom)),nom};
    }
    if(action==='instancier'){
      const {nom,...req}=q;
      if(!dossier||!valide(nom,/[.]glb$/i))throw Error('Nom GLB et --dossier requis.');
      return {...exporterInstancesAgent(h.scene,req,require('node:path').join(dossier,nom)),nom};
    }
    if(action==='suivreImages'){
      if(!fs.existsSync(require('node:path').join(__dirname,'galbe-rendu.cjs')))throw Error('Placer galbe-rendu.cjs à côté du moteur.');
      return require('./galbe-rendu.cjs').suivreImages(q,dossier,valide);
    }
    if(action==='decrireActif'){
      champs('source');
      const {nom,empreinte,scene}=await chargerActif(q.source);
      return {action,source:nom,empreinte,version:/\.glb$/i.test(nom)?0:scene.galbeScene,objets:scene.objets.length};
    }
    if(['exporter','rendre','composer','monter','verifierMontage'].includes(action)){
      if(!dossier)throw Error('La sortie exige --dossier au lancement.');
      if(action!=='exporter'&&!fs.existsSync(require('node:path').join(__dirname,'galbe-rendu.cjs')))throw Error('Placer galbe-rendu.cjs à côté de l’agent.');
      if(action==='monter'||action==='verifierMontage'){
        const essai=action==='verifierMontage';
        if(essai)champs('montage');
        else{
          champs('montage','nom');
          if(!valide(q.nom,/\.avi$/i))throw Error('Nom de sortie AVI invalide.');
        }
        const sortie=essai?null:require('node:path').join(dossier,q.nom);
        const film=require('./galbe-rendu.cjs').monterFilm(q.montage,dossier,sortie,h.scene,revision);
        return {...film,action,sortie:essai?null:q.nom};
      }
      const forme=action==='rendre'?/\.(a?png|galbepasses)$/i:action==='composer'?/\.(png|exr)$/i:/\.(galbescene|glb|obj|stl|ply)$/i;
      if(!valide(q.nom,forme))throw Error('Nom de sortie invalide.');
      const sortie=require('node:path').join(dossier,q.nom);
      if(action==='exporter'){
        champs('nom','temps');
        return {action,nom:q.nom,...sauverAgent(h.scene,sortie,q.temps)};
      }
      if(action==='composer'){
        const {action:_,source,nom,...options}=q;
        if(!valide(source,/\.galbepasses$/i))throw Error('Nom de passes invalide.');
        const image=require('./galbe-rendu.cjs').recomposer(require('node:path').join(dossier,source),sortie,options);
        return {...image,action,source,sortie:nom};
      }
      champs('nom','temps','largeur','echantillons','vue','debut','fin','fps','lineaire','ouverture','miseAuPoint','miseAuPointFin','obturateur','pasTemporels','entraxe','convergence');
      const args=['session','--sortie',sortie];
      for(const [k,v] of Object.entries(q))if(k!=='nom'&&k!=='action'){
        if(k==='lineaire'){
          if(v!==true)throw Error('Capture linéaire attendue avec lineaire:true.');
          args.push('--lineaire');
          continue;
        }
        if(k==='vue'?typeof v!=='string':!Number.isFinite(v))throw Error('Réglage de rendu invalide.');
        const option={pasTemporels:'pas-temporels',miseAuPoint:'mise-au-point',miseAuPointFin:'mise-au-point-fin'}[k]??k;
        args.push('--'+option,String(v));
      }
      const image=await require('./galbe-rendu.cjs')(args,h.scene,revision);
      return {...image,action,sortie:q.nom};
    }
    if(action==='annuler'||action==='retablir'){
      champs();
      if(!(action==='annuler'?h.peutAnnuler:h.peutRetablir))throw Error('Historique épuisé.');
      h[action]();revision++;
      return {action,applique:true,actif:h.scene.actif};
    }
    const actif=action==='listerActifs'||['lierActif','actualiserActif','varierActif','detacherActif']
      .includes(action==='simuler'?q.operation:action);
    const {scene,rapport,apercu}=actif?await traiterActif(q):traiterOrdre(h.scene,q);
    if(controles.length)rapport.controles=controles.map(c=>commandeMaillage(apercu??scene,c).rapport);
    if(rapport.applique){h.changer(scene);revision++;if(actif)rapport.annuler=h.peutAnnuler}
    return rapport;
  }

  // Borne en octets avant le décodage, même si le client n'envoie jamais de saut de ligne.
  const plafond=17*1024*1024,decoder=new TextDecoder('utf-8',{fatal:true});
  let ligne=Buffer.allocUnsafe(65536),taille=0,nombre=0,total=0;
  async function repondre(){
    let id=null,reponse;
    try{
      if(taille>plafond)throw Error('Ligne limitée à 17 Mio.');
      const e=JSON.parse(decoder.decode(ligne.subarray(0,taille)));
      if(!(Number.isSafeInteger(e?.id)||typeof e?.id==='string'&&e.id.length>0&&e.id.length<=128))
        throw Error('Identifiant id entier ou chaîne de 1 à 128 caractères attendu.');
      id=e.id;
      const rapport=await executer(e);
      reponse={id,revision,ok:true,rapport};
    }catch(e){reponse={id,revision,ok:false,...erreurAgent(e)}}
    taille=0;
    if(ligne.length>1024*1024)ligne=Buffer.allocUnsafe(65536);
    await new Promise((ok,ko)=>process.stdout.write(JSON.stringify(reponse)+'\n',e=>e?ko(e):ok()));
  }
  for await(const bloc of process.stdin){
    for(let i=0;i<bloc.length;){
      const j=bloc.indexOf(10,i),fin=j===-1?bloc.length:j;
      if((total+=fin-i)>256*1024*1024||nombre>=10000)throw Error('Session limitée à 10 000 lignes ou 256 Mio. Relancer avec la dernière sauvegarde.');
      const suite=taille+(fin-i);
      if(suite<=plafond){
        if(suite>ligne.length){
          const tampon=Buffer.allocUnsafe(Math.min(plafond,Math.max(suite,ligne.length*2)));
          ligne.copy(tampon,0,0,taille);ligne=tampon;
        }
        bloc.copy(ligne,taille,i,fin);
      }
      taille=suite;
      if(j!==-1){nombre++;await repondre()}
      i=fin+1;
    }
  }
  if(taille)await repondre();
}
