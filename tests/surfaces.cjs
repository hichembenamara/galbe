// Un agent peut valider une approximation, annuler ou refuser le lot entier sans détacher les instances.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-surfaces-'));
const agent=path.resolve(process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs'));
const lot=(...etapes)=>({action:'construire',etapes});
const graphe={action:'graphe',noeuds:[
  {id:'a',type:'primitive',forme:'cube'},
  {id:'b',type:'lineaire',entree:'a',nombre:2,pas:[10,0,0]}
],sortie:'b'};
const booleen={action:'booleen',objet:1,outil:2,operation:'difference',detail:36};
const rem={action:'remailler',objet:3,detail:36};
const mesure={action:'mesurer',ferme:true};
const ecart={action:'ecartSurface',objet:3,reference:4,maxMm:2};
const exporter=nom=>({action:'exporter',nom:nom+'.galbescene'});
const lignes=[];
function ajout(revision,requete,...controles){
  lignes.push({revision,requete,controles,id:lignes.length});
}
ajout(0,lot(graphe));
ajout(1,exporter('avant'));
ajout(1,{...lot(booleen,rem),action:'simuler',operation:'construire'},mesure,ecart);
ajout(1,lot(booleen,rem),{...ecart,maxMm:0});
ajout(1,exporter('refus'));
ajout(1,lot(booleen,rem),mesure,ecart);
ajout(2,exporter('apres'));
ajout(2,ecart);
ajout(2,{action:'annuler'});
ajout(3,exporter('annule'));
for(const q of [{outil:1},{operation:'xor'},{detail:null},{detail:8},{detail:90.5},{outil:'2'},
  {temps:-1},{temps:null},{angle:60},{nom:''},{masquerSources:1}])ajout(3,lot({...booleen,...q}));
for(const operation of ['union','intersection','difference'])
  ajout(3,{...lot({...booleen,operation}),action:'simuler',operation:'construire'},mesure);
try{
  const r=spawnSync(process.execPath,[agent,'--session','--dossier','.'],{cwd:tmp,
    input:lignes.map(l=>JSON.stringify(l)).join('\n')+'\n',timeout:45000,encoding:'utf8'});
  assert.equal(r.status,0,r.stderr);
  const a=r.stdout.trim().split('\n').map(l=>JSON.parse(l));
  assert.deepEqual(a.map(v=>v.id),lignes.map(v=>v.id));
  for(const i of [0,1,2,4,5,6,7,8,9])assert(a[i].ok,JSON.stringify(a[i]));
  assert.match(a[3].erreur,/supérieur au seuil/);
  assert.deepEqual(a.slice(0,10).map(v=>v.revision),[1,1,1,1,1,2,2,2,3,3]);
  const lire=n=>fs.readFileSync(path.join(tmp,n+'.galbescene'),'utf8');
  assert.equal(lire('avant'),lire('refus'));assert.equal(lire('avant'),lire('annule'));
  const avant=JSON.parse(lire('avant')),apres=JSON.parse(lire('apres'));
  assert.equal(apres.galbeScene,8);assert.equal(apres.prochainObjet,5);
  assert.equal(apres.bases.length,3);assert.deepEqual(avant.bases[0],apres.bases[0]);
  assert.deepEqual(apres.objets.map(o=>o.base),[0,0,1,2]);
  assert.deepEqual(apres.objets.map(o=>o.visible),[false,false,false,true]);
  assert.deepEqual(apres.objets[0].generateur,avant.objets[0].generateur);
  assert.deepEqual(a[2].rapport.controles,a[5].rapport.controles);
  assert.deepEqual(a[7].rapport,a[5].rapport.controles[1]);
  const [b,m]=a[5].rapport.etapes;
  assert(b.pasMm>0&&m.pasMm>0&&m.ecart.maxMm>0&&m.ecart.maxMm<=2);
  assert.equal(m.ecart.maxMm,a[7].rapport.maxMm);
  for(const v of a.slice(10,-3))assert(!v.ok&&v.revision===3,JSON.stringify(v));
  for(const [i,vol] of [36000,18000,9000].entries()){
    const v=a.at(i-3);
    assert(v.ok&&v.revision===3,JSON.stringify(v));
    const mesure=v.rapport.controles[0].objets[0];
    assert.equal(mesure.euler,2);
    assert(Math.abs(mesure.volumeSigneMm3/vol-1)<.02);
  }
  console.log('Booléens, remaillage, seuils et annulation V8 OK.');
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
