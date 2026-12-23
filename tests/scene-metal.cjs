'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process'),{inflateSync}=require('node:zlib');
const agent=process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-scene-metal-'));
const fichier=n=>path.join(dir,n);
const lire=n=>JSON.parse(fs.readFileSync(fichier(n)));
function cli(args,requete,erreur){
  const r=spawnSync(process.execPath,[agent,...args],{cwd:dir,encoding:'utf8',input:requete?JSON.stringify(requete):'',timeout:15000});
  assert.ifError(r.error);
  assert.equal(r.status,erreur?1:0,r.stdout+r.stderr);
  const rapport=JSON.parse(r.stdout);
  assert.equal(rapport.ok,!erreur,r.stdout);
  if(erreur){
    assert.match(rapport.erreur,erreur);
    assert(!fs.existsSync(fichier('refus.glb')));
  }
  return rapport;
}
const source=[31,43,59,61,73,97];
const carte={largeur:2,hauteur:1,pixels:Buffer.from(source).toString('base64')};
const texturer=(canal,image=carte)=>({action:'texturer',objet:1,canal,image});
const regler=emission=>({action:'construire',etapes:[{action:'regler',objet:1,emission,metal:.75}]});
function lireGLB(nom){
  const b=fs.readFileSync(fichier(nom)),fin=20+b.readUInt32LE(12);
  assert.equal(b.toString('ascii',0,4),'glTF');
  assert.equal(b.readUInt32LE(8),b.length);
  const doc=JSON.parse(b.subarray(20,fin)),m=doc.materials[doc.meshes[0].primitives[0].material];
  function pixels(texture){
    const v=doc.bufferViews[doc.images[doc.textures[texture.index].source].bufferView];
    const png=b.subarray(fin+8+v.byteOffset,fin+8+v.byteOffset+v.byteLength),blocs=[];
    assert.equal(png.toString('hex',0,8),'89504e470d0a1a0a');
    assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20),...png.subarray(24,29)],[2,1,8,2,0,0,0]);
    for(let i=8;i<png.length;){
      const taille=png.readUInt32BE(i);
      if(png.toString('ascii',i+4,i+8)==='IDAT')blocs.push(png.subarray(i+8,i+8+taille));
      i+=12+taille;
    }
    const brut=inflateSync(Buffer.concat(blocs),{maxOutputLength:7});
    assert.equal(brut[0],0);
    return [...brut.subarray(1)];
  }
  return {doc,m,pixels};
}
try{
  fs.writeFileSync(fichier('source.png'),Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAD0lEQVR4nGOQ17a29UwEAAQuAW1BA33RAAAAAElFTkSuQmCC','base64'));
  cli(['--creer','plan','--sortie','plan.galbescene']);
  assert.equal(lire('plan.galbescene').galbeScene,1);
  cli(['plan.galbescene','--sortie','rug.galbescene'],texturer('rugosite'));
  assert.equal(lire('rug.galbescene').galbeScene,5);
  cli(['rug.galbescene','--metal','source.png','--sortie','metal.galbescene']);
  cli(['metal.galbescene','--sortie','retire.galbescene'],{action:'texturer',objet:1,canal:'metal',source:null});
  const retire=lire('retire.galbescene'),avant=lire('rug.galbescene');
  assert([5,8].includes(retire.galbeScene));
  assert.deepEqual(retire.textures,avant.textures);
  assert.deepEqual(retire.bases?.[retire.objets[0].base]??retire.objets[0].base,avant.objets[0].base);
  assert.equal(retire.objets[0].carteMetal,undefined);
  cli(['metal.galbescene','--emission','source.png','--sortie','cartes.galbescene']);
  cli(['cartes.galbescene','--sortie','m.galbescene'],regler([64,16,.5]));
  const exemple=JSON.parse(fs.readFileSync(path.join(__dirname,'../examples/Travelling.json')));
  const plateau=exemple.etapes.at(-1);
  cli(['rug.galbescene','--sortie','v16.galbescene'],{action:'construire',etapes:[plateau]});
  assert.equal(lire('v16.galbescene').galbeScene,16);
  cli(['v16.galbescene','--emission','source.png','--sortie','camera.galbescene']);
  cli(['camera.galbescene','--sortie','camera-retour.galbescene'],{action:'texturer',objet:1,canal:'emission',source:null});
  assert.deepEqual(lire('camera-retour.galbescene'),lire('v16.galbescene'));
  const scene=lire('m.galbescene'),o=scene.objets[0];
  assert.equal(scene.galbeScene,17);
  for(const cle of ['carteMetal','carteEmission','carteRugosite'])assert.deepEqual(scene.textures[o[cle]],carte);
  const inspecte=cli(['m.galbescene']).objets[0];
  assert.deepEqual(inspecte.emission,[64,16,.5]);
  for(const cle of ['carteMetal','carteEmission'])assert.equal(inspecte[cle].largeur,2);
  for(const canal of ['metal','emission']){
    const sortie='json-'+canal+'.galbescene';
    cli(['plan.galbescene','--sortie',sortie],texturer(canal));
    const s=lire(sortie),cle=canal==='metal'?'carteMetal':'carteEmission';
    assert.equal(s.galbeScene,17);
    assert.deepEqual(s.textures[s.objets[0][cle]],carte);
  }
  cli(['m.galbescene','--sortie','m.glb']);
  const {doc,m,pixels}=lireGLB('m.glb');
  assert(doc.extensionsUsed.includes('KHR_materials_emissive_strength'));
  assert.deepEqual(m.emissiveFactor,[1,.25,.5/64]);
  assert.equal(m.extensions.KHR_materials_emissive_strength.emissiveStrength,64);
  assert.equal(m.pbrMetallicRoughness.metallicFactor,.75);
  const combines=[255,43,59,255,73,97];
  assert.deepEqual(pixels(m.pbrMetallicRoughness.metallicRoughnessTexture),combines);
  assert.deepEqual(pixels(m.emissiveTexture),source);
  cli(['m.glb','--sortie','retour.galbescene']);
  const retour=lire('retour.galbescene'),r=retour.objets[0];
  assert.equal(retour.galbeScene,17);
  assert.deepEqual(r.emission,o.emission);
  assert.equal(r.carteMetal,r.carteRugosite);
  assert.deepEqual([...Buffer.from(retour.textures[r.carteMetal].pixels,'base64')],combines);
  assert.deepEqual(retour.textures[r.carteEmission],carte);
  for(const [changer,erreur] of [
    [s=>s.galbeScene=16,/format/],
    [s=>s.objets[0].emission=[65,0,0],/émission/i],
    [s=>s.objets[0].emission=[1,-1,1],/émission/i],
    [s=>s.objets[0].emission=[1,1],/émission/i],
    [s=>s.objets[0].carteInconnue=0,/champ/i],
    [s=>s.objets=Array(65).fill(s.objets[0]),/table|objets/i],
    [s=>s.textures.forEach(t=>{t.largeur=2048;t.hauteur=2048}),/24 Mio/i],
    [s=>s.objets[0].carteMetal=s.textures.length,/référence/i],
    [s=>s.textures[s.objets[0].carteMetal].largeur=2049,/dimensions/i],
    [s=>s.textures[s.objets[0].carteMetal]={largeur:1,hauteur:1,pixels:'AAAA'},/dimensions/i]
  ]){
    const invalide=structuredClone(scene);
    changer(invalide);fs.writeFileSync(fichier('bad.galbescene'),JSON.stringify(invalide));
    cli(['bad.galbescene','--sortie','refus.glb'],undefined,erreur);
  }
  cli(['plan.galbescene','--sortie','refus.glb'],regler([64.1,0,1]),/émission|réglage/i);
  cli(['plan.galbescene','--sortie','refus.glb'],{...texturer('metal'),inconnu:true},/champ/i);
  console.log('CLI V17 : commandes JSON et PNG, compatibilité des scènes anciennes, émission HDR, canaux GLB, partage et refus vérifiés.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
