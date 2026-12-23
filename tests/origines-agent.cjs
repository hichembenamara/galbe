'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const agent=path.resolve(process.env.GALBE_AGENT||__dirname+'/../dist/galbe-agent.cjs');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-origines-'));
const fichier=nom=>path.join(dir,nom),scene=nom=>JSON.parse(fs.readFileSync(fichier(nom)));
function session(initial,lignes){
  const input=lignes.map(([revision,requete],id)=>JSON.stringify({id,revision,requete})).join('\n')+'\n';
  const args=[agent,'--session',...(initial?[initial]:[]),'--dossier',dir];
  const r=spawnSync(process.execPath,args,{cwd:dir,input,encoding:'utf8',timeout:30000});
  assert.ifError(r.error);assert.equal(r.status,0,r.stderr||r.stdout);
  const retours=r.stdout.trim().split('\n').map(JSON.parse);assert.equal(retours.length,lignes.length);return retours;
}
const construire=(...etapes)=>({action:'construire',etapes});
const cube=nom=>({action:'ajouter',forme:'cube',nom});
const regler=(objet,options)=>({action:'regler',objet,...options});
const exporter=nom=>({action:'exporter',nom});
const origine={action:'definirOrigine',objet:2,delta:[2,3,4]};
const deplacement={action:'deplacerGroupe',objets:[1,2],delta:[5,-3,2]};
function tourner([x,y,z],[a,b,c]){
  [a,b,c]=[a,b,c].map(v=>v*Math.PI/180);
  const yy=Math.cos(a)*y-Math.sin(a)*z,zz=Math.sin(a)*y+Math.cos(a)*z;
  const xx=Math.cos(b)*x+Math.sin(b)*zz;
  return [Math.cos(c)*xx-Math.sin(c)*yy,Math.sin(c)*xx+Math.cos(c)*yy,-Math.sin(b)*x+Math.cos(b)*zz];
}
function monde(s,o,v){
  const p=tourner(v.map((x,i)=>x*o.s[i]),o.r).map((x,i)=>x+o.p[i]);
  return o.parent?monde(s,s.objets.find(x=>x.id===o.parent),p):p;
}
function comparer(avant,apres,delta=[0,0,0]){
  assert.equal(apres.galbeScene,avant.galbeScene);
  for(const [j,a] of avant.objets.entries()){
    const b=apres.objets[j];
    assert.equal(b.id,a.id);assert.equal(b.base.pos.length,a.base.pos.length);
    for(let i=0;i<a.base.pos.length;i+=3){
      const p=monde(avant,a,a.base.pos.slice(i,i+3)),q=monde(apres,b,b.base.pos.slice(i,i+3));
      assert(Math.hypot(...q.map((v,k)=>v-p[k]-delta[k]))<1e-9);
    }
  }
}
try{
  const init=session(null,[[0,construire(cube('Parent'),regler(1,{groupe:'Équipe',p:[10,4,0],r:[0,0,25]}),
    cube('Enfant'),regler(2,{parent:1,groupe:'Équipe',visible:false,p:[0,20,0],r:[0,0,90]}),
    cube('Petit-enfant'),regler(3,{parent:2,p:[0,0,12]}))],[1,exporter('avant.galbescene')]]);
  assert(init.every(r=>r.ok),JSON.stringify(init));
  const avant=scene('avant.galbescene');
  const sim=session('avant.galbescene',[[0,{...construire(origine),action:'simuler',operation:'construire'}],
    [0,exporter('simulation.galbescene')]]);
  assert(sim.every(r=>r.ok),JSON.stringify(sim));assert.deepEqual(scene('simulation.galbescene'),avant);
  const fait=session('avant.galbescene',[[0,construire(origine)],[1,exporter('origine.galbescene')],
    [1,construire(regler(2,{rgb:[20,80,140]}))],[2,exporter('edition.galbescene')],
    [2,construire(deplacement)],[3,exporter('apres.galbescene')],[3,{action:'annuler'}],
    [4,exporter('annule.galbescene')],[4,{action:'retablir'}],[5,exporter('retabli.galbescene')]]);
  assert(fait.every(r=>r.ok),JSON.stringify(fait));
  const rapportOrigine=fait[0].rapport.etapes[0],rapportGroupe=fait[4].rapport.etapes[0];
  assert.deepEqual({objet:rapportOrigine.objet,delta:rapportOrigine.delta,enfants:rapportOrigine.enfants},
    {objet:2,delta:[2,3,4],enfants:[3]});
  assert.deepEqual({objets:rapportGroupe.objets,racines:rapportGroupe.racines,delta:rapportGroupe.delta},
    {objets:[1,2],racines:[1],delta:[5,-3,2]});
  const apresOrigine=scene('origine.galbescene');
  comparer(avant,apresOrigine);
  assert.deepEqual(apresOrigine.objets[1].p,[-3,22,4]);
  assert.deepEqual(apresOrigine.objets[2].p,[-2,-3,8]);
  const edition=scene('edition.galbescene');assert.deepEqual(edition.objets.find(o=>o.id===2).rgb,[20,80,140]);
  const apres=scene('apres.galbescene');
  comparer(avant,apres,deplacement.delta);
  assert.deepEqual(scene('annule.galbescene'),edition);assert.deepEqual(scene('retabli.galbescene'),apres);
  const refus=session('apres.galbescene',[[0,construire({...deplacement,delta:[0,0,0]})],[0,exporter('refus.galbescene')]]);
  assert(!refus[0].ok);assert.equal(refus[0].revision,0);assert.deepEqual(scene('refus.galbescene'),apres);
  const relu=session('retabli.galbescene',[[0,exporter('relecture.galbescene')]]);
  assert(relu[0].ok);assert.deepEqual(scene('relecture.galbescene'),apres);
  console.log('Origines locales, édition enfant, groupe hiérarchique masqué, simulation, annulation/rétablissement, relecture et refus atomique OK.');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
