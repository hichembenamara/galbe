const assert=require('node:assert/strict');
const fs=require('node:fs');
const {tmpdir}=require('node:os');
const {join,resolve}=require('node:path');
const {spawnSync}=require('node:child_process');
const {crc32,inflateSync}=require('node:zlib');

const outil=process.env.GALBE_RENDU||resolve(__dirname,'../dist/galbe-rendu.cjs');
const tmp=fs.mkdtempSync(join(tmpdir(),'galbe-film-'));
const fichier=join(tmp,'plaque.galbescene');
const pose={p:[0,0,0],r:[0,0,0],s:[1,1,1]};
const scene={galbeScene:1,actif:1,objets:[{
  id:1,nom:'Plaque',groupe:'Collection',parent:0,visible:true,...pose,rgb:[255,0,0],metal:0,rough:.6,pile:[],
  cles:[{t:0,...pose},{t:2,...pose,p:[16,0,0]}],
  base:{pos:[-5,-5,0,5,-5,0,5,5,0,-5,5,0],faces:[0,1,2,0,2,3]}
}]};
const mini=['--largeur','64','--vue','dessus','--echantillons','1'];
const plage=['--debut','0','--fin','2','--fps','3'];

function lancer(nom,args,ok=true){
  const res=spawnSync(process.execPath,[outil,fichier,'--sortie',join(tmp,nom),...args],
    {encoding:'utf8',timeout:15000});
  assert.ifError(res.error);
  assert.equal(res.stderr,'');
  assert.equal(res.status,ok?0:1,res.stdout);
  const rapport=JSON.parse(res.stdout);
  assert.equal(rapport.ok,ok);
  if(!ok)assert(rapport.erreur);
  return rapport;
}

function inspecter(png){
  assert.equal(png.toString('hex',0,8),'89504e470d0a1a0a');
  const blocs=[];
  for(let i=8;i<png.length;){
    const fin=i+8+png.readUInt32BE(i);
    assert(fin+4<=png.length);
    assert.equal(crc32(png.subarray(i+4,fin)),png.readUInt32BE(fin));
    blocs.push([png.toString('ascii',i+4,i+8),png.subarray(i+8,fin)]);
    i=fin+4;
  }
  assert.deepEqual(blocs.map(([type])=>type),['IHDR','acTL','fcTL','IDAT',
    ...Array.from({length:5},()=>['fcTL','fdAT']).flat(),'IEND']);
  const entete=blocs[0][1], controle=blocs[1][1];
  assert.deepEqual([entete.readUInt32BE(0),entete.readUInt32BE(4)],[64,48]);
  assert.deepEqual([controle.readUInt32BE(0),controle.readUInt32BE(4)],[6,0]);
  let sequence=0;
  const centres=[];
  for(let i=2;i<blocs.length-1;i+=2){
    const frame=blocs[i][1], [type,data]=blocs[i+1];
    assert.deepEqual([0,4,8,12,16].map(k=>frame.readUInt32BE(k)),[sequence++,64,48,0,0]);
    assert.deepEqual([frame.readUInt16BE(20),frame.readUInt16BE(22),frame[24],frame[25]],[1,3,0,0]);
    if(type==='fdAT')assert.equal(data.readUInt32BE(0),sequence++);
    const lignes=inflateSync(type==='fdAT'?data.subarray(4):data),stride=64*4+1;
    assert.equal(lignes.length,48*stride);
    const xs=Array.from({length:64},(_,x)=>x).filter(x=>{
      const i=24*stride+1+4*x;
      return lignes[i]>lignes[i+1]+40;
    });
    assert(xs.length>8);
    centres.push((xs[0]+xs.at(-1))/2);
  }
  assert(centres.every((x,i)=>i===0||x>centres[i-1])&&centres.at(-1)-centres[0]>15,
    'translation visible dans un cadrage fixe : '+centres.join(', '));
}

try{
  const original=JSON.stringify(scene);
  fs.writeFileSync(fichier,original);
  const rapport=lancer('a.apng',[...mini,...plage]);
  assert.deepEqual([rapport.debut,rapport.fin,rapport.fps,rapport.images,rapport.duree],[0,2,3,6,2]);
  const a=fs.readFileSync(join(tmp,'a.apng'));
  assert.equal(a.length,rapport.octets);
  inspecter(a);
  lancer('b.apng',[...mini,...plage]);
  assert.deepEqual(fs.readFileSync(join(tmp,'b.apng')),a,'film déterministe');
  assert.equal(lancer('court.apng',[...mini,'--debut','.1','--fin','.2','--fps','3']).duree,1/3);
  assert.equal(lancer('planche.apng',['--largeur','65','--vue','planche','--echantillons','1',...plage]).hauteur,49);

  for(const args of [[],[...plage,'--temps','0'],['--debut','2','--fin','1','--fps','3'],
    ['--debut','0','--fin','2','--fps','0'],['--debut','0','--fin','2','--fps','2.5'],
    ['--debut','0','--fin','2','--fps','31'],['--debut','0','--fin','10','--fps','30'],
    ['--debut','0','--fin','4','--fps','30','--largeur','1600']])lancer('refus.apng',args,false);
  lancer('refus.png',plage,false);
  assert(!fs.existsSync(join(tmp,'refus.apng'))&&!fs.existsSync(join(tmp,'refus.png')));
  lancer('a.apng',[...mini,...plage],false);
  assert.deepEqual(fs.readFileSync(join(tmp,'a.apng')),a,'écrasement interdit');
  assert.equal(fs.readFileSync(fichier,'utf8'),original,'scène intacte');
  assert(!fs.readdirSync(tmp).some(nom=>nom.startsWith('.galbe-rendu-')));
  console.log('Film APNG autonome, cadence, cadrage fixe, déterminisme et refus OK');
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
