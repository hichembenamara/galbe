const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const agent=process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-cage-'));
const lire=nom=>JSON.parse(fs.readFileSync(path.join(dir,nom+'.galbescene')));
const sauver=nom=>({action:'exporter',nom:nom+'.galbescene'});
const construire=(...etapes)=>({action:'construire',etapes});
function session(lignes){
  const input=lignes.map(([revision,requete],id)=>JSON.stringify({id,revision,requete})).join('\n')+'\n';
  const rapports=execFileSync(process.execPath,[agent,'--session','--dossier',dir],{input,encoding:'utf8'}).trim().split('\n').map(l=>JSON.parse(l));
  assert.equal(rapports.length,lignes.length);
  rapports.forEach((v,i)=>{
    const attendu=lignes[i][2];
    assert.equal(v.id,i);
    assert.equal(v.ok,attendu!==false,JSON.stringify(v));
    assert.equal(v.revision,attendu===false?lignes[i][0]:attendu??lignes[i][0]);
    if(attendu===false)assert.match(v.erreur,lignes[i][3]);
  });
  return rapports.map(v=>v.rapport);
}
try{
  const cube={action:'ajouter',forme:'cube'},uv={action:'projeterUV',objet:1,mode:'boite'};
  const etape={action:'retopologiser',objet:1,cible:12,angle:60,ecartMaxMm:0,nom:'Copie'};
  const creer=construire(cube,uv,{action:'regler',objet:1,p:[13,1,2],s:[2,1,3],damier:true});
  const simuler={...construire(etape),action:'simuler',operation:'construire'};
  const refuse=[{cible:3},{cible:'12'},{cible:13},{niveaux:3},{force:0.1},{angle:181},{nom:''},{perteMax:2},
    {objet:2},{masquerSource:1},{niveaux:1,force:0},{inconnu:true},{ecartMaxMm:-1}];
  const [,,simulation,realisation]=session([[0,creer,1],[1,sauver('avant')],[1,simuler],[1,construire(etape),2],
    [2,sauver('apres')],[2,{action:'annuler'},3],...refuse.map(d=>[3,construire({...etape,...d}),false,/Étape 1/]),
    [3,sauver('annulation')],[3,{action:'retablir'},4],[4,sauver('retour')]]);
  assert.deepEqual(simulation.etapes,realisation.etapes);
  const a=simulation.etapes[0];
  assert.equal(a.ilotsAvant,6);assert.equal(a.ilotsApres,6);
  assert.equal(a.ecart.maxMm,0);assert.equal(a.repere,'repos-local');
  assert.deepEqual(lire('avant'),lire('annulation'));assert.deepEqual(lire('apres'),lire('retour'));
  const [src,copie]=lire('apres').objets;
  assert.equal(src.visible,false);assert.equal(copie.visible,true);
  for(const k of ['p','s','r','damier'])assert.deepEqual(copie[k],src[k]);
  assert.equal(copie.base.coutures.reduce((n,x)=>n+x),24);
  assert.deepEqual(copie.base.uv,src.base.uv);
  const plan={action:'ajouter',forme:'plan'};
  const guide={action:'retopologiser',objet:1,cage:2,ecartMaxMm:0};
  const [,,,transfert]=session([[0,construire(plan,{...uv,mode:'xy'},plan,
    {action:'regler',objet:2,p:[100,0,0],visible:false}),1],
    [1,construire({...guide,cible:4}),false,/Cage/],[1,construire({...guide,cage:1}),false,/Cage/],
    [1,construire(guide),2],[2,sauver('guide')]]);
  assert.equal(transfert.etapes[0].ilotsApres,1);
  const plans=lire('guide').objets;
  assert.deepEqual(plans[2].base.uv,plans[0].base.uv);
  assert.deepEqual(plans[2].p,plans[0].p);assert.equal(plans[1].visible,false);
  const geste=require('../examples/Geste.json'),relief=require('../examples/Relief.json');
  const [cage,reglage,touche]=relief.etapes;
  const [,,,,r]=session([[0,geste,1],[1,sauver('source')],
    [1,construire({...cage,perteMax:.01}),false,/Perte de poids/],
    [1,construire({...cage,ecartMaxMm:.05}),false,/Écart de surface/],
    [1,construire(cage,reglage),2],[2,sauver('cage')],
    [2,construire({...touche,forme:'Absente'}),false,/introuvable/],
    [2,construire(touche),3],[3,sauver('touche')],
    [3,construire({action:'poidsForme',objet:2,nom:'Détail',poids:0}),4],[4,sauver('zero')]]);
  assert.equal(r.etapes[0].objet,2);assert(r.etapes[0].perteMax<.13);
  const b=lire('cage'),d=lire('touche'),z=lire('zero');
  assert.deepEqual(b.bases,d.bases);assert.deepEqual(b.objets[0],d.objets[0]);
  assert.deepEqual(b.objets[1].formes[0],d.objets[1].formes[0]);
  assert.notDeepEqual(b.objets[1].formes[1].delta,d.objets[1].formes[1].delta);
  d.objets[1].formes[1].poids=0;assert.deepEqual(d,z);
  assert.deepEqual(lire('source').bases[0],d.bases[0]);
  console.log('Retopologie au repos, 6 îlots, seuils, historique et sculpture de Détail isolée OK.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
