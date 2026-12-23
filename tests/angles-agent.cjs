'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const agent=path.resolve(process.env.GALBE_AGENT||path.join(__dirname,'../dist/galbe-agent.cjs'));
const {traiterOrdre,lireScene,ecrireScene,evaluerScene}=require(agent);
const dossier=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-angles-'));

function importer(nom,obj){
  fs.writeFileSync(path.join(dossier,nom+'.obj'),obj);
  const input=JSON.stringify({id:1,revision:0,requete:{action:'exporter',nom:nom+'.galbescene'}})+'\n';
  const retour=JSON.parse(execFileSync(process.execPath,[agent,'--session',nom+'.obj','--dossier','.'],
    {cwd:dossier,input,encoding:'utf8'}));
  assert.equal(retour.ok,true,retour.erreur);
  return lireScene(fs.readFileSync(path.join(dossier,nom+'.galbescene'),'utf8'));
}
const construire=(scene,etape)=>traiterOrdre(scene,{action:'construire',etapes:[etape]});
const etape={action:'solidifier',objet:1,epaisseur:1,decalage:0,constant:true};
const mod={type:'solidifier',actif:true,axe:'z',valeur:1,decalage:0,constant:true,cles:[{t:1,valeur:1.5}]};
const regler=m=>({action:'regler',objet:1,pile:[m]});
function mesurer(pos,epaisseur){
  assert.equal(pos.length,24);
  for(const [indices,y,z] of [[[0,1,2],-1,2],[[1,0,3],3,1]]){
    for(const cote of [0,1])for(const i of indices){
      const k=3*(4*cote+i);
      const distance=(y*pos[k+1]+z*pos[k+2])/Math.hypot(y,z);
      const attendu=(cote===0?1:-1)*epaisseur/2;
      assert(Math.abs(distance-attendu)<1e-6,`sommet ${i}, côté ${cote}, distance ${distance}, attendu ${attendu}`);
    }
  }
}
try{
  const pli=importer('pli','v 0 0 0\nv 3 0 0\nv 0.2 2 1\nv 2.7 -1 3\nf 1 2 3\nf 2 1 4\n');
  const direct=construire(pli,etape);
  assert.equal(direct.rapport.etapes[0].constant,true);
  mesurer(direct.scene.objets[1].base.pos,1);
  assert.throws(()=>construire(pli,{...etape,constant:'true'}),/booléen/i);
  assert.throws(()=>construire(pli,regler({...mod,constant:1})),/constant|booléen/i);
  const pile=construire(pli,regler(mod)).scene;
  const relue=lireScene(ecrireScene(pile));
  assert.equal(relue.galbeScene,20);
  assert.deepEqual(relue.objets[0].pile,[mod]);
  const appliquee=lireScene(ecrireScene(construire(relue,{action:'appliquerPile',objet:1}).scene));
  assert.deepEqual(appliquee.objets[0].pile,[]);
  for(const t of [0,.5,1])for(const scene of [pile,relue,appliquee]){
    mesurer(evaluerScene(scene,t)[0].pos,1+.5*t);
  }
  const pyramide=importer('pyramide','v 0 0 2\nv -2 -1 0\nv 2 -1 0\nv 2 1 0\nv -2 1 0\nf 1 2 3\nf 1 3 4\nf 1 4 5\nf 1 5 2\nf 2 4 3\nf 2 5 4\n');
  assert.throws(()=>construire(pyramide,etape),/plans incompatibles/i);
  assert.throws(()=>construire(pyramide,regler(mod)),/plans incompatibles/i);
  console.log('Angles asymétriques, deux plans, pile V20 relue et appliquée aux trois instants, refus vérifiés.');
}finally{fs.rmSync(dossier,{recursive:true,force:true})}
