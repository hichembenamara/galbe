const assert=require('node:assert/strict');
const fs=require('node:fs');
const {tmpdir}=require('node:os');
const {join,resolve}=require('node:path');
const {spawnSync}=require('node:child_process');
const {crc32,inflateSync}=require('node:zlib');

const outil=process.env.GALBE_RENDU||resolve(__dirname,'../dist/galbe-rendu.cjs');
const tmp=fs.mkdtempSync(join(tmpdir(),'galbe-image-'));
const chemin=nom=>join(tmp,nom);
const fichier=chemin('piece.galbescene');
const base={pos:[-10,-10,0,10,-10,0,10,10,0,-10,10,0],faces:[0,1,2,0,2,3],
  uv:Array(12).fill(.5),coutures:Array(6).fill(0)};
const pose={p:[0,0,0],r:[0,0,0],s:[1,1,1]};
const objet={id:1,nom:'Plaque',groupe:'Collection',parent:0,visible:true,...pose,
  rgb:[0,255,0],metal:0,rough:.6,pile:[],cles:[{t:0,...pose},{t:2,...pose,p:[8,0,0]}],base,texture:0};
const scene={galbeScene:4,actif:1,objets:[objet,{...objet,id:2,visible:false,cles:[],p:[100000,0,0]}],
  textures:[{largeur:1,hauteur:1,pixels:'/wAA'}],
  vue:{az:0,el:Math.PI/2,zoom:.8,pan:[0,0],mid:[0,0,0],diam:30,t:1,soleil:-90,largeur:512,fond:'transparent'}};

function lancer(args,ok=true){
  const res=spawnSync(process.execPath,[outil,...args],{encoding:'utf8',timeout:15000});
  assert.ifError(res.error);
  assert.equal(res.stderr,'');
  assert.equal(res.status,ok?0:1,res.stdout);
  const rapport=JSON.parse(res.stdout);
  assert.equal(rapport.ok,ok);
  if(!ok)assert(rapport.erreur);
  return rapport;
}

function lirePNG(chemin){
  const png=fs.readFileSync(chemin);
  assert.equal(png.toString('hex',0,8),'89504e470d0a1a0a');
  const blocs=[];
  for(let i=8;i<png.length;){
    const n=png.readUInt32BE(i),fin=i+8+n;
    assert.equal(crc32(png.subarray(i+4,fin)),png.readUInt32BE(fin));
    blocs.push([png.toString('ascii',i+4,i+8),png.subarray(i+8,fin)]);
    i=fin+4;
  }
  assert.deepEqual(blocs.map(([type])=>type),['IHDR','IDAT','IEND']);
  const entete=blocs[0][1],w=entete.readUInt32BE(0),h=entete.readUInt32BE(4);
  assert.deepEqual([...entete.subarray(8)],[8,6,0,0,0]);
  const stride=1+4*w,rgba=inflateSync(blocs[1][1]);
  assert.equal(rgba.length,h*stride);
  for(let y=0;y<h;y++)assert.equal(rgba[y*stride],0);
  const pixel=(x,y)=>[...rgba.subarray(y*stride+1+4*x,y*stride+1+4*x+4)];
  return {w,h,pixel,png};
}

try{
  const original=JSON.stringify(scene);
  fs.writeFileSync(fichier,original);
  assert.match(lancer(['--aide']).usage,/--vue/);
  const rep=lancer([fichier,'--sortie',chemin('sauvee.png')]);
  assert.deepEqual([rep.vue,rep.temps,rep.largeur,rep.hauteur,rep.echantillons,rep.objets,rep.triangles],
    ['enregistree',1,512,384,4,1,2]);
  const mini=['--largeur','64','--echantillons','1'];
  const image=(nom,options=[])=>{
    const sortie=chemin(nom+'.png');
    const resultat=lancer([fichier,'--sortie',sortie,...mini,...options]);
    const lu=lirePNG(sortie);
    assert.deepEqual([lu.w,lu.h,lu.png.length],[64,48,resultat.octets]);
    return lu;
  };
  const a=image('a'),b=image('b');
  assert.deepEqual(a.png,b.png,'rendu déterministe');
  const [r,g,bleu,alpha]=a.pixel(32,24);
  assert(r>g+70&&r>bleu+70&&alpha===255,'texture rouge et canal alpha');
  assert.equal(a.pixel(0,0)[3],0,'fond transparent enregistré');
  assert.equal(a.pixel(20,24)[3],0,'la pose enregistrée décale la plaque');
  assert.equal(image('debut',['--temps','0']).pixel(20,24)[3],255,'le temps remplace la pose enregistrée');
  assert.equal(image('cadre',['--vue','dessus']).pixel(32,24)[3],255,'cadrage des objets visibles');
  assert.equal(image('face',['--vue','face']).pixel(32,24)[3],0,'vue tangente à la plaque');

  const planche=chemin('planche.png');
  lancer([fichier,'--sortie',planche,'--vue','planche','--largeur','65','--echantillons','1']);
  const p=lirePNG(planche);
  assert.deepEqual([p.w,p.h],[65,49]);
  assert.deepEqual([[16,12],[48,12],[16,36],[48,36]].map(([x,y])=>p.pixel(x,y)[3]),[0,255,0,255]);
  const sansVue=chemin('sans-vue.galbescene');
  fs.writeFileSync(sansVue,JSON.stringify({...scene,vue:undefined}));
  assert.equal(lancer([sansVue,'--sortie',chemin('iso.png'),...mini]).vue,'iso');

  const echec=chemin('echec.png');
  for(const invalide of [['--vue','constructor'],['--largeur','1601'],['--echantillons','2'],['--temps','NaN'],
    ['--vue','face','--vue','iso']])lancer([fichier,'--sortie',echec,...invalide],false);
  const malforme=chemin('malforme.galbescene');
  fs.writeFileSync(malforme,'{');
  const vide=chemin('vide.galbescene');
  fs.writeFileSync(vide,'{"galbeScene":1,"actif":0,"objets":[]}');
  const volumineux=chemin('volumineux.galbescene');
  fs.writeFileSync(volumineux,'');
  fs.truncateSync(volumineux,48*1024*1024+1);
  for(const source of [malforme,vide,volumineux,tmp])lancer([source,'--sortie',echec,...mini],false);
  assert(!fs.existsSync(echec));
  lancer([fichier,'--sortie',chemin('a.png'),...mini],false);
  assert.deepEqual(fs.readFileSync(chemin('a.png')),a.png,'écrasement interdit');
  assert.equal(fs.readFileSync(fichier,'utf8'),original,'scène intacte');
  assert(!fs.readdirSync(tmp).some(nom=>nom.startsWith('.galbe-rendu-')),'sorties temporaires retirées');
  console.log('Rendu PNG autonome, textures, animation, cadrage, planche et refus OK');
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
