// Scène livrée dans les archives, rejouée avec les commandes de l’atelier dans tests/agent.cjs.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {env}=process,engine=process.argv[2]||'chromium';
async function main(){
  const navigateur=await require(env.PLAYWRIGHT||'playwright')[engine].launch({executablePath:env.BROWSER_PATH});
  const p=await navigateur.newPage({viewport:{width:1366,height:840}}),erreurs=[];
  p.on('dialog',d=>d.accept());p.on('pageerror',e=>erreurs.push(e.message));
  p.on('request',r=>{if(/^https?:/.test(r.url()))erreurs.push(r.url())});
  p.setDefaultTimeout(15000);
  const el=id=>p.locator('#'+id),clic=id=>el(id).click(),texte=id=>el(id).textContent();
  const champ=(id,v)=>el(id).fill(String(v)),touche=k=>p.keyboard.press(k);
  const capture=async nom=>{if(env.EXPORT_DIR)await p.screenshot({path:path.join(env.EXPORT_DIR,engine+'-'+nom+'.png')})};
  const sortie=async(id,nom)=>{
    const [d]=await Promise.all([p.waitForEvent('download'),clic(id)]);
    if(nom&&env.EXPORT_DIR)await d.saveAs(path.join(env.EXPORT_DIR,engine+'-'+nom));
    const b=fs.readFileSync(await d.path());
    return id==='sauverScene'?JSON.parse(b):JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
  };
  const sauver=nom=>sortie('sauverScene',nom&&nom+'.galbescene');
  const choisir=async i=>{await champ('numeroElement',i);await clic('choisirElement')};
  const verifier=async(nom,triangles)=>{
    const s=await sauver(nom),o=s.objets[0];
    if(triangles===undefined)triangles=o.base.faces.length/3;
    assert.equal(o.base.faces.length,triangles*3);assert.equal(o.base.uv.length,triangles*6);
    assert.equal(o.base.coutures.includes(1),nom!=='accrochage');assert.equal(o.cles.length,2);
    for(const [id,ext] of [['glbScene','.glb'],['glbAnime','.anime.glb']]){
      const g=await sortie(id,nom+ext),m=g.meshes[0].primitives[0];
      assert.equal(g.accessors[m.indices].count,triangles*3);
      assert(Number.isInteger(m.attributes.TEXCOORD_0));assert.equal(!!g.animations,id==='glbAnime');
    }
    return s;
  };
  try{
    const html=env.GALBE_HTML||path.join(__dirname,'../dist/galbe.html');
    await p.goto(pathToFileURL(html).href);
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.length);
    await clic('scene');
    const nom='Topologie.galbescene',exemple=path.join(path.dirname(html),'Exemples',nom);
    const buffer=fs.readFileSync(fs.existsSync(exemple)?exemple:path.join(__dirname,'../examples',nom));
    await clic('ouvrirTopologie');
    assert.match(await texte('etatElements'),/24 arêtes/);
    await touche('p');assert.match(await texte('compteScene'),/Aperçu · 96 triangles/);
    await touche('Escape');
    const original=await sauver('topologie-base');
    assert.deepEqual(original,JSON.parse(buffer));
    await champ('segmentsPont',1);
    const requete=async operation=>{
      const texte=await el('ordreElements').inputValue(),r=JSON.parse(texte);
      assert.equal(r.operation,operation);assert.equal(r.action,'simuler');
      if(env.EXPORT_DIR)fs.writeFileSync(path.join(env.EXPORT_DIR,engine+'-'+operation+'.json'),texte);
      return r;
    };
    await clic('bordsScene');assert.match(await texte('etatElements'),/24 arêtes/);
    await touche('p');assert.match(await texte('compteScene'),/Aperçu · 48 triangles/);
    await champ('torsionPont',6);
    for(const id of ['testerAretes','validerAretes']){
      await clic(id);assert.match(await texte('avertScene'),/intersection/);
      assert.deepEqual(await sauver(),original);
    }
    await champ('torsionPont',1);await champ('segmentsPont',3);await clic('testerAretes');
    assert.match(await texte('compteScene'),/Aperçu · 96 triangles/);
    await touche('Escape');assert.deepEqual(await sauver(),original);
    await champ('torsionPont',0);await clic('testerAretes');
    assert.equal((await requete('relier')).segments,3);await capture('pont-apercu');
    await clic('validerAretes');assert.match(await texte('etatElements'),/36 arêtes/);
    const pont=await verifier('relier',96);
    await choisir(50);await clic('boucleScene');assert.match(await texte('etatElements'),/12 arêtes/);
    await touche('s');assert.match(await texte('compteScene'),/Aperçu · 96 triangles/);
    // Tirer le milieu de l’arête de face. Le point de départ inclut les 25 % de l’aperçu.
    const r=await el('vueScene').boundingBox(),x=r.x+r.width/2,y=r.y+r.height/2;
    const u=Math.min(r.width,r.height)*original.vue.zoom/original.vue.diam;
    const rayon=13.875*Math.cos(Math.PI/12),angle=-5*Math.PI/12-original.vue.az;
    const px=x+u*rayon*Math.cos(angle),py=y+u*(7.5*Math.cos(.43)-rayon*Math.sin(.43)*Math.sin(angle));
    for(const annuler of [true,false]){
      await p.mouse.move(px,py);await p.mouse.down();await p.mouse.move(px,py-65,{steps:5});
      assert.match(await texte('avertScene'),/Relâcher/);
      if(annuler)await touche('Escape');
      await p.mouse.up();
      if(annuler){assert.deepEqual(await sauver(),pont);await el('vueScene').focus();await touche('s')}
      else{
        assert.match(await texte('compteScene'),/Aperçu/);
        assert(Number(await el('facteurGlissement').inputValue())<0);
      }
    }
    await champ('facteurGlissement',25);
    await el('curseurGlissement').focus();await touche('ArrowRight');
    assert.equal(await el('facteurGlissement').inputValue(),'26');
    await clic('inverseGlissement');
    assert.equal((await requete('glisser')).facteur,-.26);await capture('glissement-apercu');
    await clic('validerAretes');
    const glisse=await verifier('glisser',96);
    assert.deepEqual(pont.objets[0].base.faces,glisse.objets[0].base.faces);
    assert.notDeepEqual(pont.objets[0].base.pos,glisse.objets[0].base.pos);
    await clic('undoScene');assert.deepEqual(await sauver(),pont);
    await clic('redoScene');assert.deepEqual(await sauver(),glisse);
    await clic('aretesScene');await el('vueScene').focus();
    await touche('k');await p.mouse.move(x-100,y);await p.mouse.down();
    await p.mouse.move(x+110,y+16,{steps:14});await p.mouse.up();
    assert.match(await texte('etatCouteau'),/^2 \//);
    await touche('Enter');assert.match(await texte('compteScene'),/Aperçu/);
    await touche('Escape');assert(await el('traitCouteau').isHidden());assert.deepEqual(await sauver(),glisse);
    await el('outilAretes').selectOption('decouper');await el('traverserCouteau').check();
    await p.mouse.move(x-100,y);await p.mouse.down();
    await p.mouse.move(x,y+48,{steps:6});await p.mouse.move(x+110,y+16,{steps:6});await p.mouse.up();
    assert(Number.parseInt(await texte('etatCouteau'))>=3);
    await clic('tracerCouteau');
    await p.mouse.click(x-180,y+27);await p.mouse.click(x+3,y-50);await p.mouse.click(x+22,y-45);
    await touche('Backspace');assert.match(await texte('etatCouteau'),/^2 /);
    await p.mouse.click(x+190,y+44);await capture('couteau-trace');
    await touche('Enter');assert.match(await texte('compteScene'),/Aperçu/);
    const req=await requete('decouper');
    assert(req.traverser);assert.equal(req.plan.length,2);assert.equal(req.points.length,3);
    await capture('couteau-apercu');await touche('Enter');
    const decoupe=await verifier('decouper');
    assert(decoupe.objets[0].base.faces.length>96*3);
    // Utiliser directement la sélection du couteau puis retrouver les coutures dans le projet.
    await el('outilAretes').selectOption('coutures');
    await clic('testerAretes');assert.match(await texte('avertScene'),/Coutures 28 → .*Îlots UV/);
    const marques=await requete('coutures');
    assert(marques.marquer&&marques.attendu===marques.indices.length&&marques.attendu>0);
    await touche('Escape');assert.deepEqual(await sauver(),decoupe);
    await el('validerAretes').focus();await touche('Enter');
    const cousu=await verifier('coutures');
    const detail=cousu.objets[0].base;
    assert.deepEqual({...detail,coutures:decoupe.objets[0].base.coutures},decoupe.objets[0].base);
    assert.equal(detail.coutures.filter(Boolean).length,2*(28+marques.attendu));
    await el('actionCoutures').selectOption('effacer');await clic('validerAretes');
    assert.deepEqual(await sauver(),decoupe);
    await clic('undoScene');assert.deepEqual(await sauver(),cousu);
    await clic('couturesScene');assert.match(await texte('etatElements'),new RegExp((28+marques.attendu)+' arêtes'));
    await clic('limitesUVScene');assert.match(await texte('etatElements'),/28 arêtes/);
    await clic('undoScene');assert.deepEqual(await sauver(),decoupe);
    await clic('undoScene');assert.deepEqual(await sauver(),glisse);
    await clic('aretesScene');await p.click('#modeElements summary');
    await champ('ordreElements',JSON.stringify(req));await clic('simulerOrdre');
    assert.match(await texte('compteScene'),/Aperçu/);await clic('validerAretes');
    assert.deepEqual(await sauver(),decoupe);
    const ouvrir=s=>el('fichierScene').setInputFiles({name:nom,buffer:Buffer.from(JSON.stringify(s)),mimeType:'application/json'});
    await ouvrir(cousu);await p.waitForFunction(()=>document.querySelector('#aretesScene').getAttribute('aria-pressed')==='false');
    await clic('aretesScene');await el('outilAretes').selectOption('coutures');await clic('couturesScene');
    assert.match(await texte('etatElements'),new RegExp((28+marques.attendu)+' arêtes'));
    assert.deepEqual(await sauver(),cousu);
    // Vue du dessus. Le sommet gauche et le milieu d’un bord sont visés avec quelques pixels d’écart.
    const dessus={...original,vue:{...original.vue,az:0,el:Math.PI/2}};
    await ouvrir(dessus);await p.waitForFunction(()=>document.querySelector('#compteScene').textContent.includes('24 triangles'));
    await clic('aretesScene');await sauver('accrochage-base');
    assert.equal(await el('numeroElement').inputValue(),'0');
    await el('vueScene').focus();await touche('k');
    assert.match(await el('vueScene').getAttribute('aria-describedby'),/aideAretes/);
    assert(!await el('accrocherCouteau').isChecked());
    await el('accrocherCouteau').check();await el('traverserCouteau').uncheck();
    await el('vueScene').focus();await touche('Space');await touche('Shift+ArrowUp');await touche('Shift+ArrowRight');
    await touche('Shift+ArrowRight');await touche('Space');assert.match(await texte('etatCouteau'),/^2 /);
    await touche('Escape');assert.equal(await el('vueScene').getAttribute('aria-describedby'),null);
    assert.deepEqual(await sauver(),dessus);
    await el('vueScene').focus();await touche('k');
    await p.mouse.move(x-10.5*u+4,y-2);assert.match(await texte('etatCouteau'),/Sommet #19/);
    await p.mouse.down();await p.mouse.up();
    const milieu=10.5*(1+Math.cos(Math.PI/6))/2;
    await p.mouse.move(x+milieu*u+4,y-2.625*u-1);
    assert.match(await texte('etatCouteau'),/Arête #/);await capture('viseur');
    await p.mouse.down();await p.mouse.up();await touche('Enter');
    assert.match(await texte('compteScene'),/Aperçu/);
    const ordre=JSON.parse(await el('ordreElements').inputValue());
    assert.equal(ordre.operation,'decouper');assert.equal(ordre.points.length,2);
    const [[a,b],[c,d]]=ordre.points;
    assert(Math.abs(a+10.5)<1e-10&&Math.abs(b)<1e-10);
    assert(Math.abs((c-milieu)*Math.cos(Math.PI/12)+(d-2.625)*Math.sin(Math.PI/12))<1e-9);
    if(env.EXPORT_DIR)fs.writeFileSync(path.join(env.EXPORT_DIR,engine+'-accrochage.json'),JSON.stringify(ordre));
    await touche('Enter');const accroche=await verifier('accrochage');
    assert(accroche.objets[0].base.faces.length>72);
    await clic('ouvrirUV');await clic('supprimerUV');await clic('aretesScene');await el('outilAretes').selectOption('coutures');
    assert(await el('validerAretes').isDisabled());assert.match(await texte('aideAretes'),/Projeter/);
    // Deux rotations de 90° autour de Z avec les échelles du parent et de l'enfant.
    const enfant={...original.objets[0],parent:2,p:[1,2,3],r:[0,0,90],s:[1,1.25,2],cles:[]};
    const parent={...original.objets[0],id:2,visible:false,cles:[
      {t:0,p:[0,0,0],r:[0,0,0],s:[1,1,1]},{t:2,p:[40,20,10],r:[0,0,180],s:[3,1,1]}]};
    const pose={...original,objets:[enfant,parent],vue:{...original.vue,az:0,el:Math.PI/2,t:1,mid:[18,12,8]}};
    await ouvrir(pose);
    await p.waitForFunction(()=>document.querySelectorAll('#listeScene [data-objet]').length===2);
    await clic('aretesScene');await el('vueScene').focus();await touche('k');
    await p.mouse.move(x-10.5*u+4,y+2);assert.match(await texte('etatCouteau'),/Sommet #13/);
    await el('accrocherCouteau').uncheck();
    await el('traverserCouteau').uncheck();
    await p.mouse.click(x-5*u,y+4*u);await p.mouse.click(x+5*u,y+4*u);await touche('Enter');
    assert.match(await texte('compteScene'),/Aperçu/);
    const trace=JSON.parse(await el('ordreElements').inputValue());
    trace.plan.flat().forEach((a,i)=>assert(Math.abs(a-[-1,0,0,0,-2.5,0][i])<1e-10));
    trace.points.flat().forEach((a,i)=>assert(Math.abs(a-[-5,-4,5,-4][i])*u<1.1));
    await touche('Enter');
    const modifie=await sauver(),ajout=modifie.objets[0].base.pos.slice(enfant.base.pos.length);
    assert(ajout.length>=6);assert.deepEqual(modifie.objets[1],parent);
    for(let i=0;i<ajout.length;i+=3){
      assert(Math.abs(ajout[i+1]-1.6)*u<1);assert(Math.abs(ajout[i+2]-15)<1e-9);
    }
    await p.setViewportSize({width:375,height:812});
    for(const op of ['coutures','decouper']){
      await el('outilAretes').selectOption(op);assert(await el('outilsAretes').evaluate(n=>n.scrollWidth<=n.clientWidth+1));
    }
    assert.deepEqual(erreurs,[]);console.log(engine,'Pont, glissement, couteau, accrochage, coutures et rejeu JSON OK');
  }catch(e){
    await capture('echec-topologie');console.error(await texte('avertScene'),await texte('compteScene'),erreurs);throw e;
  }finally{await navigateur.close()}
}
main().catch(e=>{console.error(e.stack.slice(0,1000));process.exitCode=1});
