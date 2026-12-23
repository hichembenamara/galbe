'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {crc32,deflateSync,inflateSync}=require('node:zlib'),{execFileSync}=require('node:child_process');
const agent=path.resolve(process.env.GALBE_AGENT||path.join(__dirname,'../dist/galbe-agent.cjs'));
const dossier=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-recalage-'));
const w=96,h=82,stride=4*w+1,points=[[25,19],[70,21],[25,60],[70,58]];
const angle=4.5*Math.PI/180,echelle=1.05,tx=2,ty=-3;
const a=echelle*Math.cos(angle),b=echelle*Math.sin(angle);
function bloc(type,data){
  const buf=Buffer.alloc(12+data.length);
  buf.writeUInt32BE(data.length);buf.write(type,4);data.copy(buf,8);
  buf.writeUInt32BE(crc32(buf.subarray(4,-4)),buf.length-4);return buf;
}
function source(nom,image){
  const scan=Buffer.alloc(h*stride),entete=Buffer.alloc(13);
  entete.writeUInt32BE(w);entete.writeUInt32BE(h,4);entete[8]=8;entete[9]=6;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    let valeur=28;
    for(const [k,[cx,cy]] of points.entries()){
      if(image===3&&k>0)continue;
      const X=x-tx,Y=y-ty-(image===2&&k===3?8:0);
      const u=(image?(a*X+b*Y)/echelle**2:x)-cx,v=(image?(-b*X+a*Y)/echelle**2:y)-cy;
      valeur+=158*Math.exp(-((u+1)**2/5+(v-1)**2/7))+91*Math.exp(-((u-3)**2/3+(v+2)**2/5));
    }
    const gris=Math.round(valeur);
    scan.set(x<10?[255,0,0,0]:x<15?[0,125,225,255]:[gris,gris,gris,255],stride*y+1+4*x);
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
  const octets=fs.readFileSync(path.join(dossier,nom)),blocs=[];
  for(let i=8;i<octets.length;){
    const n=octets.readUInt32BE(i),type=octets.toString('ascii',i+4,i+8),data=octets.subarray(i+8,i+8+n);
    if(type==='fcTL')blocs.push([]);
    if(type==='IDAT')blocs.at(-1).push(data);
    if(type==='fdAT')blocs.at(-1).push(data.subarray(4));
    i+=12+n;
  }
  return blocs.map(g=>inflateSync(Buffer.concat(g)));
}
try{
  const images=Array.from({length:5},(_,i)=>'vue-'+i+'.png');
  images.forEach(source);
  const q={action:'suivreImages',images,points,rayon:6,recherche:12,tolerancePx:1};
  const sortie='recalage.apng';
  const [analyse,film,collision,deux]=session([q,{...q,nom:sortie},{...q,nom:sortie},{...q,points:points.slice(0,2)}]);
  assert(analyse.ok,analyse.erreur);assert(film.ok,film.erreur);assert(deux.ok,deux.erreur);
  assert.match(collision.erreur,/existe/);assert.equal(analyse.revision,0);assert.equal(analyse.rapport.sortie,null);
  assert.equal(deux.rapport.minInliers,2);assert.equal(analyse.rapport.minInliers,3);
  const {trajectoire,pertes}=film.rapport;
  assert.deepEqual(trajectoire,analyse.rapport.trajectoire);assert.equal(pertes,1);
  assert.deepEqual(trajectoire.map(f=>f.etat),['reference','suivi','suivi','perdu','suivi']);
  assert.deepEqual(trajectoire[2].inliers,[0,1,2]);assert(trajectoire[2].confiances[3]>.9);
  assert.deepEqual(trajectoire[3].correction,trajectoire[2].correction);
  assert.deepEqual(trajectoire[3].mouvement,trajectoire[2].mouvement);
  assert.deepEqual(trajectoire[3].points.slice(1),[null,null,null]);assert.deepEqual(trajectoire[4].inliers,[0,1,2,3]);
  const m=trajectoire[1].mouvement,c=trajectoire[1].correction;
  assert(Math.abs(m.rotationDeg-4.5)<.2&&Math.abs(m.echelle-echelle)<.006,JSON.stringify(m));
  assert(Math.hypot(m.translation[0]-tx,m.translation[1]-ty)<.4);
  assert(Math.abs(m.rotationDeg+c.rotationDeg)<.001&&Math.abs(m.echelle*c.echelle-1)<.0002);
  const films=imagesAPNG(sortie);assert.equal(films.length,images.length);
  let somme=0,n=0,frange=0;
  for(const [cx,cy] of points)for(let y=cy-5;y<=cy+5;y++)for(let x=cx-5;x<=cx+5;x++){
    const i=y*stride+1+4*x;
    somme+=Math.abs(films[1][i]-films[0][i]);n++;
  }
  assert(somme/n<4,'Écart photométrique moyen '+somme/n);
  // Entre le rouge entièrement transparent et le cyan opaque, le cyan reste pur.
  for(let y=9;y<h-9;y++)for(let x=0;x<22;x++){
    const i=y*stride+1+4*x;
    if(films[1][i+3]>16&&films[1][i+3]<239){
      assert.deepEqual([...films[1].subarray(i,i+3)],[0,125,225]);frange++;
    }
  }
  assert(frange>15);
  const invalides=[
    [{point:points[0]},/soit/],[{points:[points[0]]},/2 à 16/],[{points:Array(17).fill(points[0])},/2 à 16/],
    [{points:[[25,19],[25.1,19.1]]},/confondus/],[{points:[[1,1],points[0]]},/bords/],
    [{points:[[null,19],points[1]]},/paires/],[{minInliers:1},/minInliers/],[{minInliers:5},/minInliers/],
    [{tolerancePx:0},/tolerancePx/],[{rayon:16,recherche:48},/budget/i]
  ];
  session(invalides.map(([options])=>({...q,nom:'inacheve.apng',...options}))).forEach((r,i)=>{
    assert.equal(r.ok,false);assert.match(r.erreur,invalides[i][1]);
  });
  assert.equal(fs.existsSync(path.join(dossier,'inacheve.apng')),false);
  console.log('Recalage multipoint OK : angle',m.rotationDeg,'°, échelle',m.echelle,'et écart photométrique moyen',(somme/n).toFixed(2));
}finally{fs.rmSync(dossier,{recursive:true,force:true})}
