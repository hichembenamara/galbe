'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const dossier=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-chromie-'));
const agent=path.resolve(process.env.GALBE_AGENT||__dirname+'/../dist/galbe-agent.cjs');
const rendu=path.resolve(process.env.GALBE_RENDU||__dirname+'/../dist/galbe-rendu.cjs');
const lire=nom=>fs.readFileSync(path.join(dossier,nom));
const exemple=nom=>JSON.parse(fs.readFileSync(path.join(__dirname,'../examples',nom+'.json')));
function session(lignes){
  const input=lignes.map(([revision,requete],id)=>JSON.stringify({id,revision,requete})).join('\n')+'\n';
  const ret=execFileSync(process.execPath,[agent,'--session','--dossier',dossier],
    {input,encoding:'utf8',cwd:dossier,maxBuffer:4e6}).trim().split('\n').map(JSON.parse);
  assert.equal(ret.length,lignes.length);
  return ret;
}
const construire=(...etapes)=>({action:'construire',etapes}),exporter=nom=>({action:'exporter',nom});
const colorer={action:'colorer',objet:1,nom:'Face'};
const coin=valeur=>({action:'attribuer',objet:1,nom:'Face',mode:'coins',type:'vecteur',indices:[0],valeur});
try{
  const pile=[{type:'subdiviser',actif:true,axe:'x',valeur:1},{type:'miroir',actif:true,axe:'x',valeur:0}];
  const r=session([
    [0,construire({action:'ajouter',forme:'cube'},{...colorer,mode:'coins'},coin([1,0,0]),{action:'regler',objet:1,pile})],
    [1,exporter('avant.galbescene')],[1,exporter('cube.glb')],
    [1,{action:'rendre',nom:'cube.galbepasses',largeur:64,echantillons:1}],
    [1,construire(coin([1,2,1]))],[1,exporter('apres.galbescene')],
    [1,construire({...colorer,nom:null})],[2,exporter('neutre.galbescene')],
    [2,{action:'annuler'}],[3,exporter('restaure.galbescene')]
  ]);
  r.forEach((v,i)=>{assert.equal(v.ok,i!==4,v.erreur);assert.equal(v.revision,[1,1,1,1,1,1,2,2,3,3][i])});
  assert.match(r[4].erreur,/couleur active/);
  assert.equal(r[3].rapport.meta.galbeScene,15);
  assert.deepEqual(lire('avant.galbescene'),lire('apres.galbescene'));
  assert.deepEqual(lire('avant.galbescene'),lire('restaure.galbescene'));
  const avant=JSON.parse(lire('avant.galbescene')),neutre=JSON.parse(lire('neutre.galbescene'));
  assert.equal(neutre.objets[0].couleurActive,undefined);
  assert.deepEqual(avant.bases,neutre.bases);
  const cli=(outil,...args)=>execFileSync(process.execPath,[outil,...args],{cwd:dossier});
  cli(rendu,'avant.galbescene','--largeur','64','--echantillons','1','--sortie','direct.png');
  cli(rendu,'cube.galbepasses','--sortie','reprise.png');
  assert.deepEqual(lire('direct.png'),lire('reprise.png'));
  const cube=lire('cube.glb'),doc=JSON.parse(cube.toString('utf8',20,20+cube.readUInt32LE(12)));
  const p=doc.meshes[0].primitives[0],a=doc.accessors[p.attributes.COLOR_0];
  const debut=28+cube.readUInt32LE(12)+doc.bufferViews[a.bufferView].byteOffset+(a.byteOffset||0);
  const vert=Array.from({length:a.count},(_,i)=>cube.readFloatLE(debut+12*i+4));
  assert.equal(doc.accessors[p.indices].count,96*3);
  assert.deepEqual([...new Set(vert)].sort(),[0,.5,1]);
  // Le rendu propage les couleurs mais les épingles restent sur le maillage éditable.
  const epingles=session([
    [0,construire({action:'ajouter',forme:'cube'},{action:'projeterUV',objet:1,mode:'boite'},
      {action:'epingler',objet:1,mode:'coins',indices:[0],marquer:true},
      {action:'attribuer',objet:1,nom:'Face',mode:'coins',type:'vecteur',tous:true,valeur:[1,1,1]},coin([1,0,0]))],
    [1,exporter('v7.galbescene')],[1,exporter('v7.glb')],
    [1,construire(colorer,{action:'regler',objet:1,pile})],[2,exporter('epingle.galbescene')],
    [2,construire({action:'appliquerPile',objet:1})],[2,exporter('encore.galbescene')]
  ]);
  epingles.forEach((v,i)=>assert.equal(v.ok,i!==5,v.erreur));
  assert.match(epingles[5].erreur,/épingles/);
  assert.equal(JSON.parse(lire('v7.galbescene')).galbeScene,7);
  assert.ok(!lire('v7.glb').includes('COLOR_0'));
  assert.equal(JSON.parse(lire('epingle.galbescene')).bases[0].epingles[0],1);
  assert.deepEqual(lire('epingle.galbescene'),lire('encore.galbescene'));
  cli(rendu,'epingle.galbescene','--largeur','64','--echantillons','1','--sortie','epingle.png');
  assert.ok(lire('epingle.png').equals(lire('direct.png')),'Le rendu change sur le cube épinglé');
  const main=session([[0,exemple('Geste')],[1,exemple('Chromie')],[2,exporter('main.galbescene')],[2,exporter('main.glb')]]);
  for(const v of main)assert.ok(v.ok,v.erreur);
  assert.equal(main[1].rapport.etapes[1].modifies,13751);
  cli(agent,'main.glb','--sortie','retour.galbescene');
  const src=JSON.parse(lire('main.galbescene')),dst=JSON.parse(lire('retour.galbescene'));
  for(const s of [src,dst]){
    assert.equal(s.galbeScene,15);assert.equal(s.objets[0].squelette.os.length,21);
    assert.equal(s.objets[0].formes.length,1);assert.ok(s.objets[0].mouvement);
    assert.equal(s.bases[0].faces.length,84756);
  }
  const couche=s=>s.bases[0].attributs.champs.find(c=>c.nom===s.objets[0].couleurActive);
  const x=couche(src),y=couche(dst);
  assert.equal(x.mode,'sommets');assert.equal(y.mode,'coins');
  assert.equal(x.valeurs.length,3*14128);assert.equal(y.valeurs.length,3*84756);
  src.bases[0].faces.forEach((v,i)=>{
    for(let k=0;k<3;k++)assert.equal(y.valeurs[3*i+k],Math.fround(x.valeurs[3*v+k]));
  });
  console.log('Chromie OK · 84 756 coins, 21 os, forme, modificateurs, passes et annulation');
}finally{fs.rmSync(dossier,{recursive:true,force:true})}
