const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const agent=process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'mixage-'));
const objet=1;
const etape=(action,params={})=>({action,objet,...params});
const lot=(...etapes)=>({action:'construire',etapes});
const nom='Tête',forme=etape('forme',{nom,indices:[4,5,6,7],delta:[0,0,6]});
const bande={action:'Respirer',debut:0,duree:2};
const mixer=etape('mixer',{actions:[{nom:'Respirer',duree:2,pistes:[
  {canal:'forme.0',cles:[{t:0,v:0,mode:'bezier'},{t:1,v:1,mode:'bezier'},{t:2,v:0}]}
]}],bandes:[bande],pilotes:[{source:'forme.0',canal:'p.x',facteur:4}]});
const essai=lot({action:'ajouter',forme:'cube'},etape('projeterUV',{mode:'boite'}),forme,mixer);
const mesure=etape('mesurerMouvement',{temps:0,fin:2,cadence:10,maxRetourMm:0,maxPasMm:1.2,sommets:[4]});
const sauver=nom=>({action:'exporter',nom:nom+'.galbescene'});
const fichier=nom=>path.join(dir,nom+'.galbescene');
const lire=nom=>fs.readFileSync(fichier(nom),'utf8');

function session(source,lignes){
  const messages=lignes.map(([revision,requete,,controles],id)=>JSON.stringify({id,revision,requete,controles}));
  const r=spawnSync(process.execPath,[agent,'--session',...source?[fichier(source)]:[],'--dossier',dir],
    {input:messages.join('\n')+'\n',encoding:'utf8',timeout:30000});
  assert.equal(r.status,0,r.stdout+r.stderr);
  const retours=r.stdout.trim().split('\n').map(l=>JSON.parse(l));
  assert.equal(retours.length,lignes.length);
  return retours.map(({id,ok,revision,rapport,erreur},i)=>{
    const [ancienne,,attendu]=lignes[i];
    assert.equal(id,i);
    if(attendu instanceof RegExp){
      assert.equal(ok,false,JSON.stringify(rapport));
      assert.match(erreur,attendu);assert.equal(revision,ancienne);
    }else{
      assert.equal(ok,true,erreur);assert.equal(revision,attendu);
    }
    return rapport;
  });
}
try{
  const resultats=session(null,[
    [0,{...essai,action:'simuler',operation:'construire'},0,[mesure]],
    [0,essai,/seuil/,[{...mesure,maxPasMm:0.1}]],
    [0,essai,1,[mesure]],[1,sauver('mix'),1],
    [1,etape('mesurerMouvement',{temps:1,sommets:[4]}),1],
    [1,lot({...mixer,pilotes:[{source:'p.y',canal:'p.x'},{source:'p.x',canal:'p.y'}]}),/cycle/],
    [1,lot(etape('retirerForme',{nom})),/mixage/],
    [1,lot(etape('extruder',{faces:[2,3],distance:1})),/topologie/],
    [1,lot(etape('poidsForme',{nom,poids:-1})),/poids/],
    [1,lot({...forme,nom:'Autre',fondu:2}),/Fondu/],
    [1,lot({...mixer,pilotes:[{source:'forme.0',canal:'s.x',facteur:-1}]}),/hors limites/],
    [1,sauver('apres'),1],
    [1,lot(etape('retirerMouvement'),etape('poidsForme',{nom,poids:.25})),2],
    [2,etape('mesurerMouvement',{temps:1,sommets:[4]}),2],
    [2,{action:'annuler'},3],[3,sauver('annule'),3],[3,{action:'retablir'},4],
    [4,lot(etape('retirerForme',{nom})),5],[5,sauver('retour'),5]
  ]);
  assert.deepEqual(resultats[0].controles,resultats[2].controles);
  assert.equal(resultats[0].controles[0].echantillons,21);
  assert.equal(resultats[0].controles[0].retourMm,0);
  assert.deepEqual(resultats[4].sommets[0].p,[-11,-15,21]);
  assert.deepEqual(resultats[13].sommets[0].p,[-15,-15,16.5]);
  assert.equal(lire('mix'),lire('apres'));assert.equal(lire('mix'),lire('annule'));
  const projet=JSON.parse(lire('mix'));
  assert.equal(projet.galbeScene,10);assert.ok(projet.bases[0].uv.length);
  assert.equal(JSON.parse(lire('retour')).galbeScene,8);
  session('mix',[[0,sauver('relu'),0]]);
  assert.equal(lire('mix'),lire('relu'));
  for(const abimer of [o=>o.formes[0].indices[1]=4,o=>o.formes[0].delta.pop(),o=>o.formes[0].poids=null,
    o=>o.mouvement.pilotes[0].source='forme.2',o=>o.mouvement.actions[0].pistes[0].cles[0].inconnu=1]){
    const s=JSON.parse(lire('mix'));abimer(s.objets[0]);fs.writeFileSync(fichier('corrompu'),JSON.stringify(s));
    const r=spawnSync(process.execPath,[agent,fichier('corrompu')],{input:'',encoding:'utf8'});
    assert.equal(r.status,1);assert.equal(JSON.parse(r.stdout).ok,false);
  }
  const autre=etape('forme',{nom:'Fondu',zone:{min:[-16,-16,14],max:[30,30,30]},fondu:2,delta:[0,0,4],poids:1});
  const lignes=session(null,[[0,lot({action:'ajouter',forme:'cube'},autre,
    etape('forme',{nom:'Détail',indices:[5,4],deltas:[[0,2,0],[1,0,0]],poids:1})),1],
    [1,etape('mesurerMouvement',{sommets:[4,5]}),1]]);
  assert.deepEqual(lignes[1].sommets.map(s=>s.p),[[-14,-15,17],[15,-13,17]]);
  console.log('V10, simulation, seuil, pilote, formes en zone et par sommet, retours V8, refus atomiques et relecture OK');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
