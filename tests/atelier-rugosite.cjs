// Le canal vert du PNG doit traverser l’atelier sans correction de gamma ni prémultiplication.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {crc32,deflateSync}=require('node:zlib'),{pathToFileURL}=require('node:url');
const {env}=process,engine=process.argv[2]||'chromium';
function bloc(type,octets){
  const b=Buffer.alloc(12+octets.length);
  b.writeUInt32BE(octets.length);b.write(type,4);b.set(octets,8);
  b.writeUInt32BE(crc32(b.subarray(4,-4)),b.length-4);return b;
}
const pixels=[11,32,55,0,18,224,40,255,90,64,5,128,24,128,7,255];
const png=data=>Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
  bloc('IHDR',[0,0,0,2,0,0,0,2,8,6,0,0,0]),bloc('gAMA',[0,1,134,160]),
  bloc('IDAT',deflateSync(Buffer.from(data))),bloc('IEND',[])]);
const mire=png([0,...pixels.slice(0,8),0,...pixels.slice(8)]);
async function main(){
  const navigateur=await require(env.PLAYWRIGHT||'playwright')[engine].launch({executablePath:env.BROWSER_PATH});
  const p=await navigateur.newPage({viewport:{width:1366,height:840}}),erreurs=[];
  p.on('dialog',d=>d.accept());p.on('pageerror',e=>erreurs.push(e.message));
  p.on('request',r=>{if(/^https?:/.test(r.url()))erreurs.push(r.url())});
  p.setDefaultTimeout(18000);
  const el=id=>p.locator('#'+id),clic=id=>el(id).click(),texte=id=>el(id).textContent();
  const choisir=cle=>p.getByLabel('Carte à modifier').selectOption(cle);
  async function sortie(id,nom){
    const [d]=await Promise.all([p.waitForEvent('download'),clic(id)]);
    if(nom&&env.EXPORT_DIR)await d.saveAs(path.join(env.EXPORT_DIR,engine+'-rugosite.'+nom));
    return fs.readFileSync(await d.path());
  }
  const sauver=async nom=>JSON.parse(await sortie('sauverScene',nom));
  const charger=async (buffer,ok=true)=>{
    await el('fichierTexture').setInputFiles({name:'carte.png',mimeType:'image/png',buffer});
    await p.waitForFunction(()=>!document.querySelector('#avertScene').textContent.startsWith('Lecture de la texture'));
    const msg=await texte('avertScene');
    assert.equal(msg.includes('intégrée'),ok,msg);
  };
  try{
    await p.goto(pathToFileURL(env.GALBE_HTML||path.join(__dirname,'../dist/galbe.html')).href);
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.length);
    await clic('scene');await clic('supprScene');await el('typeScene').selectOption('plan');await clic('ajoutScene');
    await el('tailleScene').selectOption('512');
    for(const [id,val] of [['roughScene','0.8'],['metalScene','0.35']]){
      await el(id).fill(val);await el(id).press('Tab');
    }
    await choisir('carteRugosite');
    assert.match(await texte('aideTexture'),/vert/);
    const vue=()=>el('vueScene').evaluate(c=>c.toDataURL());
    const avant=await vue();
    await charger(mire);
    assert.notEqual(await vue(),avant);assert(await el('couleurScene').isEnabled());
    const seule=await sauver();
    assert.equal(seule.galbeScene,5);assert.equal(seule.objets[0].carteRugosite,0);
    assert.deepEqual([...Buffer.from(seule.textures[0].pixels,'base64')],pixels.filter((_,i)=>i%4!==3));
    assert.deepEqual(await el('apercuTexture').evaluate(c=>[...c.getContext('2d').getImageData(0,0,1,1).data]),[32,32,32,255]);
    await clic('undoScene');assert.equal((await sauver()).galbeScene,1);
    await clic('redoScene');assert.deepEqual(await sauver(),seule);
    await choisir('carteMetal');await charger(mire);
    const metal=await sauver();
    assert.equal(metal.galbeScene,17);
    assert.deepEqual(metal.textures[metal.objets[0].carteMetal],seule.textures[0]);
    await choisir('carteEmission');await charger(mire);
    const lum=await sauver();
    assert.equal(lum.textures.length,3);
    const export17=await sortie('glbScene','metal.glb');
    const mat=JSON.parse(export17.subarray(20,20+export17.readUInt32LE(12))).materials[0];
    assert.deepEqual(mat.emissiveFactor,[1,1,1]);
    assert.notEqual(mat.emissiveTexture.index,mat.pbrMetallicRoughness.metallicRoughnessTexture.index);
    await clic('undoScene');await clic('undoScene');assert.deepEqual(await sauver(),seule);
    await choisir('carteNormale');await charger(mire);
    const v6=await sauver('normales.galbescene');
    assert.equal(v6.galbeScene,6);
    assert.deepEqual(v6.textures[v6.objets[0].carteNormale],seule.textures[0]);
    const b=await sortie('glbScene','normales.glb');
    const doc=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
    assert.equal(typeof doc.materials[0].normalTexture.index,'number');
    assert.equal(typeof doc.meshes[0].primitives[0].attributes.TANGENT,'number');
    await clic('undoScene');await choisir('carteRugosite');assert.deepEqual(await sauver(),seule);
    await clic('ouvrirUV');await clic('supprimerUV');assert.match(await texte('avertScene'),/rugosité/);
    await clic('damierUV');assert.match(await texte('etatTexture'),/Damier/);
    const damier=await sortie('glbScene');
    assert(!JSON.parse(damier.subarray(20,20+damier.readUInt32LE(12))).materials[0].pbrMetallicRoughness.metallicRoughnessTexture);
    await clic('damierUV');await clic('objetScene');
    const invalide=Buffer.from(mire);invalide[45]^=1;
    for(const erreur of [invalide,png([0]),png(new Uint8Array(19))])await charger(erreur,false);
    assert.deepEqual(await sauver(),seule);
    await choisir('texture');
    const couleur=await p.evaluate(()=>{
      const c=document.createElement('canvas');c.width=2;c.height=2;
      const ctx=c.getContext('2d');ctx.fillStyle='#956b4a';ctx.fillRect(0,0,2,2);
      return c.toDataURL().split(',')[1];
    });
    await charger(Buffer.from(couleur,'base64'));
    await clic('ajoutCle');await clic('suivanteScene');await el('trr2').fill('40');await el('trr2').press('Tab');await clic('precedenteScene');
    await choisir('carteRugosite');
    const s=await sauver('galbescene');assert.equal(s.textures.length,2);
    assert.equal(s.objets[0].cles.length,2);assert.deepEqual(s.objets[0].base,seule.objets[0].base);
    await clic('retirerTexture');assert.equal((await sauver()).galbeScene,4);
    await el('fichierScene').setInputFiles({name:'v5.galbescene',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(s))});
    await el('retirerTexture').waitFor();assert.deepEqual(await sauver(),s);
    for(const [id,nom] of [['glbScene','glb'],['glbAnime','anime.glb']]){
      const b=await sortie(id,nom),g=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
      const m=g.materials[0].pbrMetallicRoughness;
      assert.equal(g.images.length,2);assert.notEqual(m.baseColorTexture.index,m.metallicRoughnessTexture.index);
      assert.equal(m.metallicFactor,.35);assert.equal(m.roughnessFactor,.8);assert.equal(!!g.animations,id==='glbAnime');
    }
    const rendu=await sortie('photoScene','png');await clic('imageScene');
    await clic('retirerTexture');assert(!rendu.equals(await sortie('photoScene')));await clic('imageScene');
    await clic('undoScene');await clic('dupScene');await clic('retirerTexture');
    await clic('joindreScene');assert.match(await texte('avertScene'),/rugosité/);
    await el('choixTexture').selectOption('1');await clic('joindreScene');
    const joint=await sauver();assert.equal(joint.objets.length,1);
    assert.equal(joint.objets[0].rough,.8);assert.deepEqual(joint.textures,s.textures);
    await p.setViewportSize({width:375,height:840});
    assert(await p.evaluate(()=>document.querySelector('#assemblage').scrollWidth<=innerWidth));
    assert.deepEqual(erreurs,[]);console.log(engine,'rugosité et métal bruts, émission V17, couleur, projet, historique, damier, refus, GLB et PNG OK');
  }finally{await navigateur.close()}
}
main().catch(e=>{console.error(e.stack.slice(0,1000));process.exitCode=1});
