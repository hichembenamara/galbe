const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const moteur=process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-arret-'));
const ajouter=(nom,forme='cube')=>({action:'ajouter',forme,nom});
const regler=(objet,props)=>({action:'regler',objet,...props});
const lot=(...etapes)=>({action:'construire',etapes});
const exporter=nom=>({action:'exporter',nom});
const distance=(temps,entre=[2,3])=>({action:'mesurerContact',entre,temps,sansPenetration:true});
const angle=a=>({t:0,angle:a});
const cles=[angle(0),{t:1,angle:180},{t:2,angle:180},{t:3,angle:0}];
const charniere={action:'charniere',axe:'z',pivot:[0,0,0],objet:2,limites:[-360,360],angles:cles,
  arret:{obstacle:3,margeMm:.1,precisionMm:.02}};
const cadre=regler(1,{p:[-20,14,9],r:[7,24,37],s:[1.1,1.3,1]});
const poseMors={parent:1,p:[12,0,0],s:[2/15,1/15,1/15]};
const poseCharge={parent:1,p:[0,8,0],s:[1.6,1/15,.2]};
const montage=lot(ajouter('Bâti'),cadre,ajouter('Mors'),regler(2,poseMors),ajouter('Charge'),regler(3,poseCharge));
function session(lignes,entree){
  const input=lignes.map(([revision,requete],id)=>JSON.stringify({revision,requete,id})).join('\n')+'\n';
  const rep=spawnSync(process.execPath,[moteur,'--session',...entree?[path.join(dir,entree)]:[],'--dossier',dir],
    {input,encoding:'utf8',timeout:60000,maxBuffer:16*1024*1024});
  assert.ifError(rep.error);assert.equal(rep.status,0,rep.stderr);
  const sorties=rep.stdout.trim().split('\n').map(l=>JSON.parse(l));
  assert.equal(sorties.length,lignes.length);
  return sorties.map(({ok,rapport,revision,erreur},i)=>{
    const [ancienne,,attendu]=lignes[i],refus=attendu instanceof RegExp;
    assert.equal(ok,!refus,'ligne '+i+' '+erreur);
    if(refus)assert.match(erreur,attendu);
    assert.equal(revision,refus?ancienne:attendu);
    return rapport;
  });
}
try{
  const req=lot(charniere),sim={...req,action:'simuler',operation:'construire'};
  const invalide=(delta,avant=[])=>lot(regler(1,{nom:'modifié'}),...avant,{...charniere,...delta,remplacer:true});
  const changerArret=props=>({arret:{...charniere.arret,...props}});
  const indicateurs=[
    [changerArret({maxMesures:1}),/budget/],
    [changerArret({margeMm:-1}),/marge/],
    [changerArret({precisionMm:0}),/précision/],
    [changerArret({obstacle:2}),/obstacle/],
    [changerArret({obstacle:4}),/obstacle/],
    [changerArret({inconnu:true}),/champ inconnu/],
    [{},/statique/,[regler(3,{cles:[{t:0,...poseCle([0,8,0])}]})]],
    [{},/statique/,[regler(1,{cles:[{t:0,...poseCle([0,0,0])}]})]],
    [{},/statique/,[regler(3,{parent:2})]],
    [{},/initiale/,[regler(3,{p:[0,2,0]})]],
    [{},/initiale/,[regler(3,{p:[12,0,0],s:[.5,.5,.5]})]],
    [changerArret({obstacle:4}),/ferm|clos/i,[ajouter('Feuille','plan')]]
  ];
  function poseCle(p){return {p,r:[0,0,0],s:[1,1,1]}}
  const [,,simulation,,cree]=session([[0,montage,1],[1,exporter('repos.galbescene'),1],[1,sim,1],
    [1,exporter('simule.galbescene'),1],[1,req,2],[2,exporter('serre.galbescene'),2],
    ...indicateurs.map(([delta,erreur,avant])=>[2,invalide(delta,avant),erreur]),
    [2,exporter('apres.galbescene'),2],[2,exporter('mors.glb'),2]]);
  const lire=n=>fs.readFileSync(path.join(dir,n));
  assert.deepEqual(lire('repos.galbescene'),lire('simule.galbescene'));
  assert.deepEqual(lire('serre.galbescene'),lire('apres.galbescene'));
  assert.deepEqual(simulation.etapes,cree.etapes);
  const {arret}=cree.etapes[0],[b]=arret.butees,rad=Math.PI/180;
  assert.equal(arret.butees.length,1);assert.equal(b.sens,1);
  // Dans le repère du bâti, le coin avant du mors atteint y=14 sin(a)+cos(a).
  // La charge commence à y=7 et l’échelle du bâti multiplie cet écart par 1,3.
  const jeu=a=>1.3*(7-14*Math.sin(a*rad)-Math.cos(a*rad));
  const exact=(Math.asin((7-arret.margeMm/1.3)/Math.sqrt(197))-Math.atan2(1,14))/rad;
  assert.ok(b.angle<exact&&exact-b.angle<.08);
  assert.ok(Math.abs(jeu(b.angle)-b.distanceMm)<1e-10);
  assert.ok(b.distanceMm>=.1&&b.distanceMm<=.12);
  assert.ok(b.faces.every(Number.isSafeInteger));
  const objet=JSON.parse(lire('serre.galbescene')).objets.find(o=>o.id===2);
  const tenue=objet.cles.filter(c=>Math.abs(c.r[2]-b.angle)<1e-9);
  assert.ok(Math.abs(tenue[0].t-b.angle/180)<1e-9);
  assert.ok(Math.abs(tenue.at(-1).t-(3-b.angle/180))<1e-9);
  assert.ok(Math.abs(objet.cles.at(-1).r[2])<1e-9);
  function verifierFichier(nom){
    const temps=[...new Set([0,1.5,3,...objet.cles.flatMap((c,i)=>i?[.25,.5,.75,1].map(f=>
      objet.cles[i-1].t+(c.t-objet.cles[i-1].t)*f):[0])])].sort((a,b)=>a-b);
    const requetes=[];
    for(let i=0;i<temps.length;i+=61)requetes.push([0,distance(temps.slice(i,i+61)),0]);
    const poses=session(requetes,nom).flatMap(r=>r.poses);
    assert.ok(poses.every(p=>p.etat==='separe'&&p.distanceMm>=.1-1e-5));
    assert.ok(Math.abs(poses.find(p=>p.temps===1.5).distanceMm-b.distanceMm)<1e-5);
    assert.ok(Math.abs(poses.at(-1).distanceMm-jeu(0))<1e-5);
    return poses.length;
  }
  const nombre=verifierFichier('serre.galbescene');verifierFichier('mors.glb');
  const balancier={...charniere,angles:[angle(0),{t:1,angle:55},{t:2,angle:-55}]};
  const variante=(p,s)=>lot(regler(3,{p,s}),balancier);
  const [loin]=session([[0,variante([60,0,0],[.1,1,1]),1]],'repos.galbescene');
  assert.deepEqual(loin.etapes.at(-1).arret.butees,[]);
  const [double]=session([[0,variante([6.5,0,0],[.1,1,1]),1]],'repos.galbescene');
  const deux=double.etapes.at(-1).arret.butees;
  assert.deepEqual(deux.map(b=>b.sens),[-1,1]);
  assert.ok(Math.abs(deux[0].angle+deux[1].angle)<1e-8);
  const exemple=JSON.parse(fs.readFileSync(path.join(__dirname,'../examples/Serrage.json')));
  const [pince]=session([[0,exemple,1],[1,exporter('pince.glb'),1]]);
  const mors=pince.etapes.filter(e=>e.arret);
  assert.equal(mors.length,2);
  const mesures=session(mors.map(e=>[0,distance([0,1.45,3],[e.objet,e.arret.obstacle]),0]),'pince.glb');
  mesures.forEach(({poses},i)=>{
    assert.equal(mors[i].arret.butees.length,1);
    assert.ok(poses[0].distanceMm>1&&poses[2].distanceMm>1);
    assert.ok(Math.abs(poses[1].distanceMm-mors[i].arret.butees[0].distanceMm)<1e-5);
  });
  console.log('Arrêt sur charge : '+b.angle.toFixed(5)+'°, jeu '+b.distanceMm.toFixed(6)+' mm, '+
    nombre+' poses scène et GLB, maintien, retour, pince à deux mors et '+indicateurs.length+' refus atomiques.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
