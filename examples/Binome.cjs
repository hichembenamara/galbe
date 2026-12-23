// Démonstration autonome de bibliothèque locale. Chaque étape passe par le protocole JSONL.
'use strict';
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const outils=fs.existsSync(path.join(__dirname,'../Outils/galbe-agent.cjs'))?'Outils':'dist';
const agent=path.resolve(__dirname,'..',outils,'galbe-agent.cjs');
const source='Manipulateur.galbescene';
const sortie=nom=>({action:'exporter',nom});
function session(dossier,ordres,origine){
  let revision=0;
  const input=ordres.map((requete,id)=>{
    const ligne=JSON.stringify({id,revision,requete});
    if(['construire','lierActif','varierActif','actualiserActif','annuler','retablir'].includes(requete.action))revision++;
    return ligne;
  }).join('\n')+'\n';
  const s=execFileSync(process.execPath,[agent,'--session',...origine?[origine]:[],'--dossier','.'],
    {cwd:dossier,encoding:'utf8',input});
  return s.trim().split('\n').map(l=>{
    const {ok,id,rapport,erreur}=JSON.parse(l);
    if(!ok)throw Error(ordres[id].action+' — '+erreur);
    return rapport;
  });
}
function binome(racine,largeur=800){
  fs.mkdirSync(racine);
  const dossiers=['initial','revision'].map(n=>path.resolve(racine,n));
  const plateau=JSON.parse(fs.readFileSync(path.join(__dirname,'Inspection.jsonl'),'utf8').split('\n')[0]).requete.etapes[0];
  const [precedente,empreinte]=dossiers.map((d,i)=>{
    fs.mkdirSync(d);
    const robot=JSON.parse(fs.readFileSync(path.join(__dirname,'Orion.json')));
    // Rattacher la chaîne déjà animée au socle fixe pour placer tout le mécanisme.
    for(const objet of [1,6,7,23])robot.etapes.push({action:'regler',objet,parent:5});
    robot.etapes.push(plateau);
    if(i){
      const p=robot.etapes.find(e=>e.nom==='Pignon · 24 dents');
      p.nom='Pignon · 32 dents';p.recette=p.recette.replace('24 0.62','32 0.465');
    }
    return session(d,[robot,sortie(source),{action:'decrireActif',source}])[2].empreinte;
  });
  const resultats=[];
  for(const [nom,n] of [['Relais',1],['Binome',2]]){
    const studio=structuredClone(plateau),camera=studio.plateau.camera;
    camera.nom=nom;
    if(n===2){camera.position=[29,-313,128];camera.cible=[0,0,28];camera.focale=63}
    const ordres=[{action:'construire',etapes:[studio]}];
    const changements=[];
    for(let i=0;i<n;i++){
      const actif=1+i*23,rgb=n===1?[231,64,74]:i?[247,119,38]:[22,191,173];
      const varier=(id,reglages)=>ordres.push({action:'varierActif',actif,objet:actif+id-1,reglages});
      ordres.push({action:'lierActif',source,empreinte:precedente});
      varier(5,{nom:nom+' · '+(i+1),p:[n===1?0:i?60:-60,0,0],r:[0,0,i?180:0]});
      if(i)varier(1,{rgb});
      for(const id of [6,10,13,15,19,22])varier(id,{rgb});
      changements.push({action:'actualiserActif',actif,precedente,empreinte});
    }
    const projet=nom+'.galbescene';
    session(dossiers[0],[...ordres,sortie(projet)]);
    const historique=action=>changements.map(()=>({action}));
    const rapports=session(dossiers[1],[...changements,sortie(projet),...historique('annuler'),
      sortie(nom+'-annule.galbescene'),...historique('retablir'),sortie(nom+'-retabli.galbescene'),
      sortie(nom+'.glb'),{action:'rendre',nom:nom+'.png',temps:n===2?0:1,largeur,echantillons:4},
      {action:'listerActifs'}],path.join(dossiers[0],projet));
    resultats.push({nom,actifs:rapports.at(-1).actifs.map(a=>({id:a.id,modifie:a.modifie,empreinte:a.empreinte}))});
  }
  return resultats;
}
if(require.main===module){
  if(process.argv.length!==3)throw Error('Indiquer un nouveau dossier de destination.');
  console.log(JSON.stringify(binome(process.argv[2])));
}
module.exports=binome;
