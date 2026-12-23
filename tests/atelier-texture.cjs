// Une mire asymétrique vérifie l'orientation dans l'atelier, le patron UV et le rendu.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {env}=process,engine=process.argv[2]||'chromium';
async function main(){
  const navigateur=await require(env.PLAYWRIGHT||'playwright')[engine].launch({executablePath:env.BROWSER_PATH});
  const p=await navigateur.newPage({viewport:{width:1366,height:840}}),erreurs=[];
  p.on('dialog',d=>d.accept());p.on('pageerror',e=>erreurs.push(e.message));
  p.on('request',r=>{if(/^https?:/.test(r.url()))erreurs.push(r.url())});
  p.setDefaultTimeout(20000);
  const el=id=>p.locator('#'+id),clic=id=>el(id).click(),texte=id=>el(id).textContent();
  const fichier=nom=>path.join(env.EXPORT_DIR,engine+'-texture.'+nom);
  async function sortie(id,nom){
    const [d]=await Promise.all([p.waitForEvent('download'),clic(id)]);
    if(nom&&env.EXPORT_DIR)await d.saveAs(fichier(nom));
    return fs.readFileSync(await d.path());
  }
  const sauver=async nom=>JSON.parse(await sortie('sauverScene',nom));
  const ouvrir=s=>el('fichierScene').setInputFiles({name:'projet.galbescene',buffer:Buffer.from(JSON.stringify(s)),mimeType:'application/json'});
  async function charger(buffer,mimeType='image/png',succes=true){
    await el('fichierTexture').setInputFiles({name:'motif personnel.'+mimeType.split('/')[1],mimeType,buffer});
    await p.waitForFunction(()=>!document.querySelector('#avertScene').textContent.startsWith('Lecture de la texture'));
    const msg=await texte('avertScene');
    assert.equal(msg.startsWith('Texture intégrée'),succes,msg);
  }
  const coins=async id=>el(id).evaluate((c,id)=>{
    if(c.tagName==='IMG'){
      const toile=document.createElement('canvas');
      toile.width=c.naturalWidth;toile.height=c.naturalHeight;
      toile.getContext('2d').drawImage(c,0,0);c=toile;
    }
    const w=c.width,h=c.height,d=id==='carteUV'?105:h*.12;
    return [[-1,-1],[1,-1],[-1,1],[1,1]].map(([x,y])=>
      Array.from(c.getContext('2d').getImageData(w/2+x*d,h/2+y*d*.8,1,1).data));
  },id);
  function verifier(c){
    const [r,v,b,j]=c;
    assert(r[0]-r[1]>45&&r[0]-r[2]>45&&v[1]-v[0]>45&&v[1]-v[2]>45&&
      b[2]-b[0]>45&&b[2]-b[1]>45&&Math.min(j[0],j[1])-j[2]>45,JSON.stringify(c));
  }
  try{
    await p.goto(pathToFileURL(env.GALBE_HTML||path.join(__dirname,'../dist/galbe.html')).href);
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.length);
    const images=await p.evaluate(()=>{
      const c=document.createElement('canvas'),ctx=c.getContext('2d');
      c.width=64;c.height=32;
      for(const [i,couleur] of ['red','lime','blue','yellow'].entries()){
        ctx.fillStyle=couleur;ctx.fillRect(i%2*32,(i>>1)*16,32,16);
      }
      const urls=[c.toDataURL(),c.toDataURL('image/jpeg',.98)];
      c.width=4096;c.height=8;
      return [...urls,c.toDataURL()].map(x=>x.split(',')[1]);
    });
    const [png,jpeg,large]=images.map(x=>Buffer.from(x,'base64'));
    await clic('scene');await clic('supprScene');await el('typeScene').selectOption('plan');await clic('ajoutScene');
    const nu=await sauver();
    Object.assign(nu.vue,{az:0,el:Math.PI/2,largeur:512});
    await ouvrir(nu);await p.waitForFunction(()=>document.querySelector('#undoScene').disabled===false&&document.querySelector('#tailleScene').value==='512');
    await charger(png);
    assert.match(await texte('etatTexture'),/64 × 32/);verifier(await coins('vueScene'));
    const projete=await sauver();
    assert.equal(projete.galbeScene,4);assert.equal(projete.objets[0].texture,0);
    assert(!JSON.stringify(projete).includes('motif personnel'));
    await clic('undoScene');assert.deepEqual((await sauver()).objets,nu.objets);
    await clic('redoScene');assert.deepEqual((await sauver()).objets,projete.objets);
    await clic('aretesScene');await p.click('#modeElements summary');
    await el('ordreElements').fill(JSON.stringify({action:'simuler',operation:'texturer',objet:1,source:null}));
    await clic('simulerOrdre');assert.match(await texte('bilanDepliage'),/Retrait/);
    await el('vueScene').focus();await p.keyboard.press('Escape');
    assert.deepEqual((await sauver()).objets,projete.objets);
    await clic('ouvrirUV');verifier(await coins('carteUV'));
    await clic('epinglerUV');await clic('damierUV');assert.match(await texte('etatTexture'),/Damier/);
    const cache=await sauver();assert.deepEqual(cache.textures,projete.textures);
    await clic('damierUV');await clic('supprimerUV');assert.match(await texte('avertScene'),/texture/);
    await clic('objetScene');await clic('ajoutCle');await clic('suivanteScene');await el('trr2').fill('40');await el('trr2').press('Tab');await clic('precedenteScene');
    const s=await sauver('galbescene');assert.equal(s.objets[0].cles.length,2);
    assert.equal(s.objets[0].base.epingles[0],1);
    await clic('retirerTexture');assert.equal((await sauver()).galbeScene,3);
    await ouvrir(s);await el('retirerTexture').waitFor();assert.deepEqual(await sauver(),s);
    for(const [id,nom] of [['glbScene','glb'],['glbAnime','anime.glb']]){
      const b=await sortie(id,nom),g=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
      assert.equal(g.images[0].mimeType,'image/png');assert.equal(!!g.animations,id==='glbAnime');
    }
    await sortie('photoScene','png');await el('imageScene').evaluate(img=>img.decode());
    verifier(await coins('imageScene'));await clic('imageScene');
    await charger(Buffer.from('<svg></svg>'),'image/png',false);
    await charger(png.subarray(0,png.length-8),'image/png',false);
    assert.deepEqual(await sauver(),s);
    await charger(jpeg,'image/jpeg');verifier(await coins('vueScene'));
    assert.deepEqual((await sauver()).objets[0].base,s.objets[0].base);
    const orientation=Buffer.from('ffe100224578696600004d4d002a00000008000101120003000000010006000000000000','hex');
    await charger(Buffer.concat([jpeg.subarray(0,2),orientation,jpeg.subarray(2)]),'image/jpeg');
    assert.match(await texte('etatTexture'),/32 × 64/);
    const [bleu,rouge,jaune,vert]=await coins('vueScene');verifier([rouge,vert,bleu,jaune]);
    await charger(Buffer.from('UklGRiwAAABXRUJQVlA4TB8AAAAvAUAAAB8gEEjaH3qN+RcQFPk/2vwHXyTgBwgR/Q8BAA==','base64'),'image/webp');
    assert.match(await texte('etatTexture'),/2 × 2/);verifier(await coins('vueScene'));
    await charger(large);const reduit=(await sauver()).textures[0];
    assert.deepEqual([reduit.largeur,reduit.hauteur],[2048,4]);
    assert(Buffer.from(reduit.pixels,'base64').every(x=>x===255));
    await clic('dupScene');assert.equal((await sauver()).textures.length,1);
    await clic('retirerTexture');await el('choixTexture').selectOption('1');
    assert.deepEqual((await sauver()).objets.map(o=>o.texture),[0,0]);
    await clic('supprScene');await clic('ouvrirUV');await clic('libererToutUV');
    await clic('dupScene');await charger(png);
    const paire=await sauver();await clic('joindreScene');
    assert.match(await texte('avertScene'),/même texture/);assert.deepEqual(await sauver(),paire);
    await el('choixTexture').selectOption('1');await clic('joindreScene');
    const joint=await sauver();assert.equal(joint.objets.length,1);assert.equal(joint.objets[0].texture,0);
    assert.deepEqual(joint.textures,[reduit]);
    await p.setViewportSize({width:375,height:840});assert(await p.evaluate(()=>document.querySelector('#assemblage').scrollWidth<=innerWidth));
    assert.deepEqual(erreurs,[]);console.log(engine,'Textures PNG, JPEG, WebP, UV, historique, animation, partage, rendu et GLB OK');
  }catch(e){
    if(env.EXPORT_DIR)await p.screenshot({path:fichier('echec.png')});
    console.error(await texte('avertScene'),erreurs);throw e;
  }finally{await navigateur.close()}
}
main().catch(e=>{console.error(e.stack.slice(0,1000));process.exitCode=1});
