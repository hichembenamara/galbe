// Une piste H.264 Baseline sans images B. Le conteneur conserve une unité de temps par image.
function mp4(images,sync,avcC,w,h){
  const u8=(...a)=>new Uint8Array(a);
  const u16=n=>u8(n>>8,n);
  const u32=n=>u8(n>>>24,n>>>16,n>>>8,n);
  const blanc=n=>new Uint8Array(n),txt=s=>new TextEncoder().encode(s);
  function boite(n,...m){
    const len=m.reduce((sum,b)=>sum+(b.byteLength??b.size),8);
    if(!(len<2**32))throw Error('Film trop volumineux');
    return new Blob([u32(len),txt(n),...m]);
  }
  const plein=(n,flags,...b)=>boite(n,u32(flags),...b);
  const duree=u32(images.length),echelle=u32(24),un=u32(65536);
  const matrice=[un,blanc(12),un,blanc(12),u32(0x40000000)];
  const ftyp=boite('ftyp',txt('isom'),u32(512),txt('isomiso2avc1mp41'));
  const mvhd=plein('mvhd',0,blanc(8),echelle,duree,un,u16(256),blanc(10),...matrice,blanc(24),u32(2));
  const tkhd=plein('tkhd',7,blanc(8),u32(1),blanc(4),duree,blanc(16),...matrice,u32(w*65536),u32(h*65536));
  const mdhd=plein('mdhd',0,blanc(8),echelle,duree,u16(0x55c4),blanc(2));
  const hdlr=plein('hdlr',0,blanc(4),txt('vide'),blanc(12),txt('Galbe\0'));
  const vmhd=plein('vmhd',1,blanc(8));
  const dinf=boite('dinf',plein('dref',0,u32(1),plein('url ',1)));
  const avc=boite('avc1',blanc(6),u16(1),blanc(16),u16(w),u16(h),u32(72<<16),u32(72<<16),
    blanc(4),u16(1),blanc(32),u16(24),u16(65535),boite('avcC',avcC));
  function index(offset){
    const stbl=boite('stbl',plein('stsd',0,u32(1),avc),plein('stts',0,u32(1),duree,u32(1)),
      plein('stss',0,u32(sync.length),...sync.map(u32)),
      plein('stsc',0,u32(1),u32(1),duree,u32(1)),
      plein('stsz',0,u32(0),duree,...images.map(b=>u32(b.byteLength))),
      plein('stco',0,u32(1),u32(offset)));
    return boite('moov',mvhd,boite('trak',tkhd,boite('mdia',mdhd,hdlr,boite('minf',vmhd,dinf,stbl))));
  }
  return new Blob([ftyp,index(ftyp.size+index(0).size+8),boite('mdat',...images)],{type:'video/mp4'});
}
async function configFilm(canvas){
  if(typeof VideoEncoder==='undefined'||typeof VideoFrame==='undefined')return null;
  const {width,height}=canvas;
  const config={codec:'avc1.42E028',width,height,bitrate:Math.max(3000000,width*height*7),
    framerate:24,latencyMode:'quality',avc:{format:'avc'}};
  try{return (await VideoEncoder.isConfigSupported(config)).supported?config:null}
  catch{return null}
}
async function calculerFilm(config,canvas,dessiner,nombre,signal){
  const images=[],sync=[];
  let avcC,probleme,total=0;
  const stamp=i=>Math.round(i*1e6/24);
  const encodeur=new VideoEncoder({
    output(chunk,metadata){
      if(probleme)return;
      if(metadata?.decoderConfig?.description)avcC=new Uint8Array(metadata.decoderConfig.description);
      if(chunk.timestamp!==stamp(images.length)){probleme=Error('Ordre des images incorrect');return}
      total+=chunk.byteLength;
      if(total>192*1024*1024){probleme=Error('Film limité à 192 Mio');return}
      const octets=new Uint8Array(chunk.byteLength);chunk.copyTo(octets);
      images.push(octets);if(chunk.type==='key')sync.push(images.length);
    },
    error(e){probleme=e}
  });
  try{
    encodeur.configure(config);
    for(let i=0;i<nombre;i++){
      if(probleme)throw probleme;
      if(signal.aborted)return null;
      dessiner(i);
      const f=new VideoFrame(canvas,{timestamp:stamp(i),duration:stamp(i+1)-stamp(i)});
      try{encodeur.encode(f,{keyFrame:i%48===0})}finally{f.close()}
      if(i%4===0)await new Promise(r=>requestAnimationFrame(r));
      if(encodeur.encodeQueueSize>12)await encodeur.flush();
    }
    await encodeur.flush();
    if(probleme)throw probleme;
    if(signal.aborted)return null;
    if(!avcC||images.length!==nombre||sync[0]!==1)throw Error('Film incomplet');
    return mp4(images,sync,avcC,canvas.width,canvas.height);
  }finally{if(encodeur.state!=='closed')encodeur.close()}
}
