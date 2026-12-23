// Playwright ou playwright-core, avec le moteur demandé (chromium ou webkit).
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {readFileSync} = require('node:fs');
const {env} = require('node:process');
const engine = process.argv[2] || 'chromium';

async function test() {
  const pw = require(env.PLAYWRIGHT || 'playwright');
  const browser = await pw[engine].launch({executablePath:env.BROWSER_PATH});
  try {
    const page = await browser.newPage({viewport:{width:1440,height:940}});
    const errors=[];
    page.setDefaultTimeout(10000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => { if(/^https?:/.test(r.url())) errors.push(r.url()); });
    const target = env.GALBE_HTML || path.join(__dirname,'../dist/galbe.html');
    await page.goto(pathToFileURL(target).href);
    const el = selector => page.locator(selector);
    const recipe = () => el('#recipe').inputValue();
    const ready = () => page.waitForFunction(()=>!document.getElementById('save').disabled &&
      !document.getElementById('error').textContent && !!document.getElementById('stats').textContent);
    const click = selector => el(selector).click({force:true});
    const range = (selector,n) => el(selector).first().evaluate((element,n)=>{
      element.value=n;
      element.dispatchEvent(new Event('input'));
      element.dispatchEvent(new Event('change'));
    },n);
    const download = async ext => {
      await el('#format').selectOption(ext);
      const event=page.waitForEvent('download');
      await click('#save');
      const file=await event;
      assert(file.suggestedFilename().endsWith('.'+ext));
      if(env.EXPORT_DIR) await file.saveAs(path.join(env.EXPORT_DIR,engine+'.'+ext));
      return readFileSync(await file.path());
    };
    await ready();
    await page.waitForFunction(()=>document.querySelector('#scale').textContent);
    const base=await recipe();
    assert.equal(base.split('\n').length,4);
    assert(await el('#view').evaluate(c=>c.toDataURL().length>30000));
    if(env.EXPORT_DIR) await page.screenshot({path:path.join(env.EXPORT_DIR,engine+'-atelier.png')});
    for(const width of [320,390,880,981,1024,1440]) {
      await page.setViewportSize({width,height:940});
      assert(await page.evaluate(()=>{
        const rect=s=>document.querySelector(s).getBoundingClientRect();
        return document.documentElement.scrollWidth<=innerWidth &&
          (rect('.l').right<=rect('.r').left || rect('.l').bottom<=rect('.r').top);
      }),String(width));
    }
    await el('#examples').selectOption('1'); await ready();
    assert.equal(await el('#steps button').count(),9);
    await el('#examples').selectOption('2'); await ready();
    assert((await recipe()).includes('torus'));
    await el('#examples').selectOption('0'); await ready();
    await click('#steps button:nth-child(2)');
    await el('#props .two input').first().fill('14'); await ready();
    assert((await recipe()).includes('14 80'));
    await el('#view').focus();
    await page.keyboard.press('Meta+z'); await ready();
    assert.equal(await recipe(),base);
    await page.keyboard.press('Control+y'); await ready();
    assert((await recipe()).includes('14 80'));
    await click('#undo'); await ready();
    await click('#dup'); assert.equal(await el('#steps button').count(),5);
    await click('#down'); await click('#up'); await click('#del'); await ready();
    assert.equal(await recipe(),base);
    await click('#new'); await ready();
    await click('#add button:nth-child(2)'); await ready();
    assert((await recipe()).includes('sphere'));
    await el('#view').focus(); await page.keyboard.press('g');
    const box=await el('#view').boundingBox();
    const x=box.x+box.width/2,y=box.y+box.height/2;
    const before=await recipe();
    await page.mouse.move(x,y); await page.mouse.down();
    await page.mouse.move(x+55,y+20,{steps:4}); await page.mouse.up();
    await ready();
    assert.notEqual(await recipe(),before);
    await click('#undo'); await ready(); assert.equal(await recipe(),before);
    await el('#view').focus(); await page.keyboard.press('Escape');
    for(const key of ['1','3','7','0','z']) await page.keyboard.press(key);
    assert.equal(await el('#wire').getAttribute('aria-pressed'),'true');
    await click('#wire'); await click('#in'); await click('#fit');
    await el('#recipe').fill('+ sphere 0 0 0 NaN');
    await page.waitForFunction(()=>document.querySelector('#error').textContent.includes('ligne'));
    assert(await el('#save').isDisabled());
    await el('#recipe').fill(base); await ready();
    await range('#detail',44); await ready();
    await range('#axes input',101);
    assert((await el('#stats').innerText()).includes('60,6'));
    const obj=await download('obj'), stl=await download('stl'), data=await download('galbe');
    assert(obj.toString().startsWith('# Galbe'));
    assert(stl.toString().endsWith('endsolid galbe\n'));
    assert.equal(data.toString().trim(),base);
    const importFile = (name,buffer) => el('#file').setInputFiles({name,buffer,mimeType:'text/plain'});
    await importFile('test.obj',obj);
    await page.waitForFunction(()=>!document.querySelector('#externe').hidden);
    assert(await el('#recipe').isDisabled());
    assert((await el('#stats').innerText()).includes('60,6'));
    await range('#axes input',150);
    await click('#undo'); await ready();
    assert.equal(await recipe(),base);
    assert.equal(await el('#axes input').first().inputValue(),'101');
    assert((await el('#stats').innerText()).includes('60,6'));
    await importFile('test.obj',obj);
    await page.waitForFunction(()=>!document.querySelector('#externe').hidden);
    await importFile('test.stl',stl);
    await page.waitForFunction(()=>document.querySelector('#externe').textContent.includes('test.stl'));
    await importFile('invalide.obj',Buffer.from('v 0 1 2\nf 1 2 3\n'));
    await page.waitForFunction(()=>document.querySelector('#error').textContent);
    await importFile('demo.galbe',data);
    await page.waitForFunction(()=>document.querySelector('#name').value==='demo');
    await ready();
    assert.equal(await recipe(),base); assert.deepEqual(errors,[]);
    console.log(engine,browser.version(),'— édition, gestes, annulation, exports et réouverture OK');
  } finally {await browser.close();}
}
test().catch(error=>{console.error(error);process.exitCode=1;});
