const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const moteur = path.resolve(process.env.GALBE_AGENT || path.join(__dirname,'../dist/galbe-agent.cjs'));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'galbe-squelette-'));
const fichier = nom => path.join(tmp,nom+'.galbescene');
const lire = nom => JSON.parse(fs.readFileSync(fichier(nom),'utf8'));
const lot = (...etapes) => ({action:'construire',etapes});
const sauver = nom => ({action:'exporter',nom:nom+'.galbescene'});
const cube = {action:'ajouter',forme:'cube'};
const attribut = {action:'attribuer',objet:1,mode:'sommets',nom:'repere',type:'selection',indices:[0],valeur:true};
const osTest = [
  {nom:'A',parent:-1,tete:[0,0,0],queue:[10,0,0],rayon:6,cles:[]},
  {nom:'B',parent:0,tete:[10,0,0],queue:[20,0,0],rayon:4,cles:[]}
];
const lier = {action:'lier',objet:1,os:osTest};
const articuler = {action:'articuler',objet:1,os:0,cles:[{t:0,r:[0,0,0]},{t:1,r:[0,0,90]}]};
const peser = {action:'peser',objet:1,selection:'repere',attendu:1,influences:[{os:0,poids:1}]};
const mesurer = {action:'mesurerPose',objet:1,temps:1,sommets:[0]};
const chaine = {chaine:[0,1],pole:[0,10,0],force:1,cibles:[{t:0,p:[20,0,0]},{t:1,p:[30,0,0]}]};
const ik = {action:'cinematiqueOs',objet:1,ik:[chaine]};
const seuil = {...mesurer,temps:0,fin:1,cadence:10,maxMm:10.001};
const delier = {action:'delier',objet:1};

function session(initiale, lignes) {
  const essais = lignes.map(([revision,requete,,controles],id) => ({id,revision,requete,controles}));
  const r = spawnSync(process.execPath,[moteur,'--session',...(initiale?[fichier(initiale)]:[]),'--dossier',tmp],{
    input:essais.map(l=>JSON.stringify(l)).join('\n')+'\n',encoding:'utf8',timeout:45000
  });
  assert.equal(r.status,0,r.stderr || r.stdout);
  const a = r.stdout.trim().split('\n').map(l=>JSON.parse(l));
  assert.equal(a.length,lignes.length);
  for (const [i,v] of a.entries()) {
    const [revision,,attendu] = lignes[i];
    assert.equal(v.id,i);
    if (attendu instanceof RegExp) {
      assert.equal(v.ok,false,JSON.stringify(v));
      assert.match(v.erreur,attendu);
      assert.equal(v.revision,revision);
    } else {
      assert.equal(v.ok,true,JSON.stringify(v));
      assert.equal(v.revision,attendu);
    }
  }
  return a.map(v=>v.rapport);
}

try {
  session(null,[[0,lot(cube,attribut),1],[1,sauver('v7'),1]]);
  const v7 = lire('v7'), origine = v7.objets[0].base;
  assert.equal(v7.galbeScene,7);
  const rapports = session('v7',[
    [0,lot(lier,{action:'enveloppes',objet:1,exposant:4,rayons:[5,9]},articuler,peser),1],
    [1,sauver('lie'),1],[1,mesurer,1],
    [1,lot({...peser,attendu:2}),/./],
    [1,lot({...articuler,os:1}, {action:'extruder',objet:1,faces:[2,3],distance:1}),/squelette|articul|lié/i],
    [1,lot({action:'regler',objet:1,pile:[{type:'reseau',axe:'x',valeur:2,actif:true}]}),/pile|squelette/i],
    [1,lot(ik),/seuil/i,[{...seuil,maxMm:9.99}]],
    [1,sauver('refus'),1],[1,lot(ik),2,[seuil]],[2,seuil,2],
    [2,{action:'annuler'},3],[3,sauver('annule'),3],[3,{action:'retablir'},4],[4,seuil,4]
  ]);
  const v9 = lire('lie'), rig = v9.objets[0].squelette;
  assert.equal(v9.galbeScene,9);
  assert.deepEqual(v9.bases,[origine]);
  assert.equal(v9.objets[0].base,0);
  assert.equal(rig.exposant,4);
  assert.deepEqual(rig.os.map(b=>b.rayon),[5,9]);
  for (const nom of ['refus','annule']) assert.deepEqual(lire(nom),v9);
  const [x,y,z] = origine.pos, sommet = rapports[2].sommets[0];
  assert.deepEqual(sommet.indices,[0,0,0,0]);
  assert.deepEqual(sommet.poids,[1,0,0,0]);
  assert.ok(Math.hypot(sommet.p[0]+y,sommet.p[1]-x,sommet.p[2]-z)<1e-5);
  assert.equal(rapports[9].echantillons,11);
  assert.ok(Math.abs(rapports[9].maxMm-10)<1e-5);
  assert.deepEqual(rapports[13],rapports[9]);

  const poses = session('lie',[[0,{...mesurer,sommets:Array.from({length:origine.pos.length/3},(_,i)=>i)},0],
    [0,lot({...delier,figer:true,temps:1}),1],[1,sauver('fige'),1],
    [1,{action:'annuler'},2],[2,lot(delier),3],[3,sauver('repos'),3]]);
  const fige = lire('fige');
  assert.equal(fige.galbeScene,8);
  assert.equal(fige.prochainObjet,v9.prochainObjet);
  const baseFigee = fige.bases[fige.objets[0].base];
  assert.equal(fige.objets[0].squelette,undefined);
  assert.deepEqual(baseFigee.attributs,origine.attributs);
  for (const {i,p} of poses[0].sommets)
    assert.ok(Math.hypot(...p.map((v,j)=>v-baseFigee.pos[3*i+j]))<1e-5);
  const repos = lire('repos');
  assert.deepEqual(repos.bases,[origine]);
  assert.deepEqual({...repos.objets[0],base:origine},v7.objets[0]);

  const graphe = {action:'graphe',noeuds:[{id:'a',type:'primitive',forme:'cube'},
    {id:'b',type:'lineaire',entree:'a',nombre:2,pas:[10,0,0]}],sortie:'b'};
  session(null,[[0,lot(graphe,cube),1],[1,sauver('v8'),1]]);
  const v8 = lire('v8');
  assert.equal(v8.galbeScene,8);
  assert.deepEqual(v8.objets.map(o=>o.base),[0,0,1]);
  session('v8',[[0,lot({...lier,objet:3}),1],[1,sauver('instances'),1]]);
  assert.deepEqual(lire('instances').bases,v8.bases);
  session('instances',[[0,lot({...delier,objet:3}),1],[1,sauver('retour-v8'),1]]);
  assert.deepEqual(lire('retour-v8'),v8);

  for (const [nom,corrompre] of Object.entries({
    parent:r=>{r.os[1].parent=1}, longueur:r=>r.poids.pop(),
    poids:r=>{r.poids[0]=.5}, indice:r=>{r.indices[0]=64}
  })) {
    const doc = structuredClone(v9);
    corrompre(doc.objets[0].squelette);
    fs.writeFileSync(fichier(nom),JSON.stringify(doc));
    const sortie = fichier('invalide');
    const r = spawnSync(process.execPath,[moteur,fichier(nom),'--sortie',sortie],{encoding:'utf8'});
    assert.equal(r.status,1,r.stderr || r.stdout);
    assert.equal(JSON.parse(r.stdout).ok,false);
    assert.equal(fs.existsSync(sortie),false);
  }
  console.log('Sessions squelette V9, poids, pose, IK, historique, corruption et reprises V7/V8 OK.');
} finally {
  fs.rmSync(tmp,{recursive:true,force:true});
}
