'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');

const racine=path.resolve(__dirname,'..');
const agent=path.resolve(process.env.GALBE_AGENT||path.join(racine,'dist/galbe-agent.cjs'));
const rendu=path.resolve(process.env.GALBE_RENDU||path.join(racine,'dist/galbe-rendu.cjs'));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-hdr-'));
const f=nom=>path.join(tmp,nom),lire=nom=>fs.readFileSync(f(nom));
const graphe={noeuds:[{id:'src',type:'composee'},{id:'out',type:'exposition',entree:'src',il:-1}],sortie:'out'};

function lancer(script,args,input,ok=true){
  const r=spawnSync(process.execPath,[script,...args],{cwd:tmp,input,encoding:'utf8',timeout:60000});
  assert.ifError(r.error);assert.equal(r.stderr,'');assert.equal(r.status,ok?0:1,r.stdout);
  const rapport=JSON.parse(r.stdout);assert.equal(rapport.ok,ok,r.stdout);
  if(!ok)assert(rapport.erreur);
  return rapport;
}


try{
  fs.mkdirSync(f('session'));
  fs.writeFileSync(f('requete.json'),fs.readFileSync(path.join(racine,'examples/Prisme.json')));
  lancer(agent,['--requete','requete.json','--sortie','scene.galbescene']);
  const format=['--largeur','32','--echantillons','1'];
  lancer(rendu,['scene.galbescene','--sortie','direct.png',...format]);
  lancer(rendu,['scene.galbescene','--sortie','standard.galbepasses',...format]);
  lancer(rendu,['standard.galbepasses','--sortie','standard.png']);
  assert.deepEqual(lire('standard.png'),lire('direct.png'),'passes standard v2 et rendu direct');

  const hdr=lancer(rendu,['scene.galbescene','--sortie','a.galbepasses','--lineaire',...format]);
  assert.equal(hdr.meta.hdr,true);
  assert.equal(lire('a.galbepasses').readUInt32LE(8),3);
  lancer(rendu,['a.galbepasses','--sortie','hdr.png']);
  assert.deepEqual(lire('hdr.png'),lire('standard.png'),'composition PNG HDR sans graphe');
  assert.deepEqual(lire('hdr.png'),lire('direct.png'),'composition PNG HDR et rendu direct');

  fs.writeFileSync(f('g.json'),JSON.stringify(graphe));
  lancer(rendu,['a.galbepasses','--sortie','cli.exr','--graphe','g.json']);
  lancer(rendu,['a.galbepasses','--sortie','cli.png','--graphe','g.json']);
  const demandes=[
    {action:'rendre',nom:'session.galbepasses',largeur:32,echantillons:1,lineaire:true},
    {action:'composer',source:'session.galbepasses',nom:'session.exr',graphe},
    {action:'composer',source:'session.galbepasses',nom:'session.png',graphe},
    {action:'composer',source:'session.galbepasses',nom:'occupied.png',graphe},
    {action:'composer',source:'session.galbepasses',nom:'invalid.png',graphe:{noeuds:[],sortie:'nope'}},
    {action:'composer',source:'session.galbepasses',nom:'stale.png',graphe},
    {action:'rendre',nom:'session.galbepasses',largeur:32,echantillons:1,lineaire:true},
    {action:'etat'}
  ];
  fs.writeFileSync(f('session/occupied.png'),'keep');
  const input=demandes.map((requete,id)=>JSON.stringify({id,revision:id===7?undefined:id===5?1:0,requete})).join('\n')+'\n';
  const sr=spawnSync(process.execPath,[agent,'--session','scene.galbescene','--dossier','session'],
    {cwd:tmp,input,encoding:'utf8',timeout:60000});
  assert.ifError(sr.error);assert.equal(sr.stderr,'');assert.equal(sr.status,0,sr.stdout);
  const reponses=sr.stdout.trim().split('\n').map(l=>JSON.parse(l));
  assert.deepEqual(reponses.map(r=>r.ok),[true,true,true,false,false,false,false,true],JSON.stringify(reponses));
  assert.deepEqual(reponses.map(r=>r.revision),Array(8).fill(0));
  assert.deepEqual(lire('session/session.exr'),lire('cli.exr'),'EXR graphe CLI/session');
  assert.deepEqual(lire('session/session.png'),lire('cli.png'),'PNG graphe CLI/session');
  assert.equal(lire('session/occupied.png').toString(),'keep','refus sans écrasement');
  assert(!fs.existsSync(f('session/invalid.png')));

  lancer(agent,['--vide','--sortie','base.galbescene'],JSON.stringify({action:'construire',etapes:[{action:'ajouter',forme:'cube'}]}));
  lancer(rendu,['base.galbescene','--sortie','base.galbepasses',...format]);
  for(const [nom,version] of [['base',1],['standard',2]]){
    assert.equal(lire(nom+'.galbepasses').readUInt32LE(8),version);
    assert.match(lancer(rendu,[nom+'.galbepasses','--sortie','v'+version+'.exr'],undefined,false).erreur,/HDR/);
    assert(!fs.existsSync(f('v'+version+'.exr')));
  }
  for(const args of [['scene.galbescene','--lineaire','--sortie','test.png'],['scene.galbescene','--sortie','test.exr'],
    ['a.galbepasses','--graphe','g.json','--exposition','0','--sortie','test.png'],
    ['a.galbepasses','--passe','alpha','--sortie','test.exr']])lancer(rendu,args,undefined,false);
  assert(!fs.existsSync(f('test.exr'))&&!fs.existsSync(f('test.png')));
  const avant=lire('a.galbepasses');
  lancer(rendu,['scene.galbescene','--sortie','a.galbepasses','--lineaire',...format],undefined,false);
  assert.deepEqual(lire('a.galbepasses'),avant,'capture refusée sans écraser');
  console.log('HDR v3 : identité PNG, exposition par graphe CLI/session, refus v1/v2, révisions et sorties atomiques OK.');
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
