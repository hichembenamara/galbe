// Intégration dans le HTML livré. Exécuter avec Playwright, sans serveur.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {env}=process,engine=process.argv[2]||'chromium';

async function main(){
  const navigateur=await require(env.PLAYWRIGHT||'playwright')[engine].launch({executablePath:env.BROWSER_PATH,
    args:engine==='chromium'?['--enable-unsafe-swiftshader','--use-angle=swiftshader']:[]});
  const p=await navigateur.newPage({viewport:{width:1440,height:850}});
  const erreurs=[];
  p.setDefaultTimeout(120000);
  p.on('pageerror',e=>erreurs.push(e.message));
  p.on('request',r=>{if(/^https?:/.test(r.url()))erreurs.push(r.url())});
  const q=p.frameLocator('#plateauFilm'),el=s=>q.locator('#'+s);
  const clic=s=>el(s).click();
  async function regle(k,x){
    await el(k).evaluate((o,x)=>{o.value=x;o.dispatchEvent(new Event('input'))},x);
  }
  async function telecharger(k,extension){
    const [d]=await Promise.all([p.waitForEvent('download'),clic(k)]);
    assert(d.suggestedFilename().endsWith(extension));return fs.readFileSync(await d.path());
  }
  const ouvrir=b=>el('fichier').setInputFiles({name:'scene.galbecine',mimeType:'application/json',buffer:b});
  try{
    await p.goto(pathToFileURL(env.GALBE_HTML||path.join(__dirname,'../dist/galbe.html')).href);
    await p.locator('#examples').selectOption('main');
    assert.match(await p.locator('#externe').textContent(),/Main/);
    await p.click('#cinema');await el('ecran').waitFor();
    assert.equal(await el('status').textContent(),'');
    assert.match(await el('stats').textContent(),/triangles/);
    const canvas=el('ecran');
    for(const t of [0,6,14,18,27]){
      await regle('timeline',t*24);
      const [code,url]=await canvas.evaluate(e=>[e.getContext('webgl2').getError(),e.toDataURL()]);
      assert.equal(code,0);assert(url.length>30000);
      if(env.EXPORT_DIR)fs.writeFileSync(path.join(env.EXPORT_DIR,engine+'-cine-'+t+'.png'),Buffer.from(url.split(',')[1],'base64'));
    }
    await el('taille').selectOption('640');
    const mp4=await canvas.evaluate(async e=>{
      const c=document.createElement('canvas');c.width=320;c.height=180;
      const cfg=await configFilm(c);
      if(!cfg)return null;
      const ctx=c.getContext('2d');
      const b=await calculerFilm(cfg,c,i=>{
        ctx.drawImage(e,0,0,c.width,c.height);ctx.fillText(String(i),22,22);
      },50,new AbortController().signal);
      const bytes=new Uint8Array(await b.arrayBuffer()),d=new DataView(bytes.buffer);
      const tag=j=>String.fromCharCode(...bytes.slice(j+4,j+8));
      const m=d.getUint32(0),x=m+d.getUint32(m);
      return [tag(0),tag(m),tag(x),d.getUint32(m+28),d.getUint32(m+32),x+d.getUint32(x)===bytes.length];
    });
    if(mp4)assert.deepEqual(mp4,['ftyp','moov','mdat',24,50,true]);
    await regle('timeline',0);await clic('cle');await regle('timeline',24);
    await regle('angle',20);await regle('timeline',12);assert.equal(await el('angle').inputValue(),'10');
    const donnees=await telecharger('sauver','.galbecine');
    assert.equal(JSON.parse(donnees).cles.length,2);
    await clic('reset');await ouvrir(donnees);await el('cles').locator('button').first().waitFor();
    await regle('timeline',24);await clic('retirer');
    assert.equal(await el('cles').locator('button').count(),1);
    await el('guide').fill('gros plan chaud, fond flou');await el('guide').press('Enter');
    assert.equal(await el('focale').inputValue(),'1.42');
    const png=await telecharger('png','.png');
    assert.equal(png.readUInt32BE(16),1920);assert.equal(png.readUInt32BE(20),1080);
    await clic('piece');assert.equal(await el('shot').textContent(),'Plateau tournant');
    const projet=await telecharger('sauver','.galbecine');
    assert(JSON.parse(projet).objet.faces.length>30);
    await clic('film');await ouvrir(projet);await q.getByText('Plateau tournant',{exact:true}).waitFor();
    await ouvrir(Buffer.from('{"version":1,"cles":[]}'));await el('status').filter({hasText:'limites'}).waitFor();
    assert.equal(await el('shot').textContent(),'Plateau tournant');
    await clic('film');await clic('lecture');
    await el('lecture').filter({hasText:'Pause'}).waitFor();await clic('lecture');
    await clic('atelier');assert(!(await p.locator('#projectionFilm').isVisible()));
    assert.deepEqual(erreurs,[]);
    console.log(engine,'Cinéma OK, 5 images WebGL, clés, projet, PNG, lecture et plateau tournant.');
  }finally{await navigateur.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
