// Éclairage de la même optique avant et après sauvegarde. Comparer les PNG, hors profil d’écran.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-hdr-'));
const agent=path.resolve(process.env.GALBE_AGENT||__dirname+'/../dist/galbe-agent.cjs');
const lire=nom=>fs.readFileSync(path.join(tmp,nom));
function session(s,source){
  const output=execFileSync(process.execPath,[agent,'--session',...source?[source]:[],'--dossier','.'],{
    cwd:tmp,encoding:'utf8',input:s.map(([revision,requete],id)=>JSON.stringify({id,revision,requete})).join('\n')+'\n'
  });
  const resultats=output.trim().split('\n').map(l=>JSON.parse(l));
  assert.equal(resultats.length,s.length);
  for(const [i,r] of resultats.entries()){
    const [revision,q,refus=false]=s[i];
    assert.equal(r.id,i);
    assert.equal(r.ok,!refus,r.erreur||'Refus attendu');
    assert.equal(r.revision,revision+(!refus&&q.action==='construire'?1:0));
  }
  return resultats.map(r=>r.rapport);
}
const prisme=require('../examples/Prisme.json'),plateau=prisme.etapes.at(-1).plateau;
const {hdr}=plateau.environnement;
const poser=(environnement)=>({action:'construire',etapes:[{action:'plateau',plateau:{...plateau,environnement}}]});
const modifier=(options)=>poser({...plateau.environnement,...options});
const image=(nom,echantillons=1)=>({action:'rendre',nom,largeur:96,echantillons});
const exporter=nom=>({action:'exporter',nom});
const constant=Buffer.concat([Buffer.from('#?RGBE\nFORMAT=32-bit_rle_rgbe\n\n-Y 4 +X 8\n'),
  Buffer.from(Array(32).fill([128,128,128,129]).flat())]).toString('base64');
const ciel={rgb:[100,152,211],sol:true,intensite:.6};
try{
  const invalide=Buffer.from(hdr,'base64').subarray(0,-1).toString('base64');
  const cas=[{hdr:''},{hdr:null},{hdr:hdr+' '},{hdr:invalide},{hdr:'https://example.invalid/panorama.hdr'},
    {rotation:361},{rotation:'15'},{rotation:null},{hdr:undefined,rotation:0}];
  const [simulation,construction,inspection]=session([
    [0,{...prisme,action:'simuler',operation:'construire'}],[0,prisme],[1,{action:'inspecter'}],
    [1,exporter('prisme.galbescene')],[1,image('initial.png')],[1,exporter('prisme.glb')],
    ...cas.map(o=>[1,modifier(o),true]),[1,exporter('apres.galbescene')],
    [1,modifier({rotation:0})],[2,image('zero.png')],[2,modifier({rotation:360})],[3,image('tour.png')],
    [3,modifier({rotation:90})],[4,image('quart.png')],
    [4,poser(ciel)],[5,image('plat.png')],[5,poser({...ciel,hdr:constant})],[6,image('uniforme.png')]
  ]);
  assert.deepEqual(simulation.etapes,construction.etapes);
  assert.equal(construction.trianglesEvalues,15196);
  assert.equal(inspection.objets.length,24);
  assert.equal(inspection.objets.filter(o=>o.opacite<1).length,4);
  assert.deepEqual(inspection.plateau.environnement.hdr,{largeur:96,hauteur:48,octets:Buffer.from(hdr,'base64').length});
  assert.deepEqual(lire('prisme.galbescene'),lire('apres.galbescene'));
  const source=JSON.parse(lire('prisme.galbescene'));
  assert.equal(source.galbeScene,12);
  assert.equal(source.plateau.environnement.hdr,hdr);
  fs.writeFileSync(path.join(tmp,'studio.hdr'),Buffer.from(constant,'base64'));
  execFileSync(process.execPath,[agent,'prisme.galbescene','--hdr','studio.hdr','--sortie','ancien.galbescene'],{cwd:tmp});
  const change=JSON.parse(lire('ancien.galbescene'));
  assert.deepEqual(change.plateau,{...plateau,environnement:{...plateau.environnement,hdr:constant}});
  assert.deepEqual(change.objets,source.objets);
  execFileSync(process.execPath,[agent,'--creer','cube','--hdr','studio.hdr','--sortie','cube.galbescene'],{cwd:tmp});
  const seule=JSON.parse(lire('cube.galbescene'));
  assert.equal(seule.galbeScene,12);
  assert.deepEqual(seule.plateau.environnement,{rgb:[255,255,255],intensite:1,sol:false,hdr:constant});
  assert.deepEqual(lire('tour.png'),lire('zero.png'));
  assert(!lire('quart.png').equals(lire('zero.png')));
  assert.deepEqual(lire('plat.png'),lire('uniforme.png'));
  session([[0,image('repris.png')],[0,image('prise.galbepasses')],
    [0,{action:'composer',source:'prise.galbepasses',nom:'compose.png'}]],'prisme.galbescene');
  assert.deepEqual(lire('repris.png'),lire('initial.png'));
  assert.deepEqual(lire('repris.png'),lire('compose.png'));
  const [retour]=session([[0,{action:'inspecter'}]],'prisme.glb');
  assert.equal(retour.plateau.environnement,undefined);
  assert.equal(retour.plateau.lumieres.length,3);
  assert(retour.plateau.lumieres.every(l=>l.rayon===undefined&&l.angle===undefined));
  const alpha=l=>l.objets.map(o=>o.opacite).filter(x=>x!==undefined).sort();
  assert.deepEqual(alpha(retour),alpha(inspection));
  console.log('Prisme HDR, rotations, ciel constant, opacités GLB, passes et refus atomiques OK.');
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
