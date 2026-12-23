'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const {execFileSync}=require('node:child_process');
const agent=process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-trajet-tube-'));
const fichier=nom=>path.join(dir,nom+'.galbescene');
const lire=nom=>JSON.parse(fs.readFileSync(fichier(nom),'utf8'));
const sauver=nom=>({action:'exporter',nom:nom+'.galbescene'});
const lot=(...etapes)=>({action:'construire',etapes});
const trajet={action:'trajet',objet:1,depart:1,arrivee:3,nom:'Route',tube:{nom:'Fil',rayon:.3,cotes:8}};
function session(initial,lignes){
  const input=lignes.map(([revision,requete],id)=>JSON.stringify({id,revision,requete})).join('\n')+'\n';
  const args=[agent,'--session',...(initial?[fichier(initial)]:[]),'--dossier',dir];
  const sortie=execFileSync(process.execPath,args,{input,encoding:'utf8',timeout:30000});
  const reponses=sortie.trim().split('\n').map(JSON.parse);
  assert.equal(reponses.length,lignes.length);
  for(const [i,r] of reponses.entries()){
    const [revision,,resultat]=lignes[i];
    assert.equal(r.id,i);
    assert.equal(r.ok,typeof resultat==='number',JSON.stringify(r));
    assert.equal(r.revision,r.ok?resultat:revision);
    if(!r.ok)assert.match(r.erreur,resultat);
  }
  return reponses;
}
function base(scene,objet){return scene.bases?scene.bases[objet.base]:objet.base}
const proche=(a,b)=>assert(Math.abs(a-b)<1e-5,`${a} au lieu de ${b}`);
const point=(mesh,i)=>mesh.pos.slice(3*i,3*i+3);
function verifierTube(mesh,centres){
  const n=8;
  assert.equal(mesh.pos.length/3,centres.length*n+2);
  assert.equal(mesh.faces.length/3,2*n*centres.length);
  for(const [i,centre] of centres.entries()){
    const anneau=Array.from({length:n},(_,k)=>point(mesh,1+i*n+k));
    for(let axe=0;axe<3;axe++)proche(anneau.reduce((v,p)=>v+p[axe],0)/n,centre[axe]);
    for(const p of anneau)proche(Math.hypot(...p.map((v,k)=>v-centre[k])),.3);
  }
  assert.deepEqual(point(mesh,0),centres[0]);
  assert.deepEqual(point(mesh,mesh.pos.length/3-1),centres.at(-1));
  const aretes=new Map(),voisins=Array.from({length:mesh.pos.length/3},()=>new Set());
  for(let i=0;i<mesh.faces.length;i++){
    const a=mesh.faces[i],b=mesh.faces[i-i%3+(i%3+1)%3];
    assert.notEqual(a,b);
    voisins[a].add(b);
    const cle=[Math.min(a,b),Math.max(a,b)].join(',');
    const passages=aretes.get(cle)||[];
    passages.push(a<b?1:-1);
    aretes.set(cle,passages);
  }
  for(const passages of aretes.values())assert.deepEqual(passages.sort(),[-1,1]);
  const relies=new Set([0]);
  for(const sommet of relies)for(const voisin of voisins[sommet])relies.add(voisin);
  assert.equal(relies.size,voisins.length);
}
try{
  const pose={p:[3,7,-4],r:[30,0,45],s:[1,1,1]};
  const cles=[{...pose,t:0},{...pose,p:[15,6,12],t:1}];
  const initial=lot({action:'ajouter',forme:'plan'},
    {action:'deplacer',objet:1,mode:'sommets',indices:[2],delta:[0,0,10]},
    {action:'regler',objet:1,...pose,cles});
  const refus={...trajet,tube:{...trajet.tube,rayon:100}};
  const r=session(null,[[0,initial,1],[1,sauver('avant'),1],[1,lot(refus),/rayon|virage/i],
    [1,sauver('refus'),1],[1,lot(trajet),2],[2,sauver('apres'),2]]);
  assert.deepEqual(lire('avant'),lire('refus'));
  session('apres',[[0,sauver('relu'),0]]);
  const scene=lire('relu'),[support,fil]=scene.objets;
  assert.deepEqual(scene,lire('apres'));
  assert.equal(scene.objets.length,2);
  const rapport=r[4].rapport.etapes[0];
  assert.deepEqual(rapport.sommets,[1,0,3]);
  assert.deepEqual(rapport.aretes,[0,4]);
  assert.equal(rapport.selection,2);
  proche(rapport.longueurMm,60);
  assert.equal(rapport.tube,2);
  assert.equal(fil.nom,'Fil');
  assert.equal(fil.id,rapport.tube);
  assert.equal(fil.parent,support.id);
  assert.deepEqual(support.cles,lire('avant').objets[0].cles);
  assert.equal(support.cles.length,2);
  assert.deepEqual([fil.p,fil.r,fil.s,fil.cles],[[0,0,0],[0,0,0],[1,1,1],[]]);
  const maillage=base(scene,support),masque=maillage.attributs.champs.find(c=>c.nom==='Route');
  assert.equal(masque.mode,'aretes');
  assert.deepEqual(masque.valeurs,[1,0,0,0,1]);
  verifierTube(base(scene,fil),[1,0,3].map(i=>point(maillage,i)));
  const pile={action:'regler',objet:1,pile:[{type:'reseau',axe:'x',valeur:2,actif:true}]};
  const forme={action:'forme',objet:1,nom:'Plier',indices:[0],delta:[0,0,1]};
  const peau={action:'lier',objet:1,os:[{nom:'Os',parent:-1,tete:[0,0,0],queue:[10,0,0],rayon:5,cles:[]}]};
  for(const [i,preparation] of [lot(pile),lot(forme),lot(peau),lot(pile,{action:'appliquerPile',objet:1})].entries()){
    const deconnecte=preparation.etapes.length===2;
    const demande=deconnecte?{...trajet,arrivee:5}:trajet;
    session('avant',[[0,preparation,1],[1,sauver('prepare'+i),1],
      [1,lot(demande),deconnecte?/connex|connect|accessible|reli|chemin|aucun trajet/i:/rigide|pile|forme|squelette/i],
      [1,sauver('intact'+i),1]]);
    assert.deepEqual(lire('intact'+i),lire('prepare'+i));
  }
  console.log('Tube de trajet : sélection relue, anneaux, fermeture, parent animé et refus atomiques vérifiés.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
