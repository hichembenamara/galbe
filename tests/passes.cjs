'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {crc32}=require('node:zlib');
const source=fs.readFileSync(path.join(__dirname,'../studio/passes.cjs'),'utf8');
const {creerPasses,encoderPasses,lirePasses}=vm.runInNewContext(source+'\n;({creerPasses,encoderPasses,lirePasses})',
  {fs,Buffer,TextDecoder,crc32,Float64Array,Float32Array,Uint32Array,Uint16Array,Uint8Array});
const meta={largeur:33,hauteur:25,vue:'iso',temps:2.5,echantillons:4,transparent:false,galbeScene:11,revision:null,
  matieres:[{objet:999999999,nom:'Pièce',indice:0,matiere:'Albédo'},{objet:5,nom:'Pied',indice:2,matiere:'Émail'}]};
const repertoire=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-passes-'));
const fichier=path.join(repertoire,'test.galbepasses');
function invalide(b,raison,crc=true){
  if(crc)b.writeUInt32LE(crc32(b.subarray(0,-4)),b.length-4);
  fs.writeFileSync(fichier,b);
  assert.throws(()=>lirePasses(fichier),raison);
}
try{
  const p=creerPasses(meta),n=825;
  for(const [nom,k,Type] of [['premier',3,Float64Array],['fond',3,Float64Array],['profondeur',1,Float32Array],
    ['normale',3,Float32Array],['objet',1,Uint32Array],['matiere',1,Uint16Array],['couverture',1,Uint8Array]]){
    assert(p[nom] instanceof Type);
    assert.equal(p[nom].length,n*k);
    assert.equal(p[nom].buffer,p.premier.buffer);
    assert(p[nom].every(x=>x===0));
  }
  p.premier.set([.123456789012345,128,-1e-10]);
  p.fond.set([.5,.75,1,1,1,1]);
  p.objet[0]=meta.matieres[0].objet;p.matiere[0]=1;p.profondeur[0]=3.5;p.normale[2]=-1;
  p.couverture[0]=1;p.couverture[1]=3;p.premier[3]=.25;
  p.objet[n-1]=5;p.matiere[n-1]=2;p.couverture[n-1]=4;p.profondeur[n-1]=7;p.normale[(n-1)*3]=1;
  const b=Buffer.from(encoderPasses(p));
  assert.equal(b.toString('ascii',0,8),'GALBEPAS');assert.equal(b.readUInt32LE(8),1);
  const finMeta=16+b.readUInt32LE(12),debut=Math.ceil(finMeta/8)*8;
  assert.equal(b.length,debut+71*n+4);
  assert.equal(b.readDoubleLE(debut),p.premier[0]);assert.equal(b.readUInt32LE(b.length-4),crc32(b.subarray(0,-4)));
  fs.writeFileSync(fichier,b);
  const q=lirePasses(fichier);
  for(const galbeScene of [12,13,14,18,19,20,21]){
    const alpha=creerPasses({...meta,galbeScene});
    alpha.couverture[0]=.25;
    const donnees=encoderPasses(alpha);
    assert.equal(donnees.readUInt32LE(8),2);
    fs.writeFileSync(fichier,donnees);
    const relu=lirePasses(fichier);
    assert.equal(relu.couverture[0],.25);
    assert.equal(relu.meta.galbeScene,galbeScene);
  }
  for(const galbeScene of [1,11,12,14,18]){
    const h=creerPasses({...meta,galbeScene,hdr:true});
    h.fondHDR[0]=201.125;
    h.couverture[1]=.25;
    h.premierHDR[4]=1e6;
    const sortie=Buffer.from(encoderPasses(h));
    assert.equal(sortie.readUInt32LE(8),3);
    const plans=Math.ceil((16+sortie.readUInt32LE(12))/8)*8;
    assert.equal(sortie.length,plans+102*n+4);
    fs.writeFileSync(fichier,sortie);
    const v=lirePasses(fichier);
    assert.deepEqual(v.premierHDR,h.premierHDR);assert.deepEqual(v.fondHDR,h.fondHDR);
    assert.deepEqual(encoderPasses(v),sortie);
    const faux=Buffer.from(sortie);faux.writeUInt32LE(2,8);invalide(faux,/En-tête/);
    const casse=Buffer.from(sortie);casse[plans]^=1;invalide(casse,/Intégrité/,false);
    invalide(Buffer.from(sortie.subarray(0,-1)),/Taille/);
    for(const valeur of [NaN,Infinity,-1,1]){
      const mauvais=Buffer.from(sortie);
      mauvais.writeFloatLE(valeur,plans+56*n);invalide(mauvais,/Radiance/);
    }
    h.fondHDR[0]=NaN;assert.throws(()=>encoderPasses(h),/Radiance/);
  }
  assert.equal(JSON.stringify(q.meta),JSON.stringify(meta));
  for(const nom of Object.keys(p).filter(k=>k!=='meta'))assert.deepEqual(q[nom],p[nom]);
  assert.deepEqual(encoderPasses(q),b);
  assert.deepEqual(encoderPasses({...p,premier:new Float64Array(p.premier)}),b);
  const modifier=(offset,fn,raison)=>{
    const altere=Buffer.from(b);fn(altere,offset);invalide(altere,raison);
  };
  modifier(0,(a,o)=>a[o]=0,/En-tête/);
  modifier(8,(a,o)=>a.writeUInt32LE(2,o),/En-tête/);
  modifier(12,(a,o)=>a.writeUInt32LE(2**30,o),/En-tête/);
  modifier(16,(a,o)=>a[o]=255,/utf-8/i);
  if(debut>finMeta)modifier(finMeta,(a,o)=>a[o]=1,/Alignement/);
  invalide(Buffer.concat([b,Buffer.from([0])]),/Taille/);
  invalide(Buffer.from(b.subarray(0,-1)),/Taille/);
  const casse=Buffer.from(b);casse[debut]^=1;invalide(casse,/Intégrité/,false);
  modifier(debut,(a,o)=>a.writeDoubleLE(NaN,o),/Couleur/);
  modifier(debut+48*n,(a,o)=>a.writeFloatLE(-1,o),/Impact/);
  modifier(debut+52*n,(a,o)=>a.writeFloatLE(.5,o),/Impact/);
  modifier(debut+64*n,(a,o)=>a.writeUInt32LE(5,o),/Impact/);
  modifier(debut+68*n,(a,o)=>a.writeUInt16LE(0,o),/Impact/);
  modifier(debut+70*n,(a,o)=>a[o]=0,/Couverture/);
  modifier(debut+70*n+1,(a,o)=>a[o]=4,/Couverture/);
  modifier(debut+48*n+8,(a,o)=>a.writeFloatLE(1,o),/fond/);
  for(const inval of [{hdr:false},{hdr:1},{hdr:null},{hauteur:26},{temps:Infinity},{largeur:1601},{echantillons:3},{vue:'profil'},
    {transparent:1},{galbeScene:22},{revision:-1},{matieres:[]},{extra:true},{matieres:Array(1089).fill(meta.matieres[0])},
    {matieres:[meta.matieres[0],meta.matieres[0]]},{matieres:[{...meta.matieres[0],nom:''}]},
    {matieres:[meta.matieres[0],{...meta.matieres[0],indice:1,nom:'Autre'}]}])
    assert.throws(()=>creerPasses({...meta,...inval}),/passes/);
  assert.throws(()=>encoderPasses({...p,objet:new Uint16Array(n)}),/Plan/);
  assert.throws(()=>lirePasses(repertoire),/ordinaire/);
  const lien=path.join(repertoire,'lien');
  try{fs.symlinkSync(fichier,lien,'file')}catch(e){if(process.platform!=='win32'||e.code!=='EPERM')throw e}
  if(fs.existsSync(lien))assert.throws(()=>lirePasses(lien),/ordinaire/);
  fs.writeFileSync(fichier,'');fs.truncateSync(fichier,200*1024*1024);
  assert.throws(()=>lirePasses(fichier),/taille/);
  console.log('Passes v1 à v3 : aller-retour exact, contrôles des plans, tailles et intégrité vérifiés.');
}finally{fs.rmSync(repertoire,{recursive:true,force:true})}
