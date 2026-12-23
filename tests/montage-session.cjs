const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const dossier=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-reperes-'));
const moteur=process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs');
const options=require('../studio/commandes.json').map(f=>f.options).filter(Boolean);
const plateau=options.find(q=>q.plateau?.camera),calage=options.find(q=>q.action==='calerCamera');
const camera=plateau.plateau.camera,suivre={objet:1,sommet:0};
const traits=[{points:[suivre,[0,0,0]],largeur:2,rgb:[40,180,212]}];
const plan={images:4,suivre,traits,cameraFin:{...camera,position:[-65,-110,73]}};
const montage={largeur:96,fps:12,plans:[plan,{images:3,traits,vue:'face',entree:.1,sortie:.1}]};
const ecrire={action:'monter',montage,nom:'Sortie.avi'},essai={action:'verifierMontage',montage};
const lot=(...etapes)=>({action:'construire',etapes});
function session(lignes){
  const r=spawnSync(process.execPath,[moteur,'--session','--dossier',dossier],{
    input:lignes.map(([revision,requete],id)=>JSON.stringify({id,revision,requete})).join('\n')+'\n',encoding:'utf8',timeout:60000});
  assert.equal(r.status,0,r.stderr);
  const recu=r.stdout.trim().split('\n').map(l=>JSON.parse(l));
  assert.equal(recu.length,lignes.length);
  for(const [i,x] of recu.entries()){
    assert.equal(x.ok,lignes[i][2]!==false,JSON.stringify(x).slice(0,320));
    assert.equal(x.revision,lignes[i][3]??1);
  }
  return recu;
}
try{
  const apercu={action:'simuler',operation:'construire',etapes:[calage]};
  const [,,ajustee,controle,simulation,film]=session([
    [0,lot({action:'ajouter',forme:'cube'},plateau)],[1,apercu],[1,lot(calage),true,2],
    [2,{action:'mesurerCadrage',largeur:640,points:calage.points.map(p=>p.monde)},true,2],
    [2,essai,true,2],[2,ecrire,true,2],[2,ecrire,false,2],[1,{...ecrire,nom:'Autre.avi'},false,2],
    [2,{...essai,nom:'Test.avi'},false,2],[2,{...ecrire,nom:'../Sortie.avi'},false,2],
    [2,lot({...calage,points:calage.points.slice(0,5)}),false,2],[2,{action:'annuler'},true,3]
  ]);
  assert(ajustee.rapport.etapes[0].maxPx<.01);
  controle.rapport.points.forEach(({ecran:p},i)=>assert(Math.hypot(...p.map((x,j)=>x-calage.points[i].ecran[j]))<.01));
  assert.equal(simulation.rapport.simulation,true);
  assert.deepEqual(simulation.rapport.plans,film.rapport.plans);
  const suivi=film.rapport.plans[0].suivi;
  for(const [{points:[p]}] of suivi)assert(Math.hypot(p.x-48,p.y-36)<1e-8);
  assert.notDeepEqual(suivi[0][0].points[1],suivi[3][0].points[1]);
  assert.deepEqual(fs.readdirSync(dossier),['Sortie.avi']);
  assert.equal(fs.statSync(path.join(dossier,'Sortie.avi')).size,film.rapport.octets);
  const orion=require('../examples/Orion.json'),filmInverse=options.find(q=>q.montage?.plans[0].vitesse<0);
  const plans=filmInverse.montage.plans.map(p=>({...p,vue:'face',traits:[{...traits[0],points:[{objet:3,sommet:0}]}]}));
  const [,,a,b]=session([[0,orion],[1,filmInverse],[1,{...essai,montage:{...montage,plans}}],
    [1,{...essai,montage:{...montage,plans:[{...plans[0],vitesse:1,debut:1/12}]}}]]);
  assert.notDeepEqual(a.rapport.plans[0].suivi[0],a.rapport.plans[0].suivi[5]);
  for(let i=0;i<6;i++)assert(Math.abs(a.rapport.plans[0].suivi[i][0].points[0].x-b.rapport.plans[0].suivi[5-i][0].points[0].x)<1e-6);
  assert.deepEqual(a.rapport.plans[1].suivi[0],a.rapport.plans[1].suivi[5]);
  console.log('Session OK, calage, suivi, simulation, caméra mobile, pause, inversion, révision et refus.');
}finally{fs.rmSync(dossier,{recursive:true,force:true})}
