'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const agent=process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs');
const dossier=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-montage-flou-'));
const fichier=n=>path.join(dossier,n);
function session(requetes){
  const lignes=requetes.map((requete,i)=>JSON.stringify({id:i,revision:i?1:0,requete})).join('\n');
  const r=spawnSync(process.execPath,[agent,'--session','--dossier',dossier],{input:lignes,encoding:'utf8',timeout:60000});
  assert.ifError(r.error);assert.equal(r.status,0,r.stderr);
  const recu=r.stdout.trim().split('\n').map(l=>JSON.parse(l));
  assert.equal(recu.length,requetes.length);
  for(const x of recu)assert.equal(x.revision,1,JSON.stringify(x));
  return recu;
}
function images(nom){
  const avi=fs.readFileSync(fichier(nom)),frames=[];
  let p=avi.indexOf('movi')+4;
  while(avi.toString('ascii',p,p+4)==='00db'){
    const n=avi.readUInt32LE(p+4);
    frames.push(avi.subarray(p+8,p+8+n));p+=8+n;
    assert.equal(avi.toString('ascii',p,p+4),'01wb');p+=8+avi.readUInt32LE(p+4);
  }
  return frames;
}
const camera={nom:'Face',position:[0,-95,0],cible:[0,0,0],focale:38,capteur:36,roulis:0};
const cameraFin={...camera,position:[36,-70,0],roulis:90};
const suivre={objet:1,sommet:0},traits=[{points:[suivre],rgb:[255,0,255],largeur:4,debut:.5,fin:.6}];
const plan={images:3,camera,cameraFin,suivre,ouverture:1,miseAuPoint:60,miseAuPointFin:115};
const flou={...plan,obturateur:360,pasTemporels:2};
const coupe={images:1,vue:'dessus',obturateur:180};
const rendu=(nom,plans)=>({action:'monter',nom,montage:{fps:2,largeur:64,echantillons:4,plans}});
const verifier=montage=>({action:'verifierMontage',montage});
// Deux expositions par image, prises au centre des intervalles autorisés.
const instants=[.125,.375,.75,1.25,1.625,1.875];
const references=instants.map(i=>{
  const u=i/2,k=u*u*(3-2*u);
  return {images:1,debut:i/2,camera:{...camera,position:[36*k,-95+25*k,0],roulis:90*k},
    suivre,ouverture:1,miseAuPoint:60+55*k};
});
const lin=n=>(n/=255)<=.04045?n/12.92:((n+.055)/1.055)**2.4;
function melange(a,b){
  const n=(lin(a)+lin(b))/2;
  return Math.round(255*(n<=.0031308?12.92*n:1.055*n**(1/2.4)-.055));
}
try{
  const cle=(t,x)=>({t,p:[x,0,0],r:[0,0,0],s:[1,1,1]});
  const scene={action:'construire',etapes:[{action:'ajouter',forme:'cube'},
    {action:'regler',objet:1,cles:[cle(0,-25),cle(1,25)]},{action:'ajouter',forme:'cube'},
    {action:'regler',objet:2,p:[-15,0,-12],rgb:[231,84,38]},
    {action:'plateau',plateau:{environnement:{rgb:[200,208,216],intensite:.6,sol:false}}}]};
  const principal=rendu('plans.avi',[flou,coupe,{...flou,traits,entree:1}]);
  const requetes=[scene,verifier(principal.montage),principal,rendu('temoins.avi',references),
    rendu('coupe.avi',[{images:1,vue:coupe.vue}]),rendu('net.avi',[{...plan,traits}]),
    rendu('zero.avi',[{...plan,traits,obturateur:0}])];
  // Au premier sous-instant 1/8 de ce plan de deux images, smoothstep = 11/256.
  const degenere={images:2,obturateur:360,pasTemporels:2,camera:{...camera,position:[0,-11,0]},
    cameraFin:{...camera,position:[0,245,0]}};
  const graph={noeuds:[{id:'src',type:'composee'}],sortie:'src'};
  const refus=[
    [{...principal.montage,plans:[degenere]},/dégénéré/],
    [{...principal.montage,plans:[coupe,{...flou,graphe:graph}]},/graphe/i],
    [{...principal.montage,plans:[{...plan,pasTemporels:4}]},/obturateur/i],
    [{...principal.montage,largeur:1024,plans:[{...flou,pasTemporels:16}]},/budget/i]
  ];
  const recu=session([...requetes,...refus.flatMap(([montage])=>[verifier(montage),{action:'monter',nom:'refus.avi',montage}])]);
  for(const r of recu.slice(0,requetes.length))assert(r.ok,r.erreur);
  for(const [i,r] of recu.slice(requetes.length).entries()){
    assert.equal(r.ok,false);assert.match(r.erreur,refus[Math.floor(i/2)][1]);
  }
  const simulation=recu[1].rapport,film=recu[2].rapport;
  assert.equal(simulation.simulation,true);assert.equal(film.simulation,false);
  assert.deepEqual(simulation.plans,film.plans);assert.deepEqual(simulation.transitions,film.transitions);
  assert.deepEqual(film.transitions,[
    {image:3,temps:1.5,planAvant:0,planApres:1,sortie:0,entree:0,type:'coupe'},
    {image:4,temps:2,planAvant:1,planApres:2,sortie:0,entree:1,type:'fonduAuFond'}]);
  assert.equal(film.plans[1].pasTemporels,4);assert(!('transitions' in recu[5].rapport));
  assert.deepEqual(film.plans[2].suivi,recu[5].rapport.plans[0].suivi);
  assert.deepEqual(recu[5].rapport.plans,recu[6].rapport.plans);
  const net=images('net.avi'),frames=images('plans.avi'),fixes=images('temoins.avi');
  assert.deepEqual(net,images('zero.avi'));assert.equal(frames.length,7);assert.equal(fixes.length,6);
  for(let i=0;i<3;i++){
    const a=fixes[2*i],b=fixes[2*i+1];
    assert(!a.equals(b),'Les deux poses témoins doivent se distinguer.');
    assert.deepEqual(frames[i],a.map((v,k)=>melange(v,b[k])),'Exposition AVI de deux témoins indépendants.');
  }
  assert.deepEqual(frames[3],images('coupe.avi')[0]);assert(frames[4].every(n=>n===0));
  const centre=3*(64*(47-24)+32);
  assert.deepEqual([...frames[5].subarray(centre,centre+3)],[128,0,128],'Trait nominal puis fondu à 50 %.');
  assert.deepEqual(frames[6],frames[2]);assert.equal(film.plans[2].suivi.length,3);
  assert(!fs.readdirSync(dossier).some(n=>n==='refus.avi'||n.startsWith('.galbe-rendu-')));
  console.log('Montage flou vérifié sur six témoins fractionnaires, raccords, trait, fondu et refus en simulation et en AVI.');
}finally{fs.rmSync(dossier,{recursive:true,force:true});}
