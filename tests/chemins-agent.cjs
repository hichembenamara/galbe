'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const agent=path.resolve(process.env.GALBE_AGENT||path.join(__dirname,'../dist/galbe-agent.cjs'));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-chemins-'));
const fichier=nom=>path.join(dir,nom+'.galbescene');
const construire=(...etapes)=>({action:'construire',etapes});
const exporter=nom=>({action:'exporter',nom:nom+'.galbescene'});
const lire=nom=>JSON.parse(fs.readFileSync(fichier(nom),'utf8'));
function session(lignes,initial){
  const input=lignes.map(([revision,requete],id)=>JSON.stringify({id,revision,requete})).join('\n')+'\n';
  const sortie=execFileSync(process.execPath,[agent,'--session',...(initial?[fichier(initial)]:[]),'--dossier',dir],
    {input,encoding:'utf8',timeout:30000});
  const retours=sortie.trim().split(/\r?\n/).map(JSON.parse);
  assert.equal(retours.length,lignes.length);
  for(const [i,r] of retours.entries()){
    const [revision,,attendu,erreur]=lignes[i],refus=!!erreur;
    assert.equal(r.id,i);assert.equal(r.ok,!refus,JSON.stringify(r));
    if(refus)assert.match(r.erreur,erreur);
    assert.equal(r.revision,refus?revision:attendu??revision);
  }
  return retours;
}
function base(nom){const s=lire(nom),b=s.objets[0].base;return s.bases?s.bases[b]:b}
const proche=(a,b)=>assert(Math.abs(a-b)<1e-8,`${a} ≠ ${b}`);
try{
  const initial=construire({action:'ajouter',forme:'cube'},
    {action:'ajouter',forme:'plan',nom:'Plan'},
    {action:'attribuer',objet:1,mode:'sommets',nom:'Graines',type:'selection',indices:[0,1],valeur:true});
  const chemin={action:'champ',objet:1,nom:'Distances',source:{type:'chemin',indices:[0,1]},plage:[0,60]};
  const cheminSelection={...chemin,nom:'DepuisSelection',source:{type:'chemin',selection:'Graines'}};
  const cheminZone={...chemin,nom:'DepuisZone',source:{type:'chemin',zone:{min:[-15,-15,-15],max:[15,-15,-15]}}};
  const angle={action:'selectionner',objet:1,nom:'Cretes',critere:'angle',min:45,max:135,
    zone:{min:[-30,-30,15],max:[30,30,15]},attendu:4};
  const aire={action:'selectionner',objet:1,nom:'Aires',critere:'aire',min:400,max:500};
  const composante={action:'selectionner',objet:1,nom:'Composante',critere:'composante',face:0};
  const bord={action:'selectionner',objet:2,nom:'BordsPlan',critere:'bord'};
  const lignes=[
    [0,initial,1],[1,exporter('base'),1],
    [1,{...construire(chemin),action:'simuler',operation:'construire'},1],
    [1,exporter('simulation'),1],
    [1,construire(chemin,cheminSelection,cheminZone,{...angle,attendu:3}),1,/effectif/i],[1,exporter('intact'),1],
    [1,construire(chemin,cheminSelection,cheminZone,angle,aire,composante,bord),2],[2,exporter('champs'),2],
    [2,construire(angle),2,/remplacer/i]
  ];
  const r=session(lignes);
  assert.deepEqual(lire('simulation'),lire('base'),'simulation sans écriture');
  assert.deepEqual(lire('intact'),lire('base'),'lot refusé atomiquement');
  assert.deepEqual(r[2].rapport.etapes,r[6].rapport.etapes.slice(0,1));
  const cheminRapport=r[6].rapport.etapes[0].chemin;
  assert.deepEqual(Object.keys(cheminRapport).sort(),['accessibles','distanceMaxMm','graines','inaccessibles'].sort());
  assert.equal(cheminRapport.graines,2);assert.equal(cheminRapport.accessibles,8);
  assert.equal(cheminRapport.inaccessibles,0);
  const b=base('champs'),distances=b.attributs.champs.find(c=>c.nom==='Distances');
  assert.equal(distances.mode,'sommets');assert.equal(distances.valeurs.length,8);
  const points=Array.from({length:8},(_,i)=>b.pos.slice(3*i,3*i+3)),voisins=points.map(()=>new Set());
  for(let i=0;i<b.faces.length;i+=3)for(const [a,c] of [[b.faces[i],b.faces[i+1]],
    [b.faces[i+1],b.faces[i+2]],[b.faces[i+2],b.faces[i]]]){voisins[a].add(c);voisins[c].add(a)}
  const d=Array(8).fill(Infinity);d[0]=d[1]=0;
  for(let k=0;k<8;k++)for(let a=0;a<8;a++)for(const c of voisins[a])
    d[c]=Math.min(d[c],d[a]+Math.hypot(...points[a].map((v,j)=>v-points[c][j])));
  assert(d.every(Number.isFinite));proche(cheminRapport.distanceMaxMm,Math.max(...d));
  distances.valeurs.forEach((v,i)=>proche(v,Math.min(1,d[i]/60)));
  for(const nom of ['DepuisSelection','DepuisZone'])
    assert.deepEqual(base('champs').attributs.champs.find(c=>c.nom===nom).valeurs,distances.valeurs);
  assert.deepEqual(r[6].rapport.etapes.slice(0,3).map(e=>e.chemin.graines),[2,2,2]);
  const etapes=r[6].rapport.etapes.slice(3);
  assert.deepEqual([etapes[0].mode,etapes[0].nom,etapes[0].selection],['aretes','Cretes',4]);
  assert.deepEqual([etapes[1].mode,etapes[1].nom,etapes[1].selection],['faces','Aires',12]);
  assert.deepEqual([etapes[2].mode,etapes[2].nom,etapes[2].selection],['faces','Composante',12]);
  assert.deepEqual([etapes[3].mode,etapes[3].nom,etapes[3].selection],['aretes','BordsPlan',4]);
  const biseau={action:'biseauter',objet:1,mode:'aretes',selection:'Cretes',largeur:1};
  const reprise=session([[0,{...construire(biseau),action:'simuler',operation:'construire'},0],
    [0,construire(biseau),1],[1,exporter('biseaute'),1],
    [1,construire({...angle,remplacer:true}),2],[2,exporter('rejoue'),2]],'champs');
  assert.deepEqual(reprise[0].rapport.etapes,reprise[1].rapport.etapes);
  assert.equal(reprise[3].rapport.etapes[0].selection,4);
  const final=base('rejoue');
  assert.equal(final.pos.length/3,12);
  assert.equal(final.attributs.champs.find(c=>c.nom==='Distances').valeurs.length,12);
  assert.deepEqual(final.attributs.champs.find(c=>c.nom==='Distances').valeurs.slice(0,8),distances.valeurs);
  assert.equal(final.attributs.champs.find(c=>c.nom==='Cretes').valeurs.reduce((s,v)=>s+v,0),4);
  console.log('Chemins : distances, poids, sélections géométriques, simulation, atomicité, remplacement et biseau vérifiés.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
