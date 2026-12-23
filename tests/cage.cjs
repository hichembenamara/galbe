const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const agent=process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs');
const dossier=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-cage-'));
const session=(requetes,initial=[])=>{
  const r=spawnSync(process.execPath,[agent,'--session',...initial,'--dossier',dossier],{
    cwd:dossier,input:requetes.map((requete,id)=>JSON.stringify({id,revision:id===0?0:id<=5?1:2,requete})).join('\n')+'\n',encoding:'utf8'
  });
  assert.equal(r.status,0,r.stderr);
  const lignes=r.stdout.trim().split('\n').map(l=>JSON.parse(l));
  assert.equal(lignes.length,requetes.length);
  return lignes;
};
const construire=(...etapes)=>({action:'construire',etapes});
const exporter=nom=>({action:'exporter',nom:nom+'.galbescene'});
const lire=nom=>JSON.parse(fs.readFileSync(path.join(dossier,nom+'.galbescene')));
const pose={r:[0,0,0],s:[.7,.7,.7]};
const creation=construire(
  {action:'fabriquer',nom:'Cage',recette:'@ ico 21 2'},
  {action:'fabriquer',nom:'Référence',recette:'@ ico 18 3'},
  {action:'ajouter',forme:'cube',nom:'Parent'},
  {action:'regler',objet:3,visible:false,cles:[{...pose,t:0,p:[0,0,0]},{...pose,t:1,p:[40,0,0]}]},
  {action:'regler',objet:1,parent:3},{action:'regler',objet:2,parent:3},
  {action:'projeterUV',objet:1,mode:'boite'},
  {action:'texturer',objet:1,image:{largeur:2,hauteur:1,pixels:'/wAAAP8A'}},
  {action:'attribuer',objet:1,mode:'coins',nom:'poids',type:'nombre',indices:[0,1],valeurs:[.2,.7]}
);
const projection={action:'projeterSurface',objet:1,reference:2,temps:1,force:1,lissage:0,iterations:1};
const mesure={action:'ecartSurface',objet:4,reference:2,temps:1,maxMm:1};
try{
  const resultats=session([creation,exporter('avant'),
    construire(projection,{...projection,reference:999}),
    {action:'simuler',operation:'construire',etapes:[{...projection,masquerSources:true}]},
    exporter('simulation'),construire(projection),mesure,{...mesure,maxMm:0.001},exporter('apres')]);
  for(const [i,r] of resultats.entries()){
    assert.equal(r.ok,![2,7].includes(i),JSON.stringify(r));
    assert.equal(r.revision,i<5?1:2);
  }
  assert.match(resultats[2].erreur,/Étape 2/);
  const avant=lire('avant'),apres=lire('apres');
  assert.deepEqual(lire('simulation'),avant);
  assert.equal(apres.objets.length,4);
  for(const i of [0,1]){
    assert.equal(avant.objets[i].visible,true);
    assert.deepEqual(apres.objets[i],{...avant.objets[i],visible:false});
  }
  const cage=avant.objets[0],sortie=apres.objets[3];
  assert.equal(sortie.parent,0);
  assert.equal(sortie.visible,true);
  assert.deepEqual(sortie.p,[0,0,0]);
  assert.deepEqual(sortie.r,[0,0,0]);
  assert.deepEqual(sortie.s,[1,1,1]);
  assert.deepEqual(sortie.cles,[]);
  for(const champ of ['faces','uv','attributs']){
    assert.ok(cage.base[champ]);
    assert.deepEqual(sortie.base[champ],cage.base[champ]);
  }
  assert.equal(sortie.texture,cage.texture);
  assert.deepEqual(apres.textures,avant.textures);
  assert.equal(apres.textures.length,1);
  assert.equal(sortie.base.pos.length,cage.base.pos.length);
  for(let i=0;i<sortie.base.pos.length;i++){
    const attendu=cage.base.pos[i]*(18/21)*.7+(i%3===0?40:0);
    assert.ok(Math.abs(sortie.base.pos[i]-attendu)<1e-5,'projection au temps animé en coordonnées monde');
  }
  const rapport=resultats[6].rapport;
  for(const cle of ['maxMm','allerMm','retourMm','rmsMm'])assert.ok(Number.isFinite(rapport[cle])&&rapport[cle]>=0,cle);
  assert.equal(rapport.maxMm,Math.max(rapport.allerMm,rapport.retourMm));
  assert.ok(rapport.maxMm>0.001&&rapport.maxMm<=1);
  assert.ok(rapport.rmsMm<=rapport.maxMm);
  assert.ok(rapport.echantillons>0);
  const [reprise]=session([mesure],['apres.galbescene']);
  assert.ok(reprise.ok,JSON.stringify(reprise));
  assert.deepEqual(reprise.rapport,rapport);
  const [copie,sauvegarde]=session([construire({action:'reduire',objet:1,cible:40,angle:90,masquerSources:false}),
    exporter('sans-cartes')],['avant.galbescene']);
  assert(copie.ok&&sauvegarde.ok,JSON.stringify(copie));
  const champs=copie.rapport.etapes[0].nonTransferes;
  for(const k of ['uv','attributs','texture'])assert(champs.includes(k));
  const derive=lire('sans-cartes');
  assert.deepEqual(derive.objets.slice(0,3),avant.objets);
  assert.equal(derive.objets[3].base.uv,undefined);
  assert.equal(derive.objets[3].base.attributs,undefined);
  assert.equal(derive.objets[3].texture,undefined);
  console.log('Cage projetée, attributs, animation, atomicité et écart après rechargement vérifiés.');
}finally{fs.rmSync(dossier,{recursive:true,force:true})}
