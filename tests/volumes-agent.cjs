'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const {execFileSync}=require('node:child_process');
const agent=path.resolve(process.env.GALBE_AGENT||path.join(__dirname,'../dist/galbe-agent.cjs'));
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-volumes-agent-'));
const construire=(...etapes)=>({action:'construire',etapes});
const exporter=nom=>({action:'exporter',nom:nom+'.galbescene'});
const lire=nom=>fs.readFileSync(path.join(dir,nom+'.galbescene'),'utf8');
const cle=t=>({t,p:[30*t,8,-12],s:[2,1,3],r:[0,0,0]});
const poids=[1,1,0,1,1,1,0.5,1];
const initial=construire({action:'ajouter',forme:'tore',segments:8},
  {action:'regler',objet:1,cles:[cle(0),cle(2)]},{action:'ajouter',forme:'cube'},
  {action:'regler',objet:2,p:[-50,8,2],s:[1,3,2],r:[0,0,0.8]},
  {action:'projeterUV',objet:2,mode:'boite'},
  {action:'attribuer',objet:2,mode:'sommets',type:'nombre',nom:'poids',indices:poids.map((_,i)=>i),valeurs:poids});
const enveloppe={action:'enveloppe',objet:1,temps:1};
const coin=(z)=>({point:[1,1,z],delta:[0,4,0]});
const treillis={action:'treillis',objet:2,grille:[2,2,2],masque:'poids',controles:[coin(0),coin(1)]};
const neutre={...treillis,controles:[]};
const lot=construire(enveloppe,treillis);
const controles=[{action:'mesurer',objet:3,ferme:true}];
const simuler=lot=>({...lot,action:'simuler',operation:'construire'});
const lignes=[];
function demander(id,revision,requete,revisionSortie,options={}) {
  lignes.push({message:{id,revision,requete,controles:options.controles||[]},revisionSortie,erreur:options.erreur});
}
demander('initial',0,initial,1);
demander('avant',1,exporter('avant'),1);
demander('neutre',1,construire(neutre),2);
demander('base',2,exporter('base'),2);
demander('doublon',2,construire(enveloppe,{...treillis,controles:[coin(1),coin(1)]}),2,{erreur:/répété/i});
demander('limite',2,construire(enveloppe,{...treillis,limiteMm:1.9}),2,{erreur:/limite de déplacement/i});
demander('simulation',2,simuler(lot),2,{controles});
demander('apresEssais',2,exporter('essais'),2);
demander('creation',2,lot,3,{controles});
demander('apres',3,exporter('apres'),3);
demander('annuler',3,{action:'annuler'},4);
demander('annule',4,exporter('annule'),4);
demander('retablir',4,{action:'retablir'},5);
demander('retabli',5,exporter('retabli'),5);

const points=pos=>Array.from({length:pos.length/3},(_,i)=>pos.slice(3*i,3*i+3));
const moins=(a,b)=>a.map((v,i)=>v-b[i]);
const produit=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
function verifierEnveloppe(source,objet) {
  assert.deepEqual([objet.parent,objet.p,objet.r,objet.s,objet.cles],[0,[0,0,0],[0,0,0],[1,1,1],[]]);
  const monde=points(source.base.pos).map(([x,y,z])=>[30+2*x,8+y,-12+3*z]);
  const sommets=points(objet.base.pos), faces=objet.base.faces, aretes=new Map();
  const proche=(a,b)=>Math.hypot(...moins(a,b))<1e-7;
  assert(sommets.every(v=>monde.some(p=>proche(v,p))),'Sommets extrêmes en mm monde');
  let volume=0;
  for(let i=0;i<faces.length;i+=3) {
    const ids=faces.slice(i,i+3),[a,b,c]=ids.map(j=>sommets[j]);
    const [x,y,z]=moins(b,a),[u,v,w]=moins(c,a);
    const normale=[y*w-z*v,z*u-x*w,x*v-y*u], longueur=Math.hypot(...normale);
    assert(longueur>0);
    for(const p of monde)assert(produit(normale,moins(p,a))/longueur<=1e-7,'Point source hors enveloppe');
    volume+=produit(a,normale)/6;
    ids.forEach((s,j)=>{
      const t=ids[(j+1)%3], k=[Math.min(s,t),Math.max(s,t)].join(',');
      if(!aretes.has(k))aretes.set(k,[]);
      aretes.get(k).push(Math.sign(t-s));
    });
  }
  for(const sens of aretes.values())assert.deepEqual(sens.sort(),[-1,1]);
  assert(volume>0);
  return volume;
}
try {
  const input=lignes.map(l=>JSON.stringify(l.message)).join('\n')+'\n';
  const sortie=execFileSync(process.execPath,[agent,'--session','--dossier',dir],{cwd:dir,input,encoding:'utf8'});
  const reponses=sortie.trim().split(/\r?\n/).map(JSON.parse);
  assert.equal(reponses.length,lignes.length);
  const rapports={};
  for(const [i,r] of reponses.entries()) {
    const {message,revisionSortie,erreur}=lignes[i];
    assert.equal(r.id,message.id);
    assert.equal(r.ok,!erreur,JSON.stringify(r));
    if(erreur)assert.match(r.erreur,erreur);
    assert.equal(r.revision,revisionSortie,r.id);
    rapports[r.id]=r.rapport;
  }
  assert.equal(rapports.neutre.etapes[0].deplaces,0);
  for(const nom of ['base','essais','annule'])assert.equal(lire(nom),lire('avant'),nom);
  assert.equal(lire('apres'),lire('retabli'));
  assert.deepEqual(rapports.creation.etapes,rapports.simulation.etapes);
  assert.deepEqual(rapports.creation.controles,rapports.simulation.controles);
  const [source,cube]=JSON.parse(lire('avant')).objets;
  const objets=JSON.parse(lire('apres')).objets;
  assert.equal(objets.length,3);
  assert.deepEqual(objets[0],{...source,visible:false});
  const volume=verifierEnveloppe(source,objets[2]);
  assert(Math.abs(volume-rapports.creation.controles[0].objets[0].volumeSigneMm3)<1e-6);
  const bilan=rapports.creation.etapes[1];
  assert.equal(bilan.deplaces,1);
  assert.equal(bilan.deplacementMaxMm,2);
  assert(cube.base.uv.length && cube.base.attributs.champs.length);
  const attendu=points(cube.base.pos).flatMap(([x,y,z],i)=>[x,y+(x===15&&y===15?4*poids[i]:0),z]);
  assert.deepEqual(objets[1],{...cube,base:{...cube.base,pos:attendu}});
  console.log('Enveloppe sur tore animé, treillis local masqué, refus atomiques et historique vérifiés.');
} finally {fs.rmSync(dir,{recursive:true,force:true})}
