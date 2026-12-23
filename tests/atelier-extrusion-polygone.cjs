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
    const exemple=path.join(path.dirname(html),'Exemples/Equerre.obj');
    const el=id=>p.locator('#'+id),activer=id=>el(id).press('Enter'),texte=id=>el(id).textContent();
    const choisir=async (i,bouton='choisirElement')=>{
      await el('numeroElement').fill(String(i));await activer(bouton);
    };
    const sauver=async()=>{
      const [d]=await Promise.all([p.waitForEvent('download'),el('sauverScene').press('Control+s')]);
      return JSON.parse(fs.readFileSync(await d.path()));
    };
    const ids=b=>b.attributs.champs.find(c=>c.nom==='OBJ:face').valeurs;
    await p.goto(pathToFileURL(html).href);
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.length);
    await activer('scene');await activer('supprScene');
    await el('fichierScene').setInputFiles(fs.existsSync(exemple)?exemple:path.join(__dirname,'../examples/Equerre.obj'));
    await p.getByRole('button',{name:'Equerre.obj',exact:true}).waitFor();
    await activer('facesScene');
    const extruder=p.getByRole('button',{name:'Extruder le polygone entier'});
    const deplacer=p.getByRole('button',{name:'Déplacer les polygones entiers'});
    assert(await extruder.isDisabled());
    await choisir(4);await choisir(6,'ajouterElement');
    assert(await extruder.isEnabled());
    await choisir(8,'ajouterElement');
    assert(await extruder.isDisabled());assert(await deplacer.isEnabled());
    await choisir(5);
    const avant=await sauver(),base=avant.objets[0].base;
    await extruder.press('Enter');assert.match(await texte('avertScene'),/non nul/);
    assert.deepEqual(await sauver(),avant);

    const panneau=el('outilsPolygones'),x=panneau.getByLabel('ΔX (mm)'),z=panneau.getByLabel('ΔZ (mm)');
    await x.fill('2');await extruder.press('Enter');
    assert.match(await texte('avertScene'),/Étape 1.*(?:plan|tangent)/i);
    assert.deepEqual(await sauver(),avant);
    assert.equal(await el('numeroElement').inputValue(),'5');
    await x.fill('0');await z.fill('2');await z.press('Tab');
    assert(await deplacer.evaluate(b=>b===document.activeElement));
    await p.keyboard.press('Tab');assert(await extruder.evaluate(b=>b===document.activeElement));
    await p.keyboard.press('Enter');
    assert(await extruder.evaluate(b=>b===document.activeElement));
    assert.match(await texte('avertScene'),/0 \/ 0 \/ 2 mm · Polygone OBJ nº 2 extrudé · 6 flancs créés/);
    assert.match(await texte('compteScene'),/4 faces choisies/);
    assert.equal(await el('numeroElement').inputValue(),'7');
    const apres=await sauver(),modifie=apres.objets[0].base;
    assert.deepEqual(ids(modifie),[...ids(base),10,10,11,11,12,12,13,13,14,14,15,15]);
    assert.deepEqual(modifie.pos.slice(0,base.pos.length),base.pos);
    assert.deepEqual(modifie.faces.slice(0,12),base.faces.slice(0,12));
    assert.deepEqual(modifie.faces.slice(24,base.faces.length),base.faces.slice(24));
    assert(modifie.faces.slice(12,24).every(i=>modifie.pos[3*i+2]===8));
    await p.keyboard.press('Control+z');assert.deepEqual(await sauver(),avant);
    await p.keyboard.press('Control+Shift+z');assert.deepEqual(await sauver(),apres);

    await activer('supprScene');
    await el('fichierScene').setInputFiles({name:'retour.galbescene',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(apres))});
    await p.getByRole('button',{name:'Equerre.obj',exact:true}).waitFor();
    await p.setViewportSize({width:390,height:850});
    assert(await el('assemblage').evaluate(e=>e.scrollWidth<=innerWidth));
    await activer('facesScene');await choisir(5);
    assert.match(await texte('etatPolygones'),/Polygone OBJ nº 2 · 4 triangles à déplacer$/);
    await choisir(base.faces.length/3);
    assert.match(await texte('etatPolygones'),/Polygone OBJ nº 10 · 2 triangles à déplacer$/);
    assert(await extruder.isEnabled());assert.deepEqual(await sauver(),apres);
    assert.deepEqual(erreurs,[]);
    console.log(engine,'Équerre OBJ « Faces » : extrusion au clavier, refus atomique, dessus sélectionné, historique et projet relu.');
  }finally{await navigateur.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
