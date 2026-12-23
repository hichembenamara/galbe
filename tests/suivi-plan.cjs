'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {deflateSync,inflateSync,crc32}=require('node:zlib'),{execFileSync}=require('node:child_process');
const agent=path.resolve(process.env.GALBE_AGENT||path.join(__dirname,'../dist/galbe-agent.cjs'));
const dossier=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-plan-'));
const w=120,h=96,stride=4*w+1,points=[[20,19],[58,17],[99,20],[23,72],[62,52],[98,73],[54,78]];
const connu=[1.04,.045,-1,.024,1.025,-2,.0012,-.0007,1];
function proj(m,[x,y]){
  return [(m[0]*x+m[1]*y+m[2])/(m[6]*x+m[7]*y+m[8]),(m[3]*x+m[4]*y+m[5])/(m[6]*x+m[7]*y+m[8])];
}
function source(nom,image){
  const entete=Buffer.alloc(13),scan=Buffer.alloc(h*stride);
  entete.writeUInt32BE(w);entete.writeUInt32BE(h,4);entete[8]=8;entete[9]=6;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    // Résoudre directement les deux équations du modèle connu pour synthétiser le PNG.
    const [a,b,c,d,e,f,g,j]=connu,A=a-x*g,B=b-x*j,D=d-y*g,E=e-y*j,det=A*E-B*D;
    const u=image?((x-c)*E-B*(y-f))/det:x,v=image?(A*(y-f)-(x-c)*D)/det:y;
    let valeur=28;
    for(const [k,[cx,cy]] of points.entries()){
      if(image===3&&k>=3)continue;
      const dx=u-cx,dy=v-cy-(image===2&&k===6?8:0);
      valeur+=158*Math.exp(-((dx+1)**2/5+(dy-1)**2/7))+91*Math.exp(-((dx-3)**2/3+(dy+2)**2/5));
    }
    const gris=Math.round(valeur);
    scan.set(x<7?[255,0,0,0]:x<13?[0,125,225,255]:[gris,gris,gris,255],stride*y+1+4*x);
  }
  function bloc(nom,contenu){
    const t=Buffer.alloc(12+contenu.length);t.writeUInt32BE(contenu.length);t.write(nom,4);contenu.copy(t,8);
    t.writeUInt32BE(crc32(t.subarray(4,-4)),t.length-4);return t;
  }
  fs.writeFileSync(path.join(dossier,nom),Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
    bloc('IHDR',entete),bloc('IDAT',deflateSync(scan)),bloc('IEND',Buffer.alloc(0))]));
}
function session(requetes){
  const input=requetes.map((requete,id)=>JSON.stringify({id,revision:0,requete})).join('\n')+'\n';
  return execFileSync(process.execPath,[agent,'--session','--dossier',dossier],{input,encoding:'utf8',timeout:45000})
    .trim().split('\n').map(JSON.parse);
}
function imagesAPNG(nom){
  const data=fs.readFileSync(path.join(dossier,nom)),blocs=[];
  for(let i=8;i<data.length;){
    const n=data.readUInt32BE(i),type=data.toString('ascii',i+4,i+8),bloc=data.subarray(i+8,i+8+n);
    assert.equal(crc32(data.subarray(i+4,i+8+n)),data.readUInt32BE(i+8+n));
    if(type==='fcTL')blocs.push([]);
    if(type==='IDAT')blocs.at(-1).push(bloc);
    if(type==='fdAT')blocs.at(-1).push(bloc.subarray(4));
    i+=12+n;
  }
  return blocs.map(g=>{
    const scan=inflateSync(Buffer.concat(g));assert.equal(scan.length,stride*h);
    for(let i=0;i<scan.length;i+=stride)assert.equal(scan[i],0);
    return scan;
  });
}
try{
  const images=Array.from({length:5},(_,i)=>'vue-'+i+'.png');images.forEach(source);
  const q={action:'suivreImages',modele:'perspective',images,points,rayon:6,recherche:12,tolerancePx:.8},nom='plan.apng';
  const [analyse,film,collision,court,inconnu,minimum]=session([q,{...q,nom},{...q,nom},
    {...q,points:points.slice(0,4)},{...q,modele:'autre'},{...q,minInliers:4}]);
  assert(analyse.ok,analyse.erreur);assert(film.ok,film.erreur);assert.equal(analyse.rapport.sortie,null);
  assert.match(collision.erreur,/existe/);assert.match(court.erreur,/5 à 16/);
  assert.match(inconnu.erreur,/inconnu/);assert.match(minimum.erreur,/minInliers/);
  const {trajectoire,pertes,minInliers,modele}=film.rapport;
  assert.equal(pertes,1);assert.equal(minInliers,5);assert.equal(modele,'perspective');
  assert.deepEqual(trajectoire,analyse.rapport.trajectoire);
  assert.deepEqual(trajectoire.map(t=>t.etat),['reference','suivi','suivi','perdu','suivi']);
  assert.deepEqual(trajectoire[2].inliers,[0,1,2,3,4,5]);assert(trajectoire[2].confiances[6]>.9);
  assert.deepEqual(trajectoire[3].inliers,[]);assert.equal(trajectoire[3].erreurRmsPx,null);
  assert.deepEqual(trajectoire[3].mouvement,trajectoire[2].mouvement);
  assert.deepEqual(trajectoire[3].correction,trajectoire[2].correction);
  assert.deepEqual(trajectoire[4].inliers,[0,1,2,3,4,5,6]);
  const ligne=trajectoire[1],m=ligne.mouvement.homographie,inv=ligne.correction.homographie;
  const ecart=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const rms=Math.sqrt(ligne.inliers.reduce((s,i)=>s+ecart(proj(m,points[i]),ligne.points[i])**2,0)/ligne.inliers.length);
  assert(Math.abs(ligne.erreurRmsPx-rms)<.00015);
  const erreurs=[[10,10],[110,80],[58,41],[22,76],[94,18]].map(p=>{
    assert(ecart(proj(inv,proj(m,p)),p)<1e-8);
    return ecart(proj(connu,p),proj(m,p));
  });
  assert(Math.max(...erreurs)<.65,JSON.stringify(erreurs));
  const frames=imagesAPNG(nom);assert.equal(frames.length,images.length);
  let somme=0,n=0,frange=0;
  for(const [cx,cy] of points)for(let y=cy-5;y<=cy+5;y++)for(let x=cx-5;x<=cx+5;x++){
    const i=y*stride+1+4*x;somme+=Math.abs(frames[1][i]-frames[0][i]);n++;
  }
  assert(somme/n<4,'Écart photométrique moyen '+somme/n);
  for(let y=9;y<h-9;y++)for(let x=0;x<13;x++){
    const i=y*stride+1+4*x;
    if(frames[1][i+3]>16&&frames[1][i+3]<239){
      assert.deepEqual([...frames[1].subarray(i,i+3)],[0,125,225]);frange++;
    }
  }
  assert(frange>15);
  const ajuster=require('node:vm').runInThisContext('(()=>{'+fs.readFileSync(path.join(__dirname,'../studio/suivi.cjs'),'utf8')+
    '\nreturn consensusHomographie})()');
  function accord(reperes,m){
    const paires=reperes.map(([x,y],index)=>{const [u,v]=proj(m,[x,y]);return {x,y,u,v,index}});
    return ajuster(paires,5,.01,w,h);
  }
  const unite=[1,0,0,0,1,0,0,0,1],poles=[1,0,0,0,1,0,-1/110,0,1];
  assert.equal(accord(points.slice(0,5),unite).inliers.length,5);
  assert.equal(accord([[11,11],[22,22],[33,33],[44,44],[55,55]],unite),null);
  assert.equal(accord(points,poles),null);assert.equal(accord(points,[1,0,0,0,1,0,1/110,0,1]),null);
  console.log('Suivi de plan OK — erreur RMS',ligne.erreurRmsPx,'px, écart maximal au modèle',Math.max(...erreurs).toFixed(3),
    'px, écart photométrique moyen',(somme/n).toFixed(2),'sur 255.');
}finally{fs.rmSync(dossier,{recursive:true,force:true})}
