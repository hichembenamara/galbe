'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {crc32,deflateSync,inflateSync}=require('node:zlib'),{execFileSync}=require('node:child_process');
const agent=path.resolve(process.env.GALBE_AGENT||path.join(__dirname,'../dist/galbe-agent.cjs'));
const dossier=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-suivi-'));
const chemin=nom=>path.join(dossier,nom);
function session(requetes,revisions=[],args=['--dossier',dossier]){
  const input=requetes.map((requete,id)=>JSON.stringify({id,revision:revisions[id],requete})).join('\n')+'\n';
  const ret=execFileSync(process.execPath,[agent,'--session',...args],{cwd:dossier,input,encoding:'utf8',timeout:45000})
    .trim().split('\n').map(JSON.parse);
  assert.equal(ret.length,requetes.length);
  return ret;
}
const w=57,h=43,cx=23,cy=21,stride=w*4+1;
function png(nom,dessiner,largeur=w){
  const ihdr=Buffer.alloc(13),scan=Buffer.alloc((largeur*4+1)*h);
  ihdr.writeUInt32BE(largeur);ihdr.writeUInt32BE(h,4);ihdr[8]=8;ihdr[9]=6;
  for(let y=0;y<h;y++)for(let x=0;x<largeur;x++)scan.set(dessiner(x,y),y*(largeur*4+1)+1+4*x);
  function bloc(type,data){
    const b=Buffer.alloc(data.length+12);
    b.writeUInt32BE(data.length);b.write(type,4);data.copy(b,8);
    b.writeUInt32BE(crc32(b.subarray(4,b.length-4)),b.length-4);
    return b;
  }
  fs.writeFileSync(chemin(nom),Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),bloc('IHDR',ihdr),
    bloc('IDAT',deflateSync(scan)),bloc('IEND',Buffer.alloc(0))]));
  return scan;
}
function dessin(dx,dy){
  return (x,y)=>{
    const u=x-cx-dx,v=y-cy-dy;
    const c=Math.round(23+191*Math.exp(-((u+2)**2/5+(v-1)**2/6))+105*Math.exp(-((u-3)**2/7+(v+3)**2/3)));
    return [c,Math.min(255,c+9),c,Math.abs(u)<16?255:125];
  };
}
function relireFilm(nom,nombre,fps){
  const b=fs.readFileSync(chemin(nom)),frames=[];
  assert.equal(b.toString('hex',0,8),'89504e470d0a1a0a');
  let seq=0,controle=false,fin=false;
  for(let p=8;p<b.length;){
    const n=b.readUInt32BE(p),type=b.toString('ascii',p+4,p+8),d=b.subarray(p+8,p+8+n);
    assert.equal(b.readUInt32BE(p+8+n),crc32(b.subarray(p+4,p+8+n)));
    if(type==='IHDR')assert.deepEqual([d.readUInt32BE(),d.readUInt32BE(4),...d.subarray(8)],[w,h,8,6,0,0,0]);
    if(type==='acTL'){assert.equal(d.readUInt32BE(),nombre);controle=true}
    if(type==='fcTL'){
      assert.equal(d.readUInt32BE(),seq++);assert.equal(d.readUInt16BE(20)/d.readUInt16BE(22),1/fps);
      assert.deepEqual([4,8,12,16].map(k=>d.readUInt32BE(k)),[w,h,0,0]);assert.equal(d[25],0);frames.push([]);
    }
    if(type==='IDAT')frames.at(-1).push(d);
    if(type==='fdAT'){assert.equal(d.readUInt32BE(),seq++);frames.at(-1).push(d.subarray(4))}
    p+=12+n;
    if(type==='IEND'){assert.equal(p,b.length);fin=true}
  }
  assert(controle&&fin);assert.equal(frames.length,nombre);
  return frames.map(blocs=>{
    const scan=inflateSync(Buffer.concat(blocs));assert.equal(scan.length,stride*h);
    for(let y=0;y<h;y++)assert.equal(scan[y*stride],0);
    return scan;
  });
}
try{
  const traj=[[0,0],[2.4,-1.3],null,[4,1]],images=traj.map((_,i)=>'vue'+i+'.png');
  const plat=()=>[41,57,79,255],sources=traj.map((d,i)=>png(images[i],d?dessin(...d):plat));
  const q={action:'suivreImages',images,point:[cx+.1,cy+.2],rayon:6,recherche:9,seuil:.82,fps:8};
  const avant=fs.readdirSync(dossier);
  const [analyse]=session([q]);
  assert(analyse.ok,analyse.erreur);assert.equal(analyse.revision,0);assert.equal(analyse.rapport.sortie,null);
  assert.deepEqual(fs.readdirSync(dossier),avant);
  const sortie='stable.apng',publier={...q,nom:sortie};
  const [film,collision,etat]=session([publier,publier,{action:'etat'}],[0,0]);
  assert(film.ok,film.erreur);assert.equal(etat.revision,0);assert.equal(etat.rapport.annuler,false);
  assert.equal(collision.ok,false);assert.equal(film.rapport.octets,fs.statSync(chemin(sortie)).size);
  const pistes=film.rapport.trajectoire;
  assert.deepEqual(pistes,analyse.rapport.trajectoire);assert.equal(film.rapport.pertes,1);
  assert.deepEqual(pistes.map(p=>p.etat),['reference','suivi','perdu','suivi']);
  assert.equal(pistes[2].point,null);assert.equal(pistes[2].confiance,0);assert.deepEqual(pistes[2].translation,pistes[1].translation);
  for(const [i,d] of traj.entries())if(d){
    assert(pistes[i].confiance>.95);
    for(let k=0;k<2;k++)assert(Math.abs(pistes[i].point[k]-q.point[k]-d[k])<.13,JSON.stringify(pistes[i]));
  }
  const frames=relireFilm(sortie,images.length,q.fps);
  assert.deepEqual(frames[0],sources[0]);
  for(let y=cy-6;y<=cy+6;y++)for(let x=cx-6;x<=cx+6;x++){
    const i=y*stride+1+4*x;
    assert.deepEqual(frames[3].subarray(i,i+4),frames[0].subarray(i,i+4));
    assert(Math.abs(frames[1][i]-frames[0][i])<23);
  }
  assert.equal(frames[3][cy*stride+4*w],0); // Bord dégagé par la translation.
  assert.equal(frames[3][cy*stride+4],125); // Alpha conservé dans la zone commune.

  png('rayures.png',x=>[x%2*250,0,0,255]);png('autre.png',dessin(0,0),w-1);
  const corrompu=fs.readFileSync(chemin(images[0]));corrompu[corrompu.length-1]^=1;fs.writeFileSync(chemin('crc.png'),corrompu);
  fs.writeFileSync(chemin('gros.png'),'');fs.truncateSync(chemin('gros.png'),24*2**20+1);
  const refus=[
    [{nom:'../film.apng'},/nom/i],[{images:['../vue0.png','vue1.png']},/noms/i],[{point:[0,0]},/bord/i],
    [{images:['rayures.png','rayures.png']},/ambigu/i],[{images:['vue2.png','vue0.png']},/plat/i],
    [{images:['vue0.png','autre.png']},/dimensions/i],[{images:['vue0.png','crc.png']},/PNG invalide/],
    [{images:['vue0.png','absent.png']},/indisponible/i],[{images:['gros.png','vue0.png']},/24 Mio/],
    [{images:[images[0]]},/2 à 120/],[{fps:0},/fps/],[{seuil:0},/seuil/],[{point:[1,null]},/point/i],
    [{rayon:2.5},/rayon/i],[{tag:1},/champ/i],[{images:Array(120).fill(images[0]),rayon:16,recherche:48},/budget/i]
  ];
  try{
    fs.symlinkSync(chemin(images[0]),chemin('lien.png'));
    refus.push([{images:['lien.png','vue1.png']},/ordinaire|indisponible/i]);
  }catch(e){if(process.platform!=='win32'||e.code!=='EPERM')throw e}
  const reponses=session(refus.map(([val])=>({...publier,nom:'inacheve.apng',...val})),refus.map(()=>0));
  reponses.forEach((r,i)=>{assert.equal(r.ok,false);assert.equal(r.revision,0);assert.match(r.erreur,refus[i][1])});
  assert.equal(fs.existsSync(chemin('inacheve.apng')),false);
  assert.match(session([q],[],[])[0].erreur,/dossier/);

  const mire=JSON.parse(fs.readFileSync(path.join(__dirname,'../examples/Mire.json')));
  const temps=[0,.25,.5,.75,1],serie=temps.map((t,i)=>({action:'rendre',temps:t,nom:'mire'+i+'.png',vue:'camera',largeur:256,echantillons:1}));
  const r=session([mire,...serie,{action:'suivreImages',images:serie.map(r=>r.nom),point:[128,96],rayon:8}],
    [0,...temps.map(()=>1)]);
  for(const ligne of r)assert(ligne.ok,ligne.erreur);
  const mireSuivie=r.at(-1).rapport;assert.equal(mireSuivie.pertes,0);
  const pxParMm=256*(55/36)/(180-7.3);
  const erreurs=mireSuivie.trajectoire.map(({point:[x,y]},i)=>Math.hypot(x-128+temps[i]*5*pxParMm,y-96-temps[i]*2*pxParMm));
  assert(Math.max(...erreurs)<.8,JSON.stringify(erreurs));
  console.log('Suivi et stabilisation APNG OK, occultation puis reprise. Mire : écart maximal',Math.max(...erreurs).toFixed(3),'px.');
}finally{fs.rmSync(dossier,{recursive:true,force:true})}
