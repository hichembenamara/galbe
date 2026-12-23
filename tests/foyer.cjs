'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process'),{inflateSync,crc32}=require('node:zlib');
const dossier=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-foyer-'));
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
// Le DIB stocke les triplets BGR en commençant par la ligne du bas.
function dib(lignes){
  const b=Buffer.alloc(64*48*3);
  for(let y=0;y<48;y++)for(let x=0;x<64;x++){
    const s=y*257+1+x*4,d=(47-y)*192+x*3;
    b[d]=lignes[s+2];b[d+1]=lignes[s+1];b[d+2]=lignes[s];assert.equal(lignes[s+3],255);
  }
  return b;
}
try{
  const camera={nom:'Face',position:[0,-100,0],cible:[0,0,0],focale:36,capteur:36,roulis:0};
  const source='cube.galbescene',construction={action:'construire',etapes:[{action:'ajouter',forme:'cube'},
    {action:'plateau',plateau:{camera,lumieres:[],environnement:{rgb:[220,220,220],intensite:.6,sol:false}}}]};
  const ordres=[construction,{action:'exporter',nom:source}].map((requete,id)=>JSON.stringify({id,revision:id,requete})).join('\n');
  for(const r of lancer(agent,['--session','--dossier',dossier],ordres))assert(r.ok,r.erreur);

  const base={action:'rendre',largeur:64},optique={ouverture:.5,miseAuPoint:60},fin={miseAuPointFin:140};
  const plan={images:5,...optique,...fin},montage={fps:5,largeur:64,echantillons:4,plans:[plan]};
  const demande={...base,...optique,...fin,nom:'film.apng',debut:0,fin:1,fps:5};
  const distances=[60,72.5,100,127.5,140]; // smoothstep à 0, 1/4, 1/2, 3/4 et 1.
  const tests=[demande,{action:'verifierMontage',montage},{action:'monter',montage,nom:'film.avi'},
    {...base,...optique,nom:'hdr.galbepasses',lineaire:true},
    ...distances.map((miseAuPoint,i)=>({...base,...optique,miseAuPoint,nom:'fixe'+i+'.png'}))];
  const refus=[{ouverture:1},{miseAuPoint:1},{...optique,miseAuPoint:0},{...optique,ouverture:129},
    {...optique,ouverture:null},{...optique,miseAuPoint:'80'},{...optique,vue:'face'},{...optique,echantillons:1},
    {...optique,...fin},fin,{...demande,nom:'refus.apng',fin:.1}];
  const invalides=refus.map(o=>({...base,nom:'refus.png',...o}));
  invalides.push({action:'monter',nom:'refus.avi',montage:{...montage,plans:[plan,{...plan,images:1}]}},
    {action:'verifierMontage',montage:{...montage,plans:[{...plan,vue:'iso'}]}});
  const recu=session([...tests,...invalides],source);
  assert.equal(recu.length,tests.length+invalides.length);
  for(const [i,r] of recu.entries()){assert.equal(r.ok,i<tests.length,JSON.stringify(r));assert.equal(r.revision,0);}
  for(const k of Object.keys(plan).filter(k=>k!=='images')){
    assert.equal(recu[0].rapport[k],plan[k]);assert.equal(recu[1].rapport.plans[0][k],plan[k]);
  }
  assert.deepEqual(recu[1].rapport.plans,recu[2].rapport.plans);
  const frames=imagesPNG('film.apng'),avi=lire('film.avi');assert.equal(frames.length,5);
  let pos=avi.indexOf('movi')+4;
  for(const [i,frame] of frames.entries()){
    assert.deepEqual(frame,imagesPNG('fixe'+i+'.png')[0]);
    assert.equal(avi.toString('ascii',pos,pos+4),'00db');
    assert.deepEqual(avi.subarray(pos+8,pos+8+avi.readUInt32LE(pos+4)),dib(frame));
    pos+=8+avi.readUInt32LE(pos+4);assert.equal(avi.toString('ascii',pos,pos+4),'01wb');
    pos+=8+avi.readUInt32LE(pos+4);
  }
  assert(!frames[0].equals(frames[2])&&!frames[2].equals(frames[4]),'Le foyer doit changer les pixels.');
  const fixe=[source,'--largeur','64','--ouverture','.5','--mise-au-point','60'];
  const rapport=cli([...fixe,'--sortie','photo.galbepasses']);
  for(const [nom,m] of [['photo.galbepasses',rapport.meta],['hdr.galbepasses',recu[3].rapport.meta]]){
    const b=lire(nom);assert.deepEqual(JSON.parse(b.toString('utf8',16,16+b.readUInt32LE(12))),m);
    assert.equal(m.miseAuPoint,60);assert.equal(m.ouverture,.5);
  }
  assert.equal(recu[3].rapport.meta.hdr,true);
  cli(['photo.galbepasses','--sortie','relue.png']);
  assert.deepEqual(lire('fixe0.png'),lire('relue.png'));
  cli(['hdr.galbepasses','--sortie','relue.exr']);
  const graphe={noeuds:[{id:'scene',type:'composee'}],sortie:'scene'};
  fs.writeFileSync(fichier('graphe.json'),JSON.stringify(graphe));
  cli(['hdr.galbepasses','--graphe','graphe.json','--sortie','hdr.png']);
  const hdrMontage={...montage,plans:[{...plan,graphe}]};
  const [verification,filmHDR]=session([{action:'verifierMontage',montage:hdrMontage},
    {action:'monter',nom:'hdr.avi',montage:hdrMontage}],source);
  assert(verification.ok,verification.erreur);assert(filmHDR.ok,filmHDR.erreur);
  assert.deepEqual(verification.rapport.plans,filmHDR.rapport.plans);
  const aviHDR=lire('hdr.avi'),imageHDR=aviHDR.indexOf('movi')+12;
  assert.deepEqual(aviHDR.subarray(imageHDR,imageHDR+64*48*3),dib(imagesPNG('hdr.png')[0]));
  const fin96=[...fixe,'--echantillons','96'];
  assert.equal(cli([...fin96,'--lineaire','--sortie','fin.galbepasses']).meta.echantillons,96);
  cli(['fin.galbepasses','--sortie','fin.exr']);
  cli(['fin.galbepasses','--sortie','fin.png']);
  cli([...fin96,'--sortie','direct.png']);
  assert.deepEqual(lire('fin.png'),lire('direct.png'));
  assert(!lire('fin.png').equals(lire('relue.png')));
  assert.match(cli([source,'--largeur','680','--echantillons','96','--sortie','refus.png'],false).erreur,/30 millions/);
  const casse=lire('hdr.galbepasses'),debut=casse.indexOf('"ouverture":0.5');assert(debut>0);
  casse[debut+14]='1'.charCodeAt(0);casse.writeUInt32LE(crc32(casse.subarray(0,-4)),casse.length-4);
  fs.writeFileSync(fichier('casse.galbepasses'),casse);
  assert.match(cli(['casse.galbepasses','--sortie','refus.exr'],false).erreur,/Ouverture/);
  cli([...fixe,'--mise-au-point-fin','140','--sortie','refus.png'],false);
  cli([source,'--ouverture','128','--mise-au-point','10000000','--echantillons','12','--largeur','32','--sortie','limite.png']);
  assert(!fs.readdirSync(dossier).some(n=>n.startsWith('refus.')||n.startsWith('.galbe-rendu-')));
  console.log('Foyer vérifié en PNG, passes, HDR, APNG et AVI, cinq positions et refus atomiques en JSONL.');
}finally{fs.rmSync(dossier,{recursive:true,force:true});}
