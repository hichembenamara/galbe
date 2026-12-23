// Exercice complet d'un fichier local, sans serveur ni service externe.
const {strict:assert}=require('node:assert');
const fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {env}=process, engine=process.argv[2]||'chromium';

async function main(){
  const browser=await require(env.PLAYWRIGHT||'playwright')[engine].launch({executablePath:env.BROWSER_PATH});
  const p=await browser.newPage({viewport:{width:1366,height:850}});
  const erreurs=[];
  p.setDefaultTimeout(25000);
  p.on('pageerror',e=>{erreurs.push(e.message);console.error(e.message);});
  p.on('request',r=>{if(/^https?:/.test(r.url())) erreurs.push(r.url());});
  p.on('dialog',d=>d.accept());
  const el=s=>p.locator(s);
  const clic=s=>el(s).click({force:true});
  const mode=s=>clic('[data-mode='+s+']');
  const attendre=f=>p.waitForFunction(f,null,{polling:100});
  const pret=()=>attendre(()=>document.querySelector('#stats').textContent&&!document.querySelector('#project').disabled);
  const reglage=(id,v)=>el(id).evaluate((n,v)=>{
    n.value=v;n.dispatchEvent(new Event('input'));n.dispatchEvent(new Event('change'));
  },v);
  const telecharger=async(selector,ext)=>{
    const event=p.waitForEvent('download',{timeout:90000});await clic(selector);
    const d=await event;assert(d.suggestedFilename().endsWith('.'+ext));
    if(env.EXPORT_DIR)await d.saveAs(path.join(env.EXPORT_DIR,engine+'-creation.'+ext));
    return fs.readFileSync(await d.path());
  };
  const ouvrir=buffer=>el('#file').setInputFiles({name:'test.galbe3d',buffer,mimeType:'application/json'});
  const capturer=async nom=>{
    if(env.EXPORT_DIR)await p.screenshot({path:path.join(env.EXPORT_DIR,engine+'-'+nom+'.png')});
  };
  try{
    await p.goto(pathToFileURL(env.GALBE_HTML||path.join(__dirname,'../dist/galbe.html')).href);
    await pret();
    await el('#recipe').fill('+ sphere 0 0 0 26');await pret();await clic('#fit');
    await el('#name').fill('Médaillon');
    const original=await telecharger('#save','obj');
    await mode('sculpt');
    await reglage('#radius',95);await reglage('#strength',60);
    const box=await el('#view').boundingBox();
    const x=box.x+box.width/2,y=box.y+box.height/2;
    await p.mouse.move(x-40,y);await p.mouse.down();await p.mouse.move(x+55,y+25,{steps:6});await p.mouse.up();
    assert(!(await el('#undo').isDisabled()),await el('#brushNote').textContent());
    const sculpte=await telecharger('#save','obj');
    assert(!sculpte.equals(original));
    await clic('#undo');assert(original.equals(await telecharger('#save','obj')));
    await clic('#redo');assert(sculpte.equals(await telecharger('#save','obj')));
    await clic('#subdivide');
    const detail=await telecharger('#save','obj');
    assert.equal(detail.toString().match(/^f /gm).length,4*original.toString().match(/^f /gm).length);
    await clic('#undo');
    await mode('model');assert(await el('#construction').evaluate(n=>n.inert));
    await p.keyboard.press('Delete');
    assert(sculpte.equals(await telecharger('#save','obj')));
    await mode('anim');
    await reglage('#time',1);await clic('#setKey');await reglage('#duration',1);
    await clic('#setKey');assert.equal(await el('#keys button').count(),1);
    await clic('#clearKeys');await reglage('#time',0);
    await reglage('#duration',1);await reglage('#fps',8);await reglage('#movieWidth',320);
    await clic('#setKey');await reglage('#time',1);await reglage('#rotZ',180);await reglage('#posX',8);await clic('#setKey');
    await reglage('#time',.5);assert.equal(await el('#rotZ').inputValue(),'90');
    assert.equal(await el('#posX').inputValue(),'4');
    await clic('#turntable');await clic('#undo');await reglage('#time',1);
    assert.equal(await el('#rotZ').inputValue(),'180');
    await clic('#play');await attendre(()=>+document.querySelector('#time').value>0&&+document.querySelector('#time').value<1);
    await clic('#play');await reglage('#time',.5);
    await capturer('animation');
    await el('#loop').uncheck();
    const movie=await telecharger('#movie','apng');
    const count=movie.indexOf('acTL');assert(count>0);assert.equal(movie.readUInt32BE(count+4),8);
    assert.equal(movie.readUInt32BE(count+8),1);
    assert.equal(movie.toString('latin1').match(/fcTL/g).length,8);
    await mode('render');await clic('#materials button:nth-child(3)');
    await reglage('#resolution',512);await reglage('#samples',1);await reglage('#backdrop','transparent');
    await clic('#renderNow');await clic('#cancel');
    assert(await el('#png').isDisabled());assert(await el('#progressBox').isHidden());
    await clic('#renderNow');
    await attendre(()=>!document.querySelector('#png').disabled||document.querySelector('#error').textContent);
    assert.equal(await el('#error').textContent(),'');
    await capturer('rendu');
    const png=await telecharger('#png','png');
    assert.equal(png.readUInt32BE(16),512);assert.equal(png.readUInt32BE(20),512);
    const projet=await telecharger('#project','galbe3d'), s=JSON.parse(projet);
    assert(s.sculpt.pos.length>0);assert.equal(s.animation.keys.length,2);assert.equal(s.material.metal,.95);
    await mode('model');await el('#examples').selectOption('1');await pret();
    await ouvrir(projet);await attendre(()=>document.querySelector('#name').value==='Médaillon');
    const copie=JSON.parse(await telecharger('#project','galbe3d'));
    assert.deepEqual(copie,s);
    await mode('sculpt');assert(sculpte.equals(await telecharger('#save','obj')));
    await p.waitForTimeout(500);
    assert(await el('#preview').isHidden());
    s.sculpt.faces[0]=-1;await ouvrir(Buffer.from(JSON.stringify(s)));
    await attendre(()=>!!document.querySelector('#error').textContent);
    assert(sculpte.equals(await telecharger('#save','obj')));
    await mode('model');await clic('#new');await pret();
    await el('#recipe').fill('+ sphere 0 0 0 26');await pret();await clic('#fit');
    await reglage('#axes label:first-child input',160);
    const etire=await telecharger('#save','obj');
    await mode('sculpt');
    await p.mouse.click(x,y);
    assert(!etire.equals(await telecharger('#save','obj')));
    await clic('#undo');assert(etire.equals(await telecharger('#save','obj')));
    await el('#file').setInputFiles({name:'sphere.obj',buffer:original,mimeType:'text/plain'});
    await attendre(()=>!document.querySelector('#externe').hidden);
    await mode('sculpt');await p.mouse.click(x,y);
    const externe=await telecharger('#save','obj'), projetOBJ=await telecharger('#project','galbe3d');
    assert(!externe.equals(original));
    await mode('model');await clic('#new');await pret();
    await ouvrir(projetOBJ);
    await attendre(()=>!document.querySelector('#externe').hidden);
    assert(externe.equals(await telecharger('#save','obj')));
    await el('#examples').selectOption('corolle');
    await attendre(()=>document.querySelector('#name').value==='Corolle');
    assert.equal(await el('#keys button').count(),13);
    await clic('#keys button:nth-child(2)');await clic('#setKey');
    assert.equal(await el('#keys button').count(),13);
    await clic('#movie');await clic('#cancel');
    assert(await el('#progressBox').isHidden());
    assert(!await el('#modes').evaluate(n=>n.inert));
    for(const m of ['model','sculpt','anim','render']){
      await mode(m);
      for(const width of [320,390,981,1280]){
        await p.setViewportSize({width,height:820});
        assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),m+' '+width);
      }
    }
    assert.deepEqual(erreurs,[]);
    console.log(engine,browser.version(),'— sculpture, annulation, subdivision, animation APNG, rendu PNG, projet et refus sans perte OK');
  }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
