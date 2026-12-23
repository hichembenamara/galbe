const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {join}=require('node:path');
const {tmpdir}=require('node:os');

const source=fs.readFileSync(join(__dirname,'../studio/avi.cjs'),'utf8');
const encoder=vm.runInNewContext(source+'\necrireAVI',{fs,Buffer});
const dossier=fs.mkdtempSync(join(tmpdir(),'galbe-avi-'));
const sortie=join(dossier,'film.avi');
function ecrire(...args){
  const fd=fs.openSync(sortie,'w');
  try{return encoder(fd,...args)}finally{fs.closeSync(fd)}
}

function blocs(b,debut,fin){
  const resultat=[];
  while(debut<fin){
    const type=b.toString('ascii',debut,debut+4),taille=b.readUInt32LE(debut+4),p=debut+8;
    assert.ok(p+taille<=fin);
    resultat.push({type,pos:debut,data:b.subarray(p,p+taille)});
    debut=p+taille+(taille%2);
  }
  assert.equal(debut,fin);
  return resultat;
}
function ouvrirListe(bloc,type){
  assert.equal(bloc.type,'LIST');
  assert.equal(bloc.data.toString('ascii',0,4),type);
  return blocs(bloc.data,4,bloc.data.length);
}
function mots(b,offsets){return offsets.map(p=>b.readUInt32LE(p))}

function verifier(w,h,fps,n){
  const son=Buffer.alloc(n*4*48000/fps);
  for(let i=0;i<son.length;i+=2)son.writeInt16LE((i*37)%65536-32768,i);
  const composante=(i,x,y,c)=>(29*i+11*x+53*y+67*c)%256;
  let appels=0;
  const rep=ecrire(w,h,fps,n,son,i=>{
    assert.equal(i,appels++);
    const pixels=new Uint8ClampedArray(w*h*4);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const p=4*(y*w+x);
      for(let c=0;c<3;c++)pixels[p+c]=composante(i,x,y,c);
      pixels[p+3]=255;
    }
    return pixels;
  });
  const b=fs.readFileSync(sortie);
  assert.equal(appels,n);
  assert.equal(rep.octets,b.length);
  assert.equal(b.toString('ascii',0,4),'RIFF');
  assert.equal(b.readUInt32LE(4),b.length-8);
  assert.equal(b.toString('ascii',8,12),'AVI ');
  const racine=blocs(b,12,b.length);
  assert.deepEqual(racine.map(t=>t.type),['LIST','LIST','idx1']);
  const [avih,v,a]=ouvrirListe(racine[0],'hdrl');
  assert.equal(avih.type,'avih');
  assert.deepEqual(mots(avih.data,[0,12,16,24,32,36]),[Math.round(1e6/fps),0x110,n,2,w,h]);
  const [vh,vf]=ouvrirListe(v,'strl'),[ah,af]=ouvrirListe(a,'strl');
  assert.deepEqual([vh.type,vf.type,ah.type,af.type],['strh','strf','strh','strf']);
  assert.equal(vh.data.toString('ascii',0,8),'vidsDIB ');
  assert.deepEqual(mots(vh.data,[20,24,32,44]),[1,fps,n,0]);
  assert.deepEqual([vh.data.readInt16LE(52),vh.data.readInt16LE(54)],[w,h]);
  assert.deepEqual(mots(vf.data,[0,4,8,16]),[40,w,h,0]);
  assert.equal(vf.data.readUInt16LE(12),1);
  assert.equal(vf.data.readUInt16LE(14),24);
  assert.equal(ah.data.toString('ascii',0,4),'auds');
  assert.equal(ah.data.readUInt32LE(24)/ah.data.readUInt32LE(20),48000);
  assert.deepEqual(mots(ah.data,[32,44]),[son.length/4,4]);
  assert.deepEqual([af.data.readUInt16LE(0),af.data.readUInt16LE(2),...mots(af.data,[4,8]),
    af.data.readUInt16LE(12),af.data.readUInt16LE(14)],[1,2,48000,192000,4,16]);
  const morceaux=ouvrirListe(racine[1],'movi'),index=racine[2].data;
  assert.equal(morceaux.length,2*n);
  assert.equal(index.length,16*morceaux.length);
  const piste=[];
  for(const [k,{type,pos,data}] of morceaux.entries()){
    const i=Math.floor(k/2),p=16*k;
    assert.equal(index.toString('ascii',p,p+4),type);
    assert.deepEqual(mots(index,[p+4,p+8,p+12]),[16,pos,data.length]);
    if(k%2){
      assert.equal(type,'01wb');
      assert.equal(data.length,son.length/n);
      piste.push(data);
    }else{
      assert.equal(type,'00db');
      const ligne=(3*w+3)&~3;
      assert.equal(data.length,ligne*h);
      assert.equal(vf.data.readUInt32LE(20),data.length);
      for(let y=0;y<h;y++){
        const debut=y*ligne;
        for(let x=0;x<w;x++)for(let c=0;c<3;c++)
          assert.equal(data[debut+3*x+c],composante(i,x,h-y-1,2-c));
        for(let p=3*w;p<ligne;p++)assert.equal(data[debut+p],0);
      }
    }
  }
  assert.deepEqual(Buffer.concat(piste),son);
}
try{
  verifier(1,1,1,1);
  verifier(2,2,60,120);
  verifier(3,2,24,3);
  verifier(4,3,30,2);
  verifier(1600,1200,60,1);
  const p=Buffer.alloc(3200),image=()=>new Uint8ClampedArray([0,0,0,255]);
  for(const [w,h,f,n] of [[0,1,60,1],[1601,1,60,1],[1,1201,60,1],[1,0,60,1],[1,1,0,1],
    [1,1,29,1],[1,1,61,1],[1,1,60,0],[1,1,60,121],[1.5,1,60,1],[1,1,60,1.5]])
    assert.throws(()=>ecrire(w,h,f,n,p,image),/AVI/);
  for(const son of [p.subarray(1),Buffer.alloc(3201),new Uint8Array(3200)])
    assert.throws(()=>ecrire(1,1,60,1,son,image),/PCM/);
  assert.throws(()=>ecrire(1,1,60,1,p,null),/Source vidéo/);
  for(const pixels of [null,new Uint8Array(4),new Uint8ClampedArray(0)])
    assert.throws(()=>ecrire(1,1,60,1,p,()=>pixels),/Image RGBA/);
  assert.throws(()=>ecrire(1,1,60,1,p,()=>new Uint8ClampedArray(4)),/opaque/);
  console.log('AVI vérifié : RIFF, index, BGR, alignement, PCM, entrelacement et bornes.');
}finally{fs.rmSync(dossier,{recursive:true,force:true})}
