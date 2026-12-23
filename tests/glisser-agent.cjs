'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const agent=path.resolve(process.env.GALBE_AGENT||path.join(__dirname,'../dist/galbe-agent.cjs'));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-glisser-'));
const fichier=nom=>path.join(dir,nom+'.galbescene');
const construire=(...etapes)=>({action:'construire',etapes}),exporter=nom=>({action:'exporter',nom:nom+'.galbescene'});
const lire=nom=>JSON.parse(fs.readFileSync(fichier(nom),'utf8'));
function session(lignes,initial){
  const input=lignes.map(([revision,requete],id)=>JSON.stringify({id,revision,requete})).join('\n')+'\n';
  const out=execFileSync(process.execPath,[agent,'--session',...(initial?[fichier(initial)]:[]),'--dossier',dir],{input,encoding:'utf8',timeout:30000});
  const r=out.trim().split(/\r?\n/).map(JSON.parse);assert.equal(r.length,lignes.length);return r;
}
function base(nom,id=1){const s=lire(nom),o=s.objets.find(o=>o.id===id),b=o.base;return s.bases?s.bases[b]:b}
const proche=(a,b)=>assert(Math.abs(a-b)<1e-6,`${a} ≠ ${b}`);
try{
  const init=construire({action:'ajouter',forme:'plan'},
    {action:'projeterUV',objet:1,mode:'xy'},
    {action:'attribuer',objet:1,mode:'sommets',nom:'Persistante',type:'selection',indices:[0,1],valeur:true},
    {action:'ajouter',forme:'plan',nom:'SansUV'},
    {action:'ajouter',forme:'cube',nom:'UV avec coutures'},
    {action:'projeterUV',objet:3,mode:'boite'});
  const r=session([[0,init],[1,exporter('avant')]]),avant=base('avant'),sansUV=base('avant',2);
  assert(r[0].ok&&r[0].revision===1);assert.equal(avant.uv.length,2*avant.faces.length);
  const de=0,voisins=new Set();
  for(let i=0;i<avant.faces.length;i+=3)if(Array.from(avant.faces.slice(i,i+3)).includes(de))
    for(let j=0;j<3;j++)if(avant.faces[i+j]!==de)voisins.add(avant.faces[i+j]);
  const vers=[...voisins].find(v=>Array.from({length:avant.faces.length/3},(_,f)=>f).every(f=>{
    const tri=Array.from(avant.faces.slice(f*3,f*3+3));return !tri.includes(de)||tri.includes(v);
  }));
  assert(Number.isInteger(vers),'le plan doit fournir un rail voisin commun');
  const facteur=.25,glisser={action:'glisser',mode:'sommets',objet:1,indices:[de],vers,facteur,corrigerUV:true};
  const simuler={...glisser,action:'simuler',operation:'glisser'};
  const ret=session([[0,simuler],[0,exporter('simulation')],[0,glisser],[1,exporter('apres')],
    [1,{action:'annuler'}],[2,exporter('annule')],
    [2,{...glisser,objet:2}],[2,exporter('refus-sans-uv')],
    [2,{...glisser,facteur:1}],[2,exporter('refus-facteur')],
    [2,{...glisser,vers:de}],[2,exporter('refus-rail')]],'avant');
  assert.deepEqual(ret.map(x=>x.revision),[0,0,1,1,2,2,2,2,2,2,2,2]);
  assert(ret.every((x,i)=>x.ok!==[6,8,10].includes(i)),JSON.stringify(ret));
  const apres=base('apres'),finalScene=lire('apres'),objet=finalScene.objets.find(o=>o.id===1);
  for(let k=0;k<3;k++)proche(apres.pos[3*de+k],avant.pos[3*de+k]+(avant.pos[3*vers+k]-avant.pos[3*de+k])*facteur);
  assert.deepEqual(apres.faces,avant.faces);assert.deepEqual(apres.coutures,avant.coutures);
  assert.equal(apres.uv.length,avant.uv.length);
  for(let c=0;c<apres.faces.length;c++){
    if(apres.faces[c]!==de){assert.equal(apres.uv[2*c],avant.uv[2*c]);assert.equal(apres.uv[2*c+1],avant.uv[2*c+1]);continue;}
    const f=c-c%3,coins=Array.from({length:3},(_,j)=>f+j),vc=coins.find(j=>apres.faces[j]===vers);
    assert(Number.isInteger(vc),'chaque coin déplacé doit avoir un coin rail dans son triangle');
    for(let k=0;k<2;k++)proche(apres.uv[2*c+k],avant.uv[2*c+k]+(avant.uv[2*vc+k]-avant.uv[2*c+k])*facteur);
  }
  const epingle={action:'epingler',objet:1,mode:'coins',indices:[0],marquer:true};
  const [pose,bloque,fixe]=session([[0,epingle],[1,glisser],[1,{...glisser,corrigerUV:false}]],'avant');
  assert(pose.ok&&fixe.ok);assert.equal(bloque.revision,1);assert.match(bloque.erreur,/épingl/);
  const champ=objet.base.attributs.champs.find(c=>c.nom==='Persistante');
  assert(champ);assert.deepEqual(champ.valeurs,[1,1,0,0]);
  assert.deepEqual(lire('simulation'),lire('avant'),'simulation sans mutation');
  assert.deepEqual(lire('annule'),lire('avant'),'annulation complète');
  for(const nom of ['refus-sans-uv','refus-facteur','refus-rail'])assert.deepEqual(lire(nom),lire('annule'),nom);
  assert.equal(sansUV.uv,undefined);assert.match(ret[6].erreur,/UV/i);assert.match(ret[8].erreur,/facteur|glissement/i);
  assert.match(ret[10].erreur,/voisin|rail|glissement|sommet/i);
  const cube=base('avant',3),aretes=new Set();
  for(let i=0;i<cube.faces.length;i+=3)for(const [a,b] of [[cube.faces[i],cube.faces[i+1]],
    [cube.faces[i+1],cube.faces[i+2]],[cube.faces[i+2],cube.faces[i]]])aretes.add(a<b?`${a},${b}`:`${b},${a}`);
  let ilotSansRail=false;
  for(const paire of aretes){
    const [a,b]=paire.split(',').map(Number);
    for(const [de,vers] of [[a,b],[b,a]]){
      const essai=session([[0,{...glisser,objet:3,indices:[de],vers}],[0,exporter('essai-ilot')]],'avant');
      if(!essai[0].ok&&/UV discontinus/i.test(essai[0].erreur)){
        assert.equal(essai[0].revision,0);assert.deepEqual(lire('essai-ilot'),lire('avant'));
        ilotSansRail=true;break;
      }
    }
    if(ilotSansRail)break;
  }
  assert(ilotSansRail,'une frontière d’îlot UV sans rail doit être refusée sans mutation');
  const circuit=require('../examples/Torsade.json');
  const etapes=circuit.etapes.slice();
  etapes.splice(etapes.findIndex(e=>e.action==='trajet'),0,{...glisser,indices:[1023],vers:1112,facteur:.45});
  const [essai,fait]=session([[0,{...circuit,etapes,action:'simuler',operation:'construire'}],[0,{...circuit,etapes}]]);
  assert(essai.ok&&fait.ok,essai.erreur||fait.erreur);
  assert.equal(essai.revision,0);assert.equal(fait.revision,1);
  assert.deepEqual(essai.rapport.etapes,fait.rapport.etapes);
  const mouvement=fait.rapport.etapes.find(e=>e.action==='glisser');
  assert.equal(mouvement.ilotsAvant,1);assert.equal(mouvement.ilotsApres,1);
  proche(mouvement.deplacementMm,.45);
  const pistes=fait.rapport.etapes.filter(e=>e.action==='trajet');
  assert.equal(pistes.length,8);
  proche(pistes[3].longueurMm-pistes[4].longueurMm,2*(Math.hypot(1,.45)-1));
  console.log('Glissement sommets : UV par coin, coutures, sélection persistante, simulation, annulation et refus atomiques vérifiés.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
