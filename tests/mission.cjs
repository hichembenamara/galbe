// Une seule session construit, contrôle, enregistre et rend sans interface.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-mission-'));
const fichier=nom=>path.join(tmp,nom),lire=nom=>fs.readFileSync(fichier(nom));
function lancer(args,input='',succes=true,outil='galbe-agent.cjs'){
  const r=spawnSync(process.execPath,[fichier(outil),...args],{cwd:tmp,input,encoding:'utf8',timeout:30000});
  assert.equal(r.status,succes?0:1,r.stderr||r.stdout);
  return r.stdout.trim().split('\n').map(l=>JSON.parse(l));
}
try{
  const moteur=process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs');
  fs.copyFileSync(moteur,fichier('galbe-agent.cjs'));
  const ordre=fs.readFileSync(path.join(__dirname,'../examples/Mission.jsonl'),'utf8');
  const args=['--session','--dossier','.'];
  const refus=requete=>JSON.stringify({id:'rejet',revision:0,requete});
  const image={action:'rendre',nom:'Balise.png'};
  assert.match(lancer(args,refus(image))[0].erreur,/galbe-rendu/);
  fs.copyFileSync(process.env.GALBE_RENDU||path.join(path.dirname(moteur),'galbe-rendu.cjs'),fichier('galbe-rendu.cjs'));
  const reponses=lancer(args,ordre);
  assert.equal(reponses.length,7);
  for(const r of reponses)assert(r.ok&&r.revision===1,JSON.stringify(r));
  const rapport=reponses[0].rapport;
  assert.equal(rapport.controles[0].triangles,784);
  assert.equal(rapport.etapes[2].cles,61);
  for(const {rapport} of reponses.slice(1))assert.equal(lire(rapport.nom??rapport.sortie).length,rapport.octets);
  assert.equal(reponses.at(-1).rapport.images,24);
  for(const format of ['obj','stl']){
    const source='Balise.'+format;
    const [rep]=lancer([source],JSON.stringify({action:'mesurer',ferme:true}));
    assert.equal(rep.triangles,784);
    lancer([source,'--sortie',format+'.galbescene']);
    assert.equal(JSON.parse(lire(format+'.galbescene')).objets.length,1);
    lancer(['Balise.galbescene','--temps','1','--sortie','pose.'+format]);
    assert.deepEqual(lire(source),lire('pose.'+format));
  }
  lancer(['Balise.galbescene','--largeur','320','--sortie','test.png'],'',true,'galbe-rendu.cjs');
  assert.deepEqual(lire('test.png'),lire('Balise.png'));
  const faux=[image,{...image,nom:'../interdit.png'},{...image,nom:'interdit.png',largeur:'128'},
    {...image,nom:'interdit.png',fps:1},{...image,nom:'autre.glb'},{action:'exporter',nom:'nul.obj'}];
  const suite=lancer(['--session','Balise.galbescene','--dossier','.'],faux.map(refus).join('\n'));
  assert(suite.every(x=>!x.ok&&x.revision===0));assert(!fs.existsSync(fichier('interdit.png')));
  assert.equal(lancer(['--session','Balise.galbescene'],refus(image))[0].ok,false);
  console.log('Mission JSONL, rendu en mémoire, relecture OBJ et STL, GLB, PNG, APNG et refus OK.');
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
