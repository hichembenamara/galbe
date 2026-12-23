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
    const sauver=async()=>{
      const [d]=await Promise.all([p.waitForEvent('download'),el('sauverScene').press('Control+s')]);
      return JSON.parse(fs.readFileSync(await d.path()));
    };
    await p.goto(pathToFileURL(html).href);
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.length);
    await activer('scene');await activer('supprScene');
    await el('fichierScene').setInputFiles(fs.existsSync(exemple)?exemple:path.join(__dirname,'../examples/Equerre.obj'));
    await p.getByRole('button',{name:'Equerre.obj',exact:true}).waitFor();
    await el('choixPile').selectOption('catmullClark');
    await activer('ajoutPile');await activer('appliquerPile');
    const facettes=await sauver(),resultat=facettes.bases[facettes.objets[0].base];
    assert.equal(resultat.faces.length,76*3);
    assert.equal(new Set(resultat.attributs.champs.find(c=>c.nom==='OBJ:face').valeurs).size,38);
    await p.keyboard.press('Control+z');await p.keyboard.press('Control+z');
    await activer('facesScene');
    const deplacer=p.getByRole('button',{name:'Déplacer les polygones entiers'});
    assert(await deplacer.isDisabled());
    const avant=await sauver(),base=avant.objets[0].base;
    assert.equal(avant.galbeScene,7);
    const valeurs=(b,nom)=>b.attributs.champs.find(c=>c.nom==='OBJ:'+nom).valeurs;
    const ids=valeurs(base,'face');
    assert.equal(new Set(ids).size,9);assert.deepEqual(ids.slice(4,8),[2,2,2,2]);
    await p.getByLabel('Indice',{exact:true}).fill('4');await activer('choisirElement');
    assert.match(await texte('etatPolygones'),/Polygone OBJ nº 2 · 4 triangles à déplacer$/);
    await deplacer.press('Enter');assert.match(await texte('avertScene'),/non nul/);
    assert.deepEqual(await sauver(),avant);
    const panneau=el('outilsPolygones'),z=panneau.getByLabel('ΔZ (mm)');
    await z.fill('2');await z.press('Tab');assert(await deplacer.evaluate(b=>b===document.activeElement));
    await p.keyboard.press('Enter');
    assert.match(await texte('avertScene'),/0 \/ 0 \/ 2 mm · 6 sommets déplacés/);
    assert.match(await texte('compteScene'),/4 faces choisies/);
    const apres=await sauver(),modifie=apres.objets[0].base;
    assert.deepEqual(modifie.pos,base.pos.map((v,i)=>i%3===2&&v===6?8:v));
    assert.deepEqual(valeurs(modifie,'face'),ids);
    const contourUV=b=>{
      const rangs=valeurs(b,'coin');
      return [...new Set(b.faces.map((sommet,i)=>[ids[Math.floor(i/3)],rangs[i],sommet,b.uv[2*i],b.uv[2*i+1]].join('/')))].sort();
    };
    assert.deepEqual(contourUV(modifie),contourUV(base));
    await p.keyboard.press('Control+z');assert.deepEqual(await sauver(),avant);
    await p.keyboard.press('Control+Shift+z');assert.deepEqual(await sauver(),apres);
    await activer('supprScene');
    await el('fichierScene').setInputFiles({name:'retour.galbescene',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(apres))});
    await p.getByRole('button',{name:'Equerre.obj',exact:true}).waitFor();
    await activer('facesScene');await el('numeroElement').fill('4');await activer('choisirElement');
    assert.match(await texte('etatPolygones'),/Polygone OBJ nº 2 · 4 triangles à déplacer$/);
    assert.deepEqual(await sauver(),apres);
    await p.setViewportSize({width:390,height:850});
    assert(await el('assemblage').evaluate(e=>e.scrollWidth<=innerWidth));
    await el('numeroElement').fill('8');await activer('choisirElement');
    await z.fill('2');await deplacer.press('Enter');
    assert.match(await texte('avertScene'),/non plane/);
    assert.deepEqual((await sauver()).objets[0].base,modifie);
    assert.deepEqual(erreurs,[]);
    console.log(engine,'Équerre OBJ « Faces » : sélection du contour, déplacement, historique et projet relu au clavier.');
  }finally{await navigateur.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
