const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process'),{crc32,deflateSync}=require('node:zlib');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-normales-cli-'));
const agent=process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs');
function bloc(nom,contenu){const b=Buffer.alloc(12+contenu.length);b.writeUInt32BE(contenu.length);b.write(nom,4);b.set(contenu,8);b.writeUInt32BE(crc32(b.subarray(4,-4)),b.length-4);return b}
function png(type,w,h,raw){return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),bloc('IHDR',Buffer.from([0,0,0,w,0,0,0,h,8,type,0,0,0])),bloc('IDAT',deflateSync(raw)),bloc('IEND',Buffer.alloc(0))])}
function cli(args,input='',ok=true){const r=spawnSync(process.execPath,[agent,...args],{cwd:tmp,input,encoding:'utf8'});assert.equal(r.status,ok?0:1,r.stdout+'\n'+r.stderr);const q=JSON.parse(r.stdout);assert.equal(q.ok,ok);return q}
const file=n=>path.join(tmp,n),read=n=>fs.readFileSync(file(n));
try{
  // Two pixels have distinct raw tangent-space values and alpha bytes.
  fs.writeFileSync(file('normale.png'),png(6,2,1,Buffer.from([0,17,99,231,0,128,64,255,255])));
  cli(['--creer','cube','--normale','normale.png','--sortie','normal.galbescene']);
  let scene=JSON.parse(read('normal.galbescene'));
  assert.equal(scene.galbeScene,6);assert.equal(scene.objets[0].carteNormale,0);
  assert.equal(scene.objets[0].base.uv.length,scene.objets[0].base.faces.length*2);
  assert.deepEqual([...Buffer.from(scene.textures[0].pixels,'base64')],[17,99,231,128,64,255]);
  cli(['normal.galbescene','--sortie','normal.glb']);
  let b=read('normal.glb');assert.equal(b.toString('ascii',0,4),'glTF');
  let doc=JSON.parse(b.toString('ascii',20,20+b.readUInt32LE(12)));
  assert.equal(doc.materials[0].normalTexture.index,0);assert(doc.meshes[0].primitives[0].attributes.TANGENT!==undefined);
  const raw=Buffer.from([0,128,128,255,128,128,255]);
  fs.writeFileSync(file('gris.png'),png(0,2,1,raw));
  cli(['--creer','cube','--normale','gris.png','--sortie','refuse.glb'],'',false);assert(!fs.existsSync(file('refuse.glb')));
  const image={largeur:1,hauteur:1,pixels:Buffer.from([17,99,231]).toString('base64')};
  const requete={action:'construire',etapes:[{action:'ajouter',forme:'cube'},{action:'ajouter',forme:'cube'},
    {action:'texturer',objet:1,image},{action:'texturer',objet:1,canal:'rugosite',image},
    {action:'texturer',objet:1,canal:'normale',image},
    {action:'texturer',objet:2,canal:'normale',source:1}]};
  cli(['--vide','--sortie','partage.galbescene'],JSON.stringify(requete));
  scene=JSON.parse(read('partage.galbescene'));
  assert.equal(scene.galbeScene,6);assert.equal(scene.textures.length,3);
  assert.equal(scene.objets[0].carteNormale,scene.objets[1].carteNormale);
  const sim=cli(['partage.galbescene'],JSON.stringify({action:'simuler',operation:'texturer',objet:2,canal:'normale',source:null}));
  assert.equal(sim.applique,false);
  const retire=cli(['partage.galbescene','--sortie','retire.galbescene'],JSON.stringify({action:'texturer',objet:2,canal:'normale',source:null}));
  assert.equal(retire.applique,true);
  const sans=JSON.parse(read('retire.galbescene'));assert.equal(sans.objets[1].carteNormale,undefined);
  assert.deepEqual(sans.objets[0].texture.pixels,sans.objets[0].carteRugosite.pixels);
  cli(['retire.galbescene','--sortie','partage.glb']);
  b=read('partage.glb');doc=JSON.parse(b.toString('ascii',20,20+b.readUInt32LE(12)));
  assert(doc.materials.some(m=>m.normalTexture));
  assert(doc.meshes.some(m=>m.primitives[0].attributes.TANGENT));
  const legacy=JSON.parse(read('normal.galbescene'));delete legacy.objets[0].carteNormale;
  legacy.objets[0].carteRugosite=0;legacy.galbeScene=5;
  fs.writeFileSync(file('legacy.galbescene'),JSON.stringify(legacy));
  assert(cli(['legacy.galbescene']).objets.some(o=>o.id===1));
  delete legacy.objets[0].carteRugosite;delete legacy.textures;legacy.galbeScene=2;
  fs.writeFileSync(file('legacy.galbescene'),JSON.stringify(legacy));
  assert(cli(['legacy.galbescene']).objets.some(o=>o.id===1));
  console.log('CLI normales V6 : simulation, trois cartes, partage/retrait, V2/V5, PNG RVBA brut, gris refusé et GLB OK.');
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
