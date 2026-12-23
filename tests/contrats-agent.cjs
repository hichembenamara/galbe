'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const source=path.resolve(process.env.GALBE_AGENT||__dirname+'/../dist/galbe-agent.cjs');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-contrat-'));
const agent=path.join(dir,'galbe-agent.cjs');
const attendus=['solidifier','catmullClark','matiere','attacherFace','detacherFace','cuireAttache','mesurerAncrage','suivreFace','ajouter','separer','supprimerFaces','dupliquer','regler','definirOrigine','deplacerGroupe','deplacer','inspecter','exporter','rendre','serie','instancier'];
const lancer=(args,input)=>spawnSync(process.execPath,[agent,...args],{cwd:dir,input,encoding:'utf8',maxBuffer:8e6});
function contrat(operation){
  const r=lancer(operation===undefined?['--contrat']:['--contrat',operation]);
  assert.ifError(r.error);assert.equal(r.status,0,r.stderr||r.stdout);
  return JSON.parse(r.stdout);
}
function session(lines){
  const input=lines.map((x,id)=>JSON.stringify({id,revision:x.revision,requete:x.requete})).join('\n')+'\n';
  const r=lancer(['--session','--dossier',dir],input);
  assert.ifError(r.error);assert.equal(r.status,0,r.stderr||r.stdout);
  return r.stdout.trim().split('\n').map(JSON.parse);
}
try{
  fs.copyFileSync(source,agent);
  const catalogue=contrat();
  assert.equal(catalogue.action,'contrat');assert.equal(catalogue.version,1);
  for(const nom of attendus)assert(catalogue.operations.includes(nom),nom);
  const exemples={};
  const lectures=session(catalogue.operations.map(operation=>({requete:{action:'contrat',operation}})));
  assert.equal(lectures.length,catalogue.operations.length);
  for(const [i,nom] of catalogue.operations.entries()){
    assert(lectures[i].ok&&lectures[i].revision===0);
    exemples[nom]=lectures[i].rapport;
    const r=exemples[nom];
    assert.equal(r.action,'contrat');assert.equal(r.version,1);assert.equal(r.operation,nom);
    assert(['etape','session','requete'].includes(r.portee));
    assert.equal(r.schema.type,'object');assert(r.schema.properties&&typeof r.schema.properties==='object');
    assert(Array.isArray(r.schema.required));assert.equal(r.schema.additionalProperties,false);
    assert(r.exemple&&typeof r.exemple==='object'&&!Array.isArray(r.exemple));
  }
  const lot=session([{revision:0,requete:{action:'construire',etapes:[exemples.ajouter.exemple,
    exemples.matiere.exemple,exemples.catmullClark.exemple]}}]);
  assert(lot[0].ok,JSON.stringify(lot[0]));
  assert.equal(exemples.solidifier.schema.properties.constant.type,'boolean');
  assert.equal(exemples.catmullClark.schema.properties.poidsPlis.items.maximum,1);
  assert.equal(exemples.catmullClark.schema.properties.plisSommets.items.properties.poids.maximum,1);
  const torsion=exemples.regler.schema.properties.pile.items.oneOf.find(m=>m.properties.type.const==='torsion');
  assert.equal(torsion.properties.limites.maxItems,2);assert.equal(torsion.properties.origine.minItems,3);
  const sep=exemples.separer;
  assert.deepEqual(contrat('separer'),{ok:true,...sep});
  const operations=exemples.simuler.schema.properties.operation.enum;
  const cas=[
    ['plan',[],['extruderBord','deplier','circulariser']],
    ['cube',[2,3],['remplirGrille']],
    ['cube',[4,5,6,7,8,9,10,11],['relier']]
  ];
  const speciaux=cas.flatMap(c=>c[2]);
  cas.push(['cube',[],operations.filter(a=>!speciaux.includes(a))]);
  for(const [forme,faces,noms] of cas){
    const etapes=[{action:'ajouter',forme},{action:'projeterUV',objet:1,mode:'boite'}];
    if(faces.length)etapes.push({action:'supprimerFaces',objet:1,faces});
    const controles=session([{revision:0,requete:{action:'construire',etapes}},...noms.map(operation=>
      ({revision:1,requete:{...exemples[operation].exemple,action:'simuler',operation}}))]);
    assert(controles[0].ok,JSON.stringify(controles[0]));
    for(const [i,nom] of noms.entries()){
      const x=controles[i+1];
      assert(x.ok&&x.revision===1&&x.rapport.applique===false,nom+' '+JSON.stringify(x));
    }
  }
  assert(['faces','ids','selection'].some(k=>sep.schema.required.includes(k)||
    [sep.schema.oneOf,sep.schema.anyOf,sep.schema.allOf].flatMap(x=>x||[]).some(b=>b.required?.includes(k))));
  assert.equal(['faces','ids','selection'].filter(k=>Object.hasOwn(sep.exemple,k)).length,1);

  const invalide=lancer(['--contrat','operation-absente']);
  assert.notEqual(invalide.status,0);
  const ajouter={...exemples.ajouter.exemple},separer={...sep.exemple};
  const mauvais='champInconnuContrat';
  const [lecture,transaction,champ,revisionPerimee]=session([
    {revision:0,requete:{action:'contrat'}},
    {revision:0,requete:{action:'construire',etapes:[ajouter,separer]}},
    {revision:1,requete:{action:'construire',etapes:[ajouter,{...separer,[mauvais]:true}]}},
    {revision:0,requete:{action:'contrat'}}
  ]);
  assert(lecture.ok&&lecture.revision===0);
  assert(transaction.ok,JSON.stringify(transaction));assert.equal(transaction.revision,1);
  assert.equal(champ.ok,false);assert.deepEqual(champ.diagnostic,{code:'CHAMP_INCONNU',etape:2,champ:mauvais});
  assert.equal(champ.revision,1);
  assert.equal(revisionPerimee.ok,false);assert.deepEqual(revisionPerimee.diagnostic,{code:'REVISION',attendue:1});
  const malformed=lancer(['--session','--dossier',dir],'{\n');
  assert.ifError(malformed.error);assert.equal(malformed.status,0,malformed.stderr||malformed.stdout);
  assert.equal(JSON.parse(malformed.stdout).diagnostic.code,'JSON_INVALIDE');
  const etat=JSON.stringify({id:'sain',requete:{action:'etat'}});
  const flux=lancer(['--session'],' '.repeat(130000)+etat+'\n'+' '.repeat(17*1024*1024+1)+'\n'+etat);
  assert.equal(flux.status,0,flux.stderr);
  const [long,erreur,suivant]=flux.stdout.trim().split('\n').map(JSON.parse);
  assert(long.ok);assert.match(erreur.erreur,/17 Mio/);assert.deepEqual(suivant,long);
  console.log('Contrat CLI/session, exemples, transaction, non-mutation et diagnostics OK.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
