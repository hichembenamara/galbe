'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const racine=path.resolve(__dirname,'..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-lots-'));
const fichier=nom=>path.join(dir,nom),lire=nom=>fs.readFileSync(fichier(nom));
function lancer(args,input){
  const rep=spawnSync(process.execPath,['galbe-agent.cjs',...args],{cwd:dir,input,encoding:'utf8',timeout:30000});
  assert.ifError(rep.error);
  assert.equal(rep.stderr,'');
  const lignes=rep.stdout.trim().split('\n').map(JSON.parse);
  assert.equal(rep.status,args[0]==='--session'||lignes[0].ok?0:1,rep.stdout);
  return lignes;
}
function direct(req,...options){
  return lancer(['Tore.galbescene',...options],JSON.stringify(req))[0];
}
function session(...requetes){
  return lancer(['--session','Tore.galbescene','--dossier','.'],
    requetes.map((requete,id)=>JSON.stringify({id,revision:0,requete})).join('\n'));
}
try{
  const copier=nom=>fs.copyFileSync(path.join(racine,'dist',nom),fichier(nom));
  copier('galbe-agent.cjs');
  const [contrat]=lancer(['--contrat','instancier']);
  assert(contrat.ok);
  const {nom,...instancier}=contrat.exemple;
  assert(lancer(['--creer','tore','--sortie','Tore.galbescene'],'')[0].ok);
  const serie={action:'serie',images:2,nom:'Plan',largeur:48,fps:4,echantillons:1};
  assert.match(direct(serie,'--dossier','.').erreur,/galbe-rendu/);
  assert.equal(direct(instancier,'--sortie','direct.glb').instances,6);
  assert.equal(direct(instancier,'--sortie','direct.glb').diagnostic.code,'SORTIE_EXISTANTE');
  assert.equal(direct({...instancier,maxTriangles:1},'--sortie','exces.glb').ok,false);
  assert.equal(direct(instancier,'--sortie','erreur.obj').ok,false);
  assert.deepEqual(fs.readdirSync(dir).sort(),['Tore.galbescene','direct.glb','galbe-agent.cjs']);
  copier('galbe-rendu.cjs');
  assert.match(direct(serie,'--dossier','.').erreur,/galbe-serie/);
  copier('galbe-serie.cjs');
  assert.equal(direct({...serie,limite:1},'--dossier','.').terminees,1);
  const lignes=session({...instancier,nom:'../interdit.glb'},contrat.exemple,contrat.exemple,
    {...serie,nom:'../interdit'},serie,serie,{action:'etat'});
  assert.deepEqual(lignes.map(l=>l.ok),[false,true,false,false,true,true,true]);
  assert(lignes.every(l=>l.revision===0));
  assert.deepEqual(lire(nom),lire('direct.glb'));
  assert.equal(lignes[2].diagnostic.code,'SORTIE_EXISTANTE');
  assert.equal(lignes[4].rapport.nouvelles,1);assert(lignes[4].rapport.complet);
  assert.equal(lignes[5].rapport.nouvelles,0);
  assert.equal(lignes[6].rapport.annuler,false);
  console.log('CLI et session isolées, instances identiques, reprise croisée et refus sans sortie OK.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
