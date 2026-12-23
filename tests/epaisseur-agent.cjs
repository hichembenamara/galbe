'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const agent=path.resolve(process.env.GALBE_AGENT||path.join(__dirname,'../dist/galbe-agent.cjs'));
const rendu=process.env.GALBE_RENDU||path.join(path.dirname(agent),'galbe-rendu.cjs');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-epaisseur-'));
const lire=nom=>fs.readFileSync(path.join(dir,nom));
const lot=(...etapes)=>({action:'construire',etapes});
const sauver=(nom,temps)=>({action:'exporter',nom,temps});
const regler=(...pile)=>({action:'regler',objet:1,pile});
const coque={type:'solidifier',actif:true,axe:'z',decalage:0,valeur:1,cles:[{t:.75,valeur:3},{t:1.75,valeur:.75}]};
const appliquer=lot({action:'appliquerPile',objet:1});
const construire=lot({action:'ajouter',forme:'plan',nom:'Plaque'},regler(coque));
const temps=[2,.375,0,1.25,1.75,.75,.375];
function session(scene,lignes){
  const messages=lignes.map(([revision,requete],id)=>JSON.stringify({id,revision,requete})).join('\n')+'\n';
  const brut=execFileSync(process.execPath,[agent,'--session',...(scene?[scene+'.galbescene']:[]),'--dossier','.'],
    {cwd:dir,input:messages,encoding:'utf8',timeout:30000});
  const resultats=brut.trim().split('\n').map(JSON.parse);
  assert.equal(resultats.length,lignes.length);
  for(const [id,[revision,requete,attendu]] of lignes.entries()){
    const r=resultats[id];
    assert.equal(r.id,id);assert.equal(r.ok,attendu!==false,r.erreur||JSON.stringify(requete));
    assert.equal(r.revision,attendu===false?revision:attendu);
  }
}
function obj(prefixe,i){
  const lignes=lire(prefixe+i+'.obj').toString().split('\n');
  const sommets=lignes.filter(l=>l.startsWith('v ')).map(l=>l.trim().split(/\s+/).slice(1).map(Number));
  assert.equal(sommets.length,8);assert.equal(lignes.filter(l=>l.startsWith('f ')).length,12);
  return sommets;
}
function image(scene,t){
  const nom=scene+t+'.png';
  execFileSync(process.execPath,[rendu,scene+'.galbescene','--temps',String(t),'--sortie',nom,'--vue','iso',
    '--largeur','128','--echantillons','1'],{cwd:dir,timeout:30000});
  const png=lire(nom);assert.equal(png.readUInt32BE(16),128);return png;
}
const echantillons=(rev,prefixe)=>temps.map((t,i)=>[rev,sauver(prefixe+i+'.obj',t),rev]);
try{
  session(null,[[0,{...construire,action:'simuler',operation:'construire'},0],
    [0,construire,1],[1,sauver('animee.galbescene'),1]]);
  const scene=JSON.parse(lire('animee.galbescene'));
  const api=require(agent),cache=new Map(),initial=api.lireScene(lire('animee.galbescene').toString());
  function pose(s,t){
    const p=api.evaluerScene(s,t,0,cache)[0].pos.slice();
    assert.deepEqual(p,api.evaluerScene(s,t)[0].pos);
    return p;
  }
  const depart=pose(initial,0),cuite=cache.get(1).cuite;
  assert(cuite&&cuite.formes.length===1);
  assert.notDeepEqual(pose(initial,1.2),depart);assert.deepEqual(pose(initial,0),depart);
  assert.equal(cache.get(1).cuite,cuite);
  const autre=api.traiterOrdre(initial,lot(regler({...coque,decalage:1}))).scene;
  assert.notDeepEqual(pose(autre,0),depart);assert.notEqual(cache.get(1).cuite,cuite);
  assert.deepEqual(pose(initial,0),depart);
  assert.equal(scene.galbeScene,19);assert.deepEqual(scene.objets[0].pile,[coque]);
  const invalides=[[],[{t:0,valeur:1}],[{t:11,valeur:1}],[{t:1,valeur:0}],[{t:1,valeur:-1}],
    [{t:1,valeur:1},{t:.5,valeur:1}],[{t:1,valeur:1},{t:1,valeur:2}],
    [{t:1,valeur:1},{t:1+1e-10,valeur:2}],Array.from({length:301},(_,i)=>({t:(i+1)/100,valeur:1}))];
  const refus=invalides.map(cles=>[0,lot(regler({...coque,cles})),false]);
  session('animee',[...refus,[0,lot(regler({...coque,valeur:'2'})),false],[0,lot(regler(coque,coque)),false],
    [0,lot(regler(coque,{type:'catmullClark',axe:'z',actif:true,valeur:1})),false],
    [0,sauver('relue.galbescene'),0],...echantillons(0,'pile'),
    [0,appliquer,1],[1,sauver('realisee.galbescene'),1],
    [1,{action:'annuler'},2],[2,sauver('annulee.galbescene'),2]]);
  for(const nom of ['relue','annulee'])assert.deepEqual(JSON.parse(lire(nom+'.galbescene')),scene);
  const piece=JSON.parse(lire('realisee.galbescene')).objets[0];
  assert.deepEqual(piece.pile,[]);assert(piece.formes.length>0&&piece.mouvement);
  session('realisee',[...echantillons(0,'forme'),[0,sauver('realisee.glb'),0]]);
  temps.forEach((t,i)=>{
    const epaisseur=t<=.75?1+2*t/.75:t<=1.75?3-2.25*(t-.75):.75;
    const pile=obj('pile',i),forme=obj('forme',i);
    for(const [j,p] of pile.entries()){
      assert(Math.abs(p[2]-(j<4?1:-1)*epaisseur/2)<1e-5,'épaisseur à '+t);
      p.forEach((x,k)=>assert(Math.abs(x-forme[j][k])<1e-5,'forme à '+t));
    }
  });
  const glb=lire('realisee.glb'),g=JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12)));
  assert(g.meshes[0].primitives[0].targets.length>0);
  assert(g.animations.some(a=>a.channels.some(c=>c.target.path==='weights')));
  const haute=image('animee',.75);
  assert.deepEqual(image('realisee',.75),haute);
  assert.notDeepEqual(image('animee',1.75),haute);
  console.log('Épaisseur V19, évaluations hors ordre, réalisation animée, poids GLB et PNG vérifiés.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
