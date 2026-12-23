const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {execFileSync} = require('node:child_process');
const agent = path.resolve(process.env.GALBE_AGENT || path.join(__dirname,'../dist/galbe-agent.cjs'));
const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-garniture-'));
const fichier = nom => path.join(dir,nom+'.galbescene');
const lire = nom => JSON.parse(fs.readFileSync(fichier(nom)));
const sauver = nom => ({action:'exporter',nom:nom+'.galbescene'});
const construire = (...etapes) => ({action:'construire',etapes});
const simuler = (...etapes) => ({action:'simuler',operation:'construire',etapes});

function session(initiale,lignes) {
  const input = lignes.map(([revision,requete],id)=>JSON.stringify({id,revision,requete})).join('\n')+'\n';
  const args = [agent,'--session',...(initiale?[fichier(initiale)]:[]),'--dossier',dir];
  const sortie = execFileSync(process.execPath,args,{input,encoding:'utf8',timeout:20000});
  const rapports = sortie.trim().split('\n').map(l=>JSON.parse(l));
  assert.equal(rapports.length,lignes.length);
  for(const [i,v] of rapports.entries()) {
    const [revision,,attendu] = lignes[i], refus = attendu instanceof RegExp;
    assert.equal(v.id,i);
    assert.equal(v.ok,!refus,JSON.stringify(v));
    assert.equal(v.revision,refus?revision:attendu??revision);
    if(refus)assert.match(v.erreur,attendu);
  }
  return rapports.map(v=>v.rapport?.etapes?.[0]);
}

try {
  const sphere = {action:'ajouter',forme:'sphere',segments:12};
  const cube = {action:'ajouter',forme:'cube'};
  session(null,[[0,construire(sphere,cube),1],[1,sauver('nue')]]);
  const {pos,faces} = lire('nue').objets[0].base;
  const indices = Array.from({length:pos.length/3},(_,i)=>i);
  const valeurs = indices.map(i=>Math.max(0,pos[i*3+2]/15));
  const masque = {action:'attribuer',objet:1,mode:'sommets',nom:'nord',type:'nombre',indices,valeurs};
  const semis = {action:'garnir',type:'instances',objet:1,modele:2,nombre:16,graine:17,rotation:90,variation:.4};
  const fibres = {action:'garnir',type:'fibres',objet:1,nombre:16,graine:17};
  const local = {...semis,densite:'nord'};
  const deformer = objet => ({action:'regler',objet,pile:[{type:'reseau',axe:'x',valeur:2,actif:true}]});
  const [,,plein,court,long,autre,pelisse] = session('nue',[
    [0,construire(masque),1],[1,sauver('origine')],
    [1,simuler(semis)],[1,simuler(local)],[1,simuler({...local,nombre:40})],
    [1,simuler({...local,graine:18})],[1,simuler({...fibres,densite:'nord'})],
    [1,sauver('simulation')],
    [1,construire({...fibres,nombre:6000}),/budget de triangles/i],
    [1,construire({...semis,nombre:63}),/64 objets/],
    [1,construire({...semis,longueur:1}),/champ inconnu.*longueur/],
    [1,construire(deformer(1),local),/Étape 2.*Support existant/],
    [1,construire(deformer(2),local),/Étape 2.*modèle sans pile/],
    [1,construire({...masque,valeurs:indices.map(()=>0)},local),/Étape 2.*aucune racine/i],
    [1,construire(cube,{...local,attendu:0},cube),/Étape 2.*racines inattendu/],
    [1,sauver('refus')]
  ]);
  assert.deepEqual(lire('simulation'),lire('origine'));
  assert.deepEqual(lire('refus'),lire('origine'));
  assert.equal(plein.racines,16);
  assert(plein.apercu.some(r=>r.p[2]<-5));
  assert(court.racines>0 && court.racines<plein.racines && long.racines>court.racines);
  assert.deepEqual(court.apercu,long.apercu.filter(r=>r.rang<16));
  assert.notDeepEqual(court.apercu.map(r=>r.p),autre.apercu.map(r=>r.p));
  assert.deepEqual(pelisse.apercu,court.apercu);
  for(const r of long.apercu) {
    const triangle = faces.slice(3*r.face,3*r.face+3);
    const interpoler = f => triangle.reduce((s,i,k)=>s+r.poids[k]*f(i),0);
    assert(r.p[2]>0 && r.densite>0);
    assert(Math.abs(r.densite-interpoler(i=>valeurs[i]))<1e-10);
    for(let k=0;k<3;k++)assert(Math.abs(r.p[k]-interpoler(i=>pos[3*i+k]))<1e-9);
  }
  for(const {rang,p,face} of court.apercu) {
    assert.equal(face,plein.apercu[rang].face);
    assert.deepEqual(p,plein.apercu[rang].p);
  }
  const [fait] = session('origine',[
    [0,construire({...local,attendu:court.racines}),1],[1,sauver('semis')],
    [1,{action:'annuler'},2],[2,sauver('annule')]
  ]);
  assert.deepEqual(fait,court);
  assert.deepEqual(lire('annule'),lire('origine'));
  session('semis',[[0,sauver('relu')]]);
  const relu = lire('relu');
  assert.deepEqual(relu,lire('semis'));
  assert.equal(relu.bases.length,2);
  assert.equal(relu.objets.length,2+court.racines);
  for(const [i,copie] of relu.objets.slice(2).entries()) {
    assert.equal(copie.id,court.ids[i]);
    assert.equal(copie.parent,1);
    assert.equal(copie.base,relu.objets[1].base);
    assert.deepEqual(copie.p,court.apercu[i].p);
  }
  console.log('Garnissage sur sphère, densité, graines, instances relues, refus et annulation vérifiés.');
} finally {
  fs.rmSync(dir,{recursive:true,force:true});
}
