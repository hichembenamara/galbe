'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const agent=path.resolve(process.env.GALBE_AGENT||path.join(__dirname,'../dist/galbe-agent.cjs'));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-rail-transaction-'));
const construire=(...etapes)=>({action:'construire',etapes});
const exporter=nom=>({action:'exporter',nom:nom+'.galbescene'});
const fichier=nom=>path.join(dir,nom+'.galbescene');
const rail={action:'cintrer',objet:1,axe:'z',points:[[0,0,-15],[0,8,-5],[0,8,5],[0,0,15]],orientation:[1,0,0],torsion:0,debut:0,fin:1};
const sauverAvant=construire({action:'ajouter',forme:'cube'},
  {action:'regler',objet:1,pile:['x','y','z'].map(axe=>({type:'subdiviser',axe,actif:true,valeur:1}))},
  {action:'appliquerPile',objet:1},{action:'projeterUV',objet:1,mode:'boite'},
  {action:'attribuer',objet:1,mode:'faces',type:'selection',nom:'arriere',tous:true,valeur:true});
const copies=points=>Array.from({length:points.length/3},(_,i)=>points.slice(3*i,3*i+3));
function base(scene){const ref=scene.objets[0].base;return scene.bases&&Number.isInteger(ref)?scene.bases[ref]:ref}
function pres(a,b,tol=1e-8){assert(Math.abs(a-b)<=tol,`${a} au lieu de ${b}`)}
function demander(lignes,id,revision,requete,revisionSortie,erreur){lignes.push({message:{id,revision,requete},revisionSortie,erreur})}
const lignes=[];
demander(lignes,'initial',0,sauverAvant,1);
demander(lignes,'avant',1,exporter('avant'),1);
demander(lignes,'simulation',1,{...construire(rail),action:'simuler',operation:'construire'},1);
demander(lignes,'simulationEtat',1,exporter('simulation'),1);
demander(lignes,'axe',1,construire({...rail,axe:'q'}),1,/axe/i);
demander(lignes,'points',1,construire({...rail,points:[[0,0,0],[0,0,1],[0,0,2]]}),1,/point|rail/i);
demander(lignes,'limite',1,construire({...rail,limiteMm:-1}),1,/limite/i);
demander(lignes,'degenerer',1,construire({...rail,points:[[0,0,0],[0,0,0],[0,0,0],[0,0,0]]}),1,/rail|longueur|nul|dégén/i);
demander(lignes,'lotAtomique',1,construire(rail,{...rail,axe:[0,0,0]}),1,/axe/i);
demander(lignes,'appliquer',1,construire(rail),2);
demander(lignes,'apres',2,exporter('apres'),2);
demander(lignes,'annuler',2,{action:'annuler'},3);
demander(lignes,'annule',3,exporter('annule'),3);
try{
  const input=lignes.map(l=>JSON.stringify(l.message)).join('\n')+'\n';
  const sortie=execFileSync(process.execPath,[agent,'--session','--dossier',dir],{cwd:dir,input,encoding:'utf8',timeout:30000});
  const reponses=sortie.trim().split(/\r?\n/).map(JSON.parse);
  assert.equal(reponses.length,lignes.length);
  const rapports={};
  for(const [i,r] of reponses.entries()){
    const {message,revisionSortie,erreur}=lignes[i];
    assert.equal(r.id,message.id);assert.equal(r.ok,!erreur,JSON.stringify(r));
    if(erreur)assert.match(r.erreur,erreur);
    assert.equal(r.revision,revisionSortie,r.id);rapports[r.id]=r.rapport;
  }
  assert.equal(fs.readFileSync(fichier('simulation'),'utf8'),fs.readFileSync(fichier('avant'),'utf8'));
  assert.equal(fs.readFileSync(fichier('annule'),'utf8'),fs.readFileSync(fichier('avant'),'utf8'));
  assert.deepEqual(rapports.appliquer.etapes,rapports.simulation.etapes);
  const avant=base(JSON.parse(fs.readFileSync(fichier('avant'),'utf8')));
  const apres=base(JSON.parse(fs.readFileSync(fichier('apres'),'utf8')));
  for(const cle of ['faces','uv','coutures','attributs'])assert.deepEqual(apres[cle],avant[cle],cle+' conservés');
  assert.equal(apres.pos.length,avant.pos.length);
  let max=0;
  for(let i=0;i<avant.pos.length;i+=3)max=Math.max(max,Math.hypot(...[0,1,2].map(j=>apres.pos[i+j]-avant.pos[i+j])));
  assert(max>0,'maillage cintré');
  const z=copies(avant.pos).map(p=>p[2]),zMin=Math.min(...z),zMax=Math.max(...z);
  for(const [borne,attendu] of [[zMin,[0,0,-15]],[zMax,[0,0,15]]]){
    const indices=z.flatMap((v,i)=>Math.abs(v-borne)<1e-8?[i]:[]);
    const centre=[0,1,2].map(j=>indices.reduce((s,i)=>s+apres.pos[3*i+j],0)/indices.length);
    for(let j=0;j<3;j++)pres(centre[j],attendu[j],1e-7);
  }
  pres(rapports.appliquer.etapes[0].deplacementMaxMm,max,1e-7);
  assert(rapports.appliquer.etapes[0].longueurMm>30,'longueur totale du rail courbe');
  console.log('Cintrage JSONL : simulation, UV/attributs, lot atomique, refus et annulation vérifiés.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
