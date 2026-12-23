const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const agent=path.resolve(process.env.GALBE_AGENT||path.join(__dirname,'../dist/galbe-agent.cjs'));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-courbure-'));
const fichier=nom=>path.join(dir,nom+'.galbescene');
const lire=nom=>JSON.parse(fs.readFileSync(fichier(nom),'utf8'));
const sauver=nom=>({action:'exporter',nom:nom+'.galbescene'});
const construire=(...etapes)=>({action:'construire',etapes});

function session(initiale,lignes){
  const input=lignes.map(([revision,requete],id)=>JSON.stringify({id,revision,requete})).join('\n')+'\n';
  const sortie=execFileSync(process.execPath,[agent,'--session',...(initiale?[fichier(initiale)]:[]),'--dossier',dir],
    {input,encoding:'utf8',timeout:30000});
  const retours=sortie.trim().split('\n').map(l=>JSON.parse(l));
  assert.equal(retours.length,lignes.length);
  for(const [i,r] of retours.entries()){
    const [revision,,attendu]=lignes[i],refus=attendu instanceof RegExp;
    assert.equal(r.id,i);assert.equal(r.ok,!refus,JSON.stringify(r));
    assert.equal(r.revision,refus?revision:attendu??revision);
    if(refus)assert.match(r.erreur,attendu);
  }
  return retours.map(r=>r.rapport?.etapes?.[0]);
}

const proche=(a,b)=>assert(Math.abs(a-b)<1e-8,`${a} ≠ ${b}`);
const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
try{
  const grille={action:'fabriquer',recette:'@ grille 5 5 40 40'};
  const courbure={action:'champ',objet:1,nom:'Courbure',source:{type:'courbure'},plage:[-0.5,0.5]};
  const base=[grille,{action:'deplacer',objet:1,mode:'sommets',indices:[12],delta:[0,0,-8]},
    {action:'regler',objet:1,p:[13,-7,4],r:[0,0,31],s:[1.5,0.75,2]},
    {action:'ajouter',forme:'cube',nom:'Modele'}];
  session(null,[[0,construire(...base),1],[1,sauver('nu')]]);
  const [champ]=session('nu',[[0,construire(courbure),1],[1,sauver('support')]]);
  assert(champ.min<.5&&champ.max>.5,`courbure signée attendue : ${JSON.stringify(champ)}`);

  const garnir=(type,options={})=>({action:'garnir',type,objet:1,...(type==='instances'?{modele:2}:{}),
    nombre:12,graine:281,densite:'Courbure',...options});
  const [plein,espaces,repetes,fibres,fibresEspace]=session('support',[
    [0,{action:'simuler',operation:'construire',etapes:[garnir('instances')]}],
    [0,{action:'simuler',operation:'construire',etapes:[garnir('instances',{distanceMinMm:22})]}],
    [0,{action:'simuler',operation:'construire',etapes:[garnir('instances',{distanceMinMm:22})]}],
    [0,{action:'simuler',operation:'construire',etapes:[garnir('fibres')]}],
    [0,{action:'simuler',operation:'construire',etapes:[garnir('fibres',{distanceMinMm:22})]}],
    [0,{action:'construire',etapes:[garnir('instances',{distanceMinMm:-1})]},/distance minimale/i],
    [0,{action:'construire',etapes:[garnir('fibres',{distanceMinMm:-0.1})]},/distance minimale/i],
    [0,{action:'construire',etapes:[garnir('fibres',{densite:'absent'})]},/Attribut absent/i]
  ]);
  assert(plein&&espaces&&repetes&&fibres&&fibresEspace);
  assert.equal(espaces.apresDensite,plein.racines);
  assert.equal(espaces.ecartes,plein.racines-espaces.racines);
  const gardes=[];
  for(const candidat of plein.apercu)if(gardes.every(r=>distance(candidat.p,r.p)>=22))gardes.push(candidat);
  assert.deepEqual(espaces.apercu,gardes);
  assert.deepEqual(fibresEspace.apercu,gardes);
  assert(plein.racines>0&&plein.racines<=12);
  assert(espaces.racines>0&&espaces.racines<plein.racines);
  assert.deepEqual([espaces.racines,espaces.ids,espaces.apercu],[repetes.racines,repetes.ids,repetes.apercu]);
  assert(fibres.racines>0&&fibresEspace.racines>0&&fibresEspace.racines<fibres.racines);
  for(const rapport of [plein,espaces,fibres,fibresEspace]){
    assert.equal(rapport.apercu.length,rapport.racines);
    assert(rapport.apercu.every(r=>r.densite>0&&r.densite<=1));
  }

  const [fait]=session('support',[
    [0,{action:'construire',etapes:[garnir('instances',{distanceMinMm:22,attendu:espaces.racines})]},1],
    [1,sauver('garnie')]
  ]);
  assert.deepEqual(fait,espaces);
  const scene=lire('garnie'),support=scene.objets[0];
  const supportBase=scene.bases?scene.bases[support.base]:support.base;
  assert.equal(supportBase.pos.length,75);
  const points=scene.objets.slice(2).map(o=>o.p);
  assert.equal(points.length,espaces.racines);
  assert.deepEqual(scene.objets.slice(2).map(o=>o.id),espaces.ids);
  assert(scene.objets.slice(2).every(o=>o.parent===1&&o.base===scene.objets[1].base));
  for(let i=0;i<points.length;i++)for(let j=0;j<i;j++)assert(distance(points[i],points[j])>=22-1e-8);
  for(const [index,r] of espaces.apercu.entries()){
    assert.deepEqual(points[index],r.p);
    const tri=Array.from(supportBase.faces.slice(r.face*3,r.face*3+3));
    const interp=k=>tri.reduce((sum,id,i)=>sum+r.poids[i]*supportBase.pos[id*3+k],0);
    for(let k=0;k<3;k++)proche(r.p[k],interp(k));
  }
  assert.deepEqual(lire('garnie').bases[scene.objets[1].base],lire('garnie').bases[scene.objets[2].base]);
  console.log('Courbure signée, densité, espacement des instances et fibres, déterminisme et racines locales vérifiés.');
}finally{
  fs.rmSync(dir,{recursive:true,force:true});
}
