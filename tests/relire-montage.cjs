const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {inflateSync}=require('node:zlib');

const agent=process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs');
const rendu=process.env.GALBE_RENDU||path.resolve(__dirname,'../dist/galbe-rendu.cjs');
const dossier=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-montage-'));
const fichier=n=>path.join(dossier,n);

function lancer(programme,args){
  const r=spawnSync(process.execPath,[programme,...args],{cwd:dossier,encoding:'utf8',timeout:120000});
  if(r.error)throw r.error;
  assert.equal(r.status,0,r.stderr||r.stdout);
}
function blocs(b,debut,fin){
  const resultat=[];
  while(debut<fin){
    assert.ok(debut+8<=fin,'Bloc RIFF tronqué');
    const type=b.toString('ascii',debut,debut+4),taille=b.readUInt32LE(debut+4),p=debut+8;
    assert.ok(p+taille<=fin,'Données RIFF tronquées');
    resultat.push({type,pos:debut,data:b.subarray(p,p+taille)});
    debut=p+taille+(taille&1);
  }
  assert.equal(debut,fin);
  return resultat;
}
function lirePNG(nom){
  const b=fs.readFileSync(nom),signature=Buffer.from('89504e470d0a1a0a','hex');
  assert(b.subarray(0,8).equals(signature));
  let w,h,profondeur,couleur,entrelace,compressed=Buffer.alloc(0);
  for(let p=8;p<b.length;){
    const taille=b.readUInt32BE(p),type=b.toString('ascii',p+4,p+8),data=b.subarray(p+8,p+8+taille);p+=12+taille;
    if(type==='IHDR'){w=data.readUInt32BE(0);h=data.readUInt32BE(4);profondeur=data[8];couleur=data[9];entrelace=data[12]}
    if(type==='IDAT')compressed=Buffer.concat([compressed,data]);
    if(type==='IEND')break;
  }
  assert.equal(profondeur,8);assert.ok(couleur===2||couleur===6);assert.equal(entrelace,0);
  const channels=couleur===6?4:3,stride=w*channels,raw=inflateSync(compressed),pixels=Buffer.alloc(w*h*3);
  assert.equal(raw.length,h*(stride+1));
  let previous=Buffer.alloc(stride);
  for(let y=0;y<h;y++){
    const filter=raw[y*(stride+1)],row=Buffer.from(raw.subarray(y*(stride+1)+1,(y+1)*(stride+1)));
    for(let i=0;i<stride;i++){
      const a=i>=channels?row[i-channels]:0,bb=previous[i],c=i>=channels?previous[i-channels]:0;
      let predict=0;
      if(filter===1)predict=a;
      else if(filter===2)predict=bb;
      else if(filter===3)predict=Math.floor((a+bb)/2);
      else if(filter===4){const q=a+bb-c,pa=Math.abs(q-a),pb=Math.abs(q-bb),pc=Math.abs(q-c);predict=pa<=pb&&pa<=pc?a:pb<=pc?bb:c}
      else assert.equal(filter,0,'Filtre PNG inconnu');
      row[i]=(row[i]+predict)&255;
    }
    for(let x=0;x<w;x++)for(let c=0;c<3;c++)pixels[3*(y*w+x)+c]=row[channels*x+c];
    previous=row;
  }
  return {w,h,pixels};
}
function lireAVI(nom){
  const b=fs.readFileSync(nom);
  assert.equal(b.toString('ascii',0,4),'RIFF');assert.equal(b.readUInt32LE(4),b.length-8);
  assert.equal(b.toString('ascii',8,12),'AVI ');
  const racine=blocs(b,12,b.length),movi=racine.find(x=>x.type==='LIST'&&x.data.toString('ascii',0,4)==='movi');
  assert(movi,'LIST movi absent');
  const hdrl=racine.find(x=>x.type==='LIST'&&x.data.toString('ascii',0,4)==='hdrl');
  assert(hdrl,'LIST hdrl absent');
  const listes=blocs(hdrl.data,4,hdrl.data.length),avih=listes.find(x=>x.type==='avih');
  assert(avih,'avih absent');
  const [video,audio]=listes.filter(x=>x.type==='LIST'&&x.data.toString('ascii',0,4)==='strl');
  const strl=x=>blocs(x.data,4,x.data.length),vh=strl(video).find(x=>x.type==='strh'),ah=strl(audio).find(x=>x.type==='strh');
  assert(vh&&ah);
  const frames=[],son=[];
  for(const x of blocs(movi.data,4,movi.data.length)){
    if(x.type==='00db')frames.push(x.data);
    if(x.type==='01wb')son.push(x.data);
  }
  return {b,avih:avih.data,vh:vh.data,ah:ah.data,frames,son:Buffer.concat(son)};
}
function comparerImage(frame,ref){
  const ligne=(3*ref.w+3)&~3;
  assert.equal(frame.length,ligne*ref.h);
  for(let y=0;y<ref.h;y++)for(let x=0;x<ref.w;x++)for(let c=0;c<3;c++)
    assert.equal(frame[y*ligne+3*x+c],ref.pixels[3*((ref.h-1-y)*ref.w+x)+(2-c)],`pixel ${x},${y}, canal ${c}`);
}

try{
  for(const nom of ['Embleme','Optique'])
    lancer(agent,['--vide','--requete',path.resolve(__dirname,'../examples/'+nom+'.json'),'--sortie',nom+'.galbescene']);
  for(const nom of ['Embleme','Optique'])
    lancer(rendu,[nom+'.galbescene','--sortie',nom+'.png','--temps','0','--largeur','96','--vue','camera','--echantillons','1']);
  const montage={largeur:96,fps:12,echantillons:1,
    plans:[{source:'Embleme.galbescene',debut:0,images:3,vue:'camera'},
      {source:'Optique.galbescene',debut:0,images:4,vue:'camera'}],
    pistes:[{debut:.25,duree:.2,gain:.3,onde:'sinus',frequence:440}]};
  fs.writeFileSync(fichier('Film.galbemontage'),JSON.stringify(montage));
  lancer(rendu,['Film.galbemontage','--sortie','Film.avi']);
  const avi=lireAVI(fichier('Film.avi')),a=avi.avih;
  assert.equal(a.readUInt32LE(0),Math.round(1e6/12));assert.equal(a.readUInt32LE(16),7);
  assert.equal(a.readUInt32LE(32),96);assert.equal(a.readUInt32LE(36),72);
  assert.equal(avi.vh.toString('ascii',0,8),'vidsDIB ');assert.equal(avi.vh.readUInt32LE(24),12);
  assert.equal(avi.frames.length,7);
  const embleme=lirePNG(fichier('Embleme.png')),optique=lirePNG(fichier('Optique.png'));
  assert.deepEqual([embleme.w,embleme.h],[96,72]);assert.deepEqual([optique.w,optique.h],[96,72]);
  for(let i=0;i<3;i++)comparerImage(avi.frames[i],embleme);
  for(let i=3;i<7;i++)comparerImage(avi.frames[i],optique);
  assert.equal(avi.ah.toString('ascii',0,4),'auds');
  assert.equal(avi.ah.readUInt32LE(24)/avi.ah.readUInt32LE(20),48000);
  assert.equal(avi.ah.readUInt32LE(32),28000);
  assert.equal(avi.son.length,7*4000*4,'PCM stéréo : 28 000 échantillons par canal');
  for(let i=0;i<12000*2;i++)assert.equal(avi.son.readInt16LE(2*i),0,'silence avant la coupe');
  assert.equal(avi.son.readInt16LE(4*12000),0,'sinus nul au début de la piste');
  assert(avi.son.readInt16LE(4*12001)>0,'attaque audio juste après la coupe à 0,25 s');
  assert(avi.son.subarray(4*12001).some(v=>v!==0),'piste audible encodée');
  console.log('Montage autonome OK : 7 images, coupe exacte, PNG RGB, PCM stéréo et attaque à 0,25 s.');
}finally{fs.rmSync(dossier,{recursive:true,force:true})}
