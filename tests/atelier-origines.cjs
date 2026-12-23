const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {env}=process,engine=process.argv[2]||'chromium';

async function main(){
  const navigateur=await require(env.PLAYWRIGHT||'playwright')[engine].launch({executablePath:env.BROWSER_PATH});
  try{
    const p=await navigateur.newPage({viewport:{width:1366,height:840},offline:true}),erreurs=[];
    p.on('dialog',d=>d.accept());p.on('pageerror',e=>erreurs.push(e.message));
    p.on('request',r=>{if(/^https?:/.test(r.url()))erreurs.push(r.url())});
    const html=env.GALBE_HTML||path.join(__dirname,'../dist/galbe.html');
    const el=id=>p.locator('#'+id),activer=id=>el(id).press('Enter');
    const message=()=>el('avertScene').textContent();
    const sauver=async()=>{
      const [d]=await Promise.all([p.waitForEvent('download'),el('sauverScene').press('Control+s')]);
      return JSON.parse(fs.readFileSync(await d.path()));
    };
    const lot={action:'construire',etapes:[
      ...['Support','<Bielle> & patin','Patte','Entretoise','Témoin'].map(nom=>({action:'ajouter',forme:'cube',nom})),
      {action:'regler',objet:1,groupe:'Bras',p:[10,20,30],r:[0,0,90],s:[2,1,1]},
      {action:'regler',objet:2,groupe:'Bras',parent:1,p:[4,5,6],visible:false},
      {action:'regler',objet:3,groupe:'Bras',p:[-20,0,0],visible:false},
      {action:'regler',objet:4,p:[70,0,0]},
      {action:'regler',objet:5,p:[100,0,0]}
    ]};
    const ouvrir=async (nom,dossier)=>{
      await el('fichierScene').setInputFiles({name:nom,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(dossier))});
      await p.getByRole('button',{name:'Support',exact:true}).waitFor();
    };
    await p.goto(pathToFileURL(html).href);
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.length);
    await activer('scene');await ouvrir('bras.json',lot);
    await p.locator('#listeScene [data-objet="1"]').press('Enter');
    await activer('facesScene');
    assert(await el('origineObjetScene').isHidden());assert(await el('groupeObjetsScene').isHidden());
    await activer('objetScene');

    const origine=el('origineObjetScene'),groupe=el('groupeObjetsScene');
    await origine.locator('summary').press('Enter');
    const avant=await sauver();
    await activer('definirOrigine');assert.match(await message(),/non nul/);
    await origine.getByLabel('X (mm)').fill('2');
    await origine.getByLabel('Z (mm)').press('Tab');
    assert(await el('definirOrigine').evaluate(b=>b===document.activeElement));
    await p.keyboard.press('Enter');
    assert(await el('definirOrigine').evaluate(b=>b===document.activeElement));
    assert.match(await message(),/Origine décalée.*2 \/ 0 \/ 0 mm/);
    const recentre=await sauver(),[support,bielle]=recentre.objets;
    assert.deepEqual(support.p,[10,24,30]);assert.deepEqual(bielle.p,[2,5,6]);
    assert.deepEqual(support.base.pos,avant.objets[0].base.pos.map((v,i)=>i%3===0?v-2:v));
    assert.deepEqual(support.base.faces,avant.objets[0].base.faces);
    assert.deepEqual(bielle.base,avant.objets[1].base);
    await p.keyboard.press('Control+z');assert.deepEqual((await sauver()).objets,avant.objets);
    await p.keyboard.press('Control+Shift+z');assert.deepEqual((await sauver()).objets,recentre.objets);

    await groupe.locator('summary').press('Enter');
    const choix=el('objetsGroupe'),coches=()=>choix.locator('input:checked').evaluateAll(ns=>ns.map(n=>+n.value));
    const enfant=choix.getByRole('checkbox',{name:'<Bielle> & patin · #2 · masqué',exact:true});
    assert(await el('deplacerGroupe').isDisabled());assert.equal(await choix.locator('bielle').count(),0);
    await activer('cocherCollection');assert.deepEqual(await coches(),[1,2,3]);
    await el('cocherCollection').press('Tab');await p.keyboard.press('Tab');
    assert(await enfant.evaluate(n=>n===document.activeElement));
    await p.keyboard.press('Space');assert.deepEqual(await coches(),[1,3]);
    await p.keyboard.press('Space');assert.deepEqual(await coches(),[1,2,3]);
    await choix.getByRole('checkbox',{name:'Entretoise · #4',exact:true}).press('Space');
    assert.deepEqual(await coches(),[1,2,3,4]);
    await activer('deplacerGroupe');assert.match(await message(),/non nul/);
    await groupe.getByLabel('X (mm)').fill('1000000');
    await activer('deplacerGroupe');assert.match(await message(),/Étape 1/);
    assert.deepEqual(await sauver(),recentre);
    await groupe.getByLabel('X (mm)').fill('7');await groupe.getByLabel('Y (mm)').fill('-3');
    await groupe.getByLabel('Z (mm)').press('Tab');
    assert(await el('deplacerGroupe').evaluate(b=>b===document.activeElement));
    await p.keyboard.press('Enter');
    assert.match(await message(),/4 objets cochés · 3 déplacements directs · XYZ 7 \/ -3 \/ 0 mm/);
    const deplace=await sauver();
    assert.deepEqual(deplace.objets.map(o=>o.p),[[17,21,30],[2,5,6],[-13,-3,0],[77,-3,0],[100,0,0]]);
    assert.deepEqual(deplace.objets.map(o=>o.base),recentre.objets.map(o=>o.base));
    assert.deepEqual(deplace.objets.map(o=>o.visible),[true,false,false,true,true]);
    await p.keyboard.press('Control+z');assert.deepEqual(await sauver(),recentre);
    await p.keyboard.press('Control+Shift+z');assert.deepEqual(await sauver(),deplace);

    await ouvrir('retour.galbescene',deplace);
    await p.waitForFunction(()=>!document.querySelector('#objetsGroupe input:checked'));
    assert.deepEqual(await sauver(),deplace);
    await p.setViewportSize({width:390,height:850});
    assert(await el('assemblage').evaluate(e=>e.scrollWidth<=innerWidth));
    assert.deepEqual(erreurs,[]);
    console.log(engine,'Scène : origine locale, groupe au clavier, objets masqués, refus atomiques, historique et projet relu.');
  }finally{await navigateur.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
