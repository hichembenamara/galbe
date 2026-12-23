'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process'),{inflateSync}=require('node:zlib');
const dossier=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-stereo-'));
const agent=path.resolve(process.env.GALBE_AGENT||__dirname+'/../dist/galbe-agent.cjs');
const rendu=path.resolve(process.env.GALBE_RENDU||__dirname+'/../dist/galbe-rendu.cjs');
const fichier=nom=>path.join(dossier,nom),lire=nom=>fs.readFileSync(fichier(nom));
function lancer(outil,args,input,code=0){
  const r=spawnSync(process.execPath,[outil,...args],{cwd:dossier,input,encoding:'utf8',timeout:30000});
  assert.ifError(r.error);assert.equal(r.status,code,r.stderr||r.stdout);
  return r.stdout.trim().split('\n').map(l=>JSON.parse(l));
}
function cli(args,ok=true){
  const [r]=lancer(rendu,args,undefined,ok?0:1);assert.equal(r.ok,ok,r.erreur);return r;
}
function session(requetes,source){
  const lignes=requetes.map((requete,id)=>JSON.stringify({id,revision:0,requete})).join('\n');
  return lancer(agent,['--session',...source?[source]:[],'--dossier',dossier],lignes);
}
function imagesPNG(nom){
  const png=lire(nom),images=[];
  for(let i=8;i<png.length;){
    const type=png.toString('ascii',i+4,i+8),fin=i+8+png.readUInt32BE(i);
    if(type==='IDAT'||type==='fdAT')images.push(inflateSync(png.subarray(i+(type==='IDAT'?8:12),fin)));
    i=fin+4;
  }
  return images;
}

try{
  const doc=require('../examples/Coquille.json'),source='coquille.galbescene';
  const opt={largeur:65,entraxe:6,convergence:206};
  const controle={action:'mesurerStereo',...opt,maxDisparitePx:1,margePx:0};
  const propositions=[
    {requete:doc,controles:[{...controle,maxDisparitePx:0}]},
    {requete:{...doc,action:'simuler',operation:'construire'},controles:[controle]},
    {requete:doc,controles:[controle]},{revision:1,requete:{action:'exporter',nom:source}}
  ].map((o,id)=>JSON.stringify({id,revision:0,...o}));
  const r=lancer(agent,['--session','--dossier',dossier],propositions.join('\n'));
  assert(!r[0].ok&&r[0].revision===0);assert.match(r[0].erreur,/maxDisparitePx/);
  for(const x of r.slice(1))assert(x.ok,x.erreur);
  assert.deepEqual(r.map(x=>x.revision),[0,0,1,1]);
  assert.deepEqual(r[1].rapport.controles,r[2].rapport.controles);
  const png={action:'rendre',...opt,nom:'paire.png',vue:'camera',echantillons:4,ouverture:4,miseAuPoint:202};
  const film={...png,nom:'paire.apng',debut:0,fin:.5,fps:4,miseAuPointFin:222,obturateur:180,pasTemporels:2};
  const erreurs=[{vue:'iso'},{vue:'planche'},{nom:'x.galbepasses'},{lineaire:true},{entraxe:undefined},
    {convergence:undefined},{convergence:null},{convergence:0},{convergence:-1},{entraxe:-1},{entraxe:1000001},
    {convergence:1e8},{largeur:1600,echantillons:12},
    {...film,largeur:1600,fin:3,echantillons:4,obturateur:undefined,pasTemporels:undefined},
    {...film,largeur:1600,fin:1.5,echantillons:4}];
  const lignes=session([...erreurs.map((e,i)=>({...png,nom:'e'+i+'.png',...e})),controle,png,film],source);
  for(const [i,x] of lignes.slice(0,erreurs.length).entries()){
    assert(!x.ok&&x.erreur&&x.revision===0,JSON.stringify(x));
    if(i>=erreurs.length-3)assert.match(x.erreur,/millions/);
  }
  assert.deepEqual(fs.readdirSync(dossier).sort(),[source,'paire.apng','paire.png']);
  for(const x of lignes.slice(-3))assert(x.ok&&x.revision===0,x.erreur);
  const [mesure,fixe,anime]=lignes.slice(-3).map(x=>x.rapport);
  assert.deepEqual(mesure,r[2].rapport.controles[0]);
  assert(mesure.maxAbsoluPx<1&&mesure.verticaleMaxPx<1e-10);
  for(const v of [fixe,anime]){
    assert.deepEqual([v.largeur,v.largeurOeil,v.hauteur,v.ordre],[130,65,49,['gauche','droite']]);
    assert.equal(v.decalagePx,mesure.decalagePx);
  }
  assert.equal(anime.images,2);
  const opts=['--largeur','65','--echantillons','4','--ouverture','4','--mise-au-point','202'];
  const stereo=['--entraxe','6','--convergence','206'];
  cli([source,...opts,...stereo,'--sortie','cli.png']);
  cli([source,...opts,...stereo,'--sortie','cli.apng','--debut','0','--fin','.5','--fps','4',
    '--obturateur','180','--pas-temporels','2','--mise-au-point-fin','222']);
  for(const ext of ['png','apng'])assert.deepEqual(lire('paire.'+ext),lire('cli.'+ext));
  cli([source,...opts,...stereo,'--sortie','cli.png'],false);
  cli([source,...opts,...stereo,'--entraxe','7','--sortie','invalide.png'],false);
  cli([source,...opts,'--sortie','mono.png']);
  cli([source,...opts,'--entraxe','0','--convergence','200','--sortie','double.png']);
  const [a]=imagesPNG('mono.png'),[b]=imagesPNG('double.png');
  for(let y=0;y<49;y++)for(const dx of [0,260])
    assert.deepEqual(a.subarray(y*261+1,(y+1)*261),b.subarray(y*521+1+dx,y*521+261+dx));
  console.log('Coquille, stéréo, contrôles atomiques, CLI, session, double rendu mono, ouverture et flou APNG OK.');
}finally{fs.rmSync(dossier,{recursive:true,force:true})}
