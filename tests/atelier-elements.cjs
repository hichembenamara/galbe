// Parcours du HTML assemblé ou extrait des archives. Le test relève la projection à partir du projet sauvegardé.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {env}=process,engine=process.argv[2]||'chromium';
async function main(){
  const navigateur=await require(env.PLAYWRIGHT||'playwright')[engine].launch({executablePath:env.BROWSER_PATH});
  const p=await navigateur.newPage({viewport:{width:1366,height:840},deviceScaleFactor:1.75}),erreurs=[];
  p.on('dialog',d=>d.accept());p.on('pageerror',e=>erreurs.push(e.message.slice(0,200)));
  p.on('request',r=>{if(/^https?:/.test(r.url()))erreurs.push(r.url())});
  p.setDefaultTimeout(15000);
  const el=id=>p.locator('#'+id),clic=id=>el(id).click(),texte=id=>el(id).textContent();
  const clavier=k=>p.keyboard.press(k);
  const capture=async nom=>{
    if(env.EXPORT_DIR)await p.screenshot({path:path.join(env.EXPORT_DIR,engine+'-'+nom+'.png')});
  };
  const sortir=async(id='sauverScene',nom)=>{
    const [d]=await Promise.all([p.waitForEvent('download'),clic(id)]);
    if(nom&&env.EXPORT_DIR)await d.saveAs(path.join(env.EXPORT_DIR,engine+'-'+nom));
    const b=fs.readFileSync(await d.path());
    return id==='sauverScene'?JSON.parse(b):JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
  };
  try{
    const html=env.GALBE_HTML||path.join(__dirname,'../dist/galbe.html');
    await p.goto(pathToFileURL(html).href);
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.length);
    await clic('scene');await clic('supprScene');await clic('ajoutScene');
    await clic('ouvrirUV');await clic('projeterUV');await clic('choisirFace');await clic('marquerUV');
    await p.locator('[data-opscene=separer]').click();
    const split=await sortir('sauverScene');
    assert.equal(split.objets.length,2);
    assert.equal(split.actif,split.objets[1].id);
    assert.deepEqual(split.objets.map(o=>o.base.faces.length/3),[11,1]);
    await clavier('Control+z');
    await clic('objetScene');await el('choixPile').selectOption('subdiviser');await clic('ajoutPile');
    await clavier('1');await clic('fitScene');
    assert.match(await texte('compteScene'),/12 triangles.*0 sommet/);
    const avant=await sortir('sauverScene','base.galbescene'),base=avant.objets[0].base;
    assert(base.coutures.includes(1));
    const vue=avant.vue,r=await el('vueScene').boundingBox();
    const u=Math.min(r.width,r.height)*vue.zoom/vue.diam;
    function pt(x,y,z){
      const X=Math.cos(vue.az)*x+Math.sin(vue.az)*y,Y=Math.sin(vue.az)*x-Math.cos(vue.az)*y;
      return [r.x+r.width/2+u*X,r.y+r.height/2+u*(Y*Math.sin(vue.el)-z*Math.cos(vue.el))];
    }
    const sommet=i=>pt(...base.pos.slice(3*i,3*i+3));
    const clicPoint=async(pos,maj=false)=>{
      if(maj)await p.keyboard.down('Shift');
      await p.mouse.click(...pos);
      if(maj)await p.keyboard.up('Shift');
    };
    const tirer=async(pos,dx,dy,annuler=false)=>{
      await p.mouse.move(...pos);await p.mouse.down();
      await p.mouse.move(pos[0]+dx,pos[1]+dy,{steps:4});
      if(annuler)await clavier('Escape');
      await p.mouse.up();
    };
    await clicPoint(sommet(3));assert.match(await texte('etatElements'),/0 sommet/);
    await clicPoint(sommet(5));assert.match(await texte('etatElements'),/#5 /);
    await clicPoint(sommet(6),true);assert.match(await texte('etatElements'),/2 sommets/);
    await capture('sommets');
    await clicPoint(sommet(6),true);assert.match(await texte('etatElements'),/#5 /);
    await tirer(sommet(5),32,14,true);
    assert(await el('assemblage').isVisible());assert.deepEqual(await sortir(),avant);
    await clavier('x');await tirer(sommet(5),28,-4);
    const change=await sortir(),dx=change.objets[0].base.pos[15]-15;
    assert(dx>1);assert.deepEqual(change.objets[0].base.pos,base.pos.map((v,i)=>i===15?v+dx:v));
    await clavier('Control+z');assert.deepEqual(await sortir(),avant);
    await clavier('Control+Shift+z');assert.deepEqual(await sortir(),change);
    await clic('undoScene');await clavier('x');
    await clavier('2');assert.match(await texte('compteScene'),/0 arête.*18/);
    const a=pt(0,-15,15),b=pt(15,0,15);
    await clicPoint(a);assert.match(await texte('etatElements'),/#5 · #4 ↔ #5/);
    await clicPoint(b,true);assert.match(await texte('etatElements'),/2 arêtes/);
    await capture('aretes');
    await clavier('g');await tirer([r.x+90,r.y+210],22,-11);
    const tire=(await sortir()).objets[0].base;
    for(const i of [4,5,6]){
      const d=[0,1,2].map(j=>tire.pos[3*i+j]-base.pos[3*i+j]);
      assert(Math.abs(u*(Math.cos(vue.az)*d[0]+Math.sin(vue.az)*d[1])-22)<.2);
    }
    await clic('undoScene');await clavier('g');
    await el('deltaZ').fill('3.25');await clic('validerDelta');
    const modifie=await sortir(),apres=modifie.objets[0].base;
    assert.deepEqual(apres,{...base,pos:base.pos.map((v,i)=>[14,17,20].includes(i)?v+3.25:v)});
    await clic('undoScene');await clic('toutScene');assert.match(await texte('etatElements'),/18 arêtes/);
    await clic('inverseScene');assert.match(await texte('etatElements'),/0 arête/);
    await el('numeroElement').fill('5');await clic('choisirElement');
    await el('numeroElement').fill('6');await clic('ajouterElement');
    await p.click('#modeElements summary');await clic('genererOrdre');
    const req=JSON.parse(await el('ordreElements').inputValue());
    assert.deepEqual(req.indices,[5,6]);assert.deepEqual(req.delta,[0,0,3.25]);
    for(const ordre of [
      {action:'simuler',operation:'aplatir',mode:'sommets',indices:[4,5,6,7],centre:[0,0,14],normale:[0,0,1]},
      {action:'circulariser',mode:'aretes',indices:[5,6,8,9],rayon:18},
      {action:'inserer',mode:'faces',indices:[2,3],largeur:3}
    ]){
      await el('ordreElements').fill(JSON.stringify({objet:req.objet,...ordre}));
      await clic('simulerOrdre');
      assert.match(await texte('avertScene'),ordre.action==='inserer'?/Simulation.*8 triangles de bordure/:/Simulation.*déplacement maximal/);
    }
    assert.deepEqual(await sortir(),avant);
    await el('ordreElements').fill(JSON.stringify(req));
    await clic('rienScene');await clic('simulerOrdre');assert.match(await texte('etatElements'),/2 arêtes/);
    assert.deepEqual(await sortir(),avant);
    await clic('validerDelta');assert.deepEqual(await sortir(),modifie);
    const zone={action:'deplacer',objet:1,mode:'sommets',zone:{min:[-15,-15,15],max:[15,15,20]},delta:[0,0,2],attendu:4};
    await el('ordreElements').fill(JSON.stringify(zone));await clic('simulerOrdre');
    assert.match(await texte('etatElements'),/4 sommets/);assert.deepEqual(await sortir(),modifie);
    await clic('validerDelta');await sortir('sauverScene','zone.galbescene');
    await clic('undoScene');await clavier('0');
    assert.match(await texte('compteScene'),/48 triangles/);
    const glb=await sortir('glbScene','elements.glb');
    assert(Number.isInteger(glb.meshes[0].primitives[0].attributes.TEXCOORD_0));
    await el('fichierScene').setInputFiles({name:'test.galbescene',buffer:Buffer.from(JSON.stringify(avant)),mimeType:'application/json'});
    await p.waitForFunction(()=>document.querySelector('#redoScene').disabled);
    await clic('sommetsScene');await el('numeroElement').fill('0');await clic('choisirElement');
    for(const k of 'XYZ')await el('delta'+k).fill(k==='X'?'30':'0');
    await clic('validerDelta');assert.match(await texte('avertScene'),/aplati/);
    assert.deepEqual(await sortir(),avant);
    const choisir=async(...indices)=>{
      for(const [k,i] of indices.entries()){
        await el('numeroElement').fill(String(i));
        await el(k?'ajouterElement':'choisirElement').press('Enter');
      }
    };
    const lireBase=async()=>(await sortir()).objets[0].base;
    await choisir(4);await el('deltaX').fill('0');await el('deltaZ').fill('3');
    await clic('validerDelta');await choisir(4,5,6,7);
    await el('aplatirScene').press('Enter');
    const plat=await lireBase();
    assert.deepEqual(plat.pos.slice(0,12),base.pos.slice(0,12));
    const [origine,...autres]=[4,5,6,7].map(i=>plat.pos.slice(i*3,i*3+3));
    const [ab,ac,ad]=autres.map(p=>p.map((x,k)=>x-origine[k]));
    assert(Math.abs(ab.reduce((s,x,k)=>s+x*(ac[(k+1)%3]*ad[(k+2)%3]-ac[(k+2)%3]*ad[(k+1)%3]),0))<1e-8);
    assert(origine[2]>15&&origine[2]<18);
    await clic('undoScene');await clic('undoScene');assert.deepEqual(await lireBase(),base);
    await clic('aretesScene');await choisir(5,6,8,9);await el('rayonCercle').fill('18');
    await el('circulariserScene').press('Enter');
    const cercle=await lireBase();
    for(let i=12;i<24;i+=3)assert(Math.abs(Math.hypot(cercle.pos[i],cercle.pos[i+1])-18)<1e-8);
    assert.deepEqual(cercle.uv,base.uv);
    await clic('undoScene');await clavier('2');await choisir(7,8);
    await el('outilAretes').selectOption('tournerArete');
    assert(await el('validerAretes').isDisabled());
    await choisir(5);await el('testerAretes').press('Enter');
    assert.match(await texte('avertScene'),/coplanaires/);assert.deepEqual(await lireBase(),base);
    await choisir(7);await el('testerAretes').press('Enter');
    assert.match(await texte('avertScene'),/Simulation · Diagonale 4–6 → 5–7/);
    await clavier('Escape');assert.deepEqual(await lireBase(),base);
    await el('testerAretes').press('Enter');await el('validerAretes').press('Enter');
    assert.match(await texte('etatElements'),/#5 ↔ #7/);
    const bascule=await lireBase();
    assert.deepEqual(bascule.pos,base.pos);assert.deepEqual(bascule.faces.slice(6,12),[7,5,6,4,5,7]);
    await clic('undoScene');assert.deepEqual(await lireBase(),base);
    await clavier('3');assert(await el('modeFaces').isVisible());
    await choisir(2,3);await el('largeurContour').fill('16');await clic('insererScene');
    assert.match(await texte('avertScene'),/largeur excessive/);assert.deepEqual(await lireBase(),base);
    await el('largeurContour').fill('3');await el('profondeurContour').fill('-2');
    await el('insererScene').press('Enter');assert.match(await texte('avertScene'),/8 triangles de bordure/);
    const fond=await lireBase();
    assert.equal(fond.faces.length,60);assert.equal(fond.uv.length,120);
    for(let i=24;i<36;i+=3)assert.equal(fond.pos[i+2],13);
    await clic('undoScene');assert.deepEqual(await lireBase(),base);
    await clic('facesScene');await choisir(2,3);await p.locator('[data-opscene=supprimer]').press('Enter');
    const ouvert=await lireBase();assert.equal(ouvert.faces.length,30);
    await clic('aretesScene');await el('outilAretes').selectOption('extruderBord');
    assert(await el('testerAretes').isDisabled());
    await el('bordsScene').press('Enter');await el('bordZ').fill('0');await el('testerAretes').press('Enter');
    assert.match(await texte('avertScene'),/non nul/);assert.deepEqual(await lireBase(),ouvert);
    await el('bordZ').fill('6');await el('testerAretes').press('Enter');
    assert.match(await texte('avertScene'),/Boucle · \+8 triangles · Arêtes libres 4 → 4/);
    await clavier('Escape');assert.deepEqual(await lireBase(),ouvert);
    await choisir(11,14,16);await el('testerAretes').press('Enter');
    assert.match(await texte('avertScene'),/Chaîne · \+6 triangles · Arêtes libres 4 → 6/);
    const requete=JSON.parse(await el('ordreElements').inputValue());
    assert.equal(requete.operation,'extruderBord');assert.deepEqual(requete.delta,[0,0,6]);
    await el('bordZ').fill('7');assert(await el('finApercu').isHidden());
    await el('testerAretes').press('Enter');await el('validerAretes').press('Enter');
    assert.match(await texte('etatElements'),/3 arêtes/);
    const levre=await lireBase();assert.equal(levre.faces.length,48);
    for(let i=24;i<36;i+=3)assert.equal(levre.pos[i+2],22);
    await el('testerAretes').press('Enter');assert.match(await texte('avertScene'),/Arêtes libres 6 → 8/);
    await clavier('Escape');await clic('undoScene');assert.deepEqual(await lireBase(),ouvert);
    await clic('aretesScene');await el('outilAretes').selectOption('remplirGrille');
    await el('bordsScene').press('Enter');
    const colonnes=p.getByLabel('Colonnes',{exact:true}),decalage=p.getByLabel('Décalage (pas)',{exact:true});
    await colonnes.fill('2');await el('testerAretes').press('Enter');
    assert.match(await texte('avertScene'),/colonnes/);assert.deepEqual(await lireBase(),ouvert);
    await colonnes.fill('');await el('testerAretes').press('Enter');
    assert.match(await texte('avertScene'),/Grille 1 × 1 · \+2 triangles · Arêtes libres 4 → 0/);
    await clavier('Escape');assert.deepEqual(await lireBase(),ouvert);
    await el('testerAretes').press('Enter');await decalage.fill('-1');assert(await el('finApercu').isHidden());
    await el('testerAretes').press('Enter');
    const grille=JSON.parse(await el('ordreElements').inputValue());
    assert.equal(grille.operation,'remplirGrille');assert.equal(grille.decalage,-1);
    await el('validerAretes').press('Enter');
    assert.match(await texte('etatElements'),/4 arêtes/);
    const ferme=await lireBase();assert.equal(ferme.faces.length,36);assert.equal(ferme.uv.length,72);
    assert.deepEqual(ferme.pos,ouvert.pos);assert.deepEqual(ferme.faces.slice(0,30),ouvert.faces);
    await clic('undoScene');assert.deepEqual(await lireBase(),ouvert);
    await clic('undoScene');assert.deepEqual(await lireBase(),base);
    const exemple=path.join(path.dirname(html),'Exemples/Aster-temoin.json');
    const ordre=fs.readFileSync(fs.existsSync(exemple)?exemple:path.join(__dirname,'../examples/Aster-temoin.json'),'utf8');
    await clic('ouvrirAster');await p.click('#listeScene [title="Bras · témoin"]');await clic('sommetsScene');
    const aster=await sortir();
    if(!await el('ordreElements').isVisible())await p.click('#modeElements summary');
    await el('ordreElements').fill(ordre);await clic('simulerOrdre');
    assert.match(await texte('etatElements'),/Objet 19 · 4 sommets/);
    assert.deepEqual(await sortir(),aster);
    await clic('validerDelta');
    const temoin=aster.objets.find(o=>o.id===19);
    for(const i of [4,5,6,7])temoin.base.pos[3*i+2]+=2;
    assert.deepEqual(await sortir(),aster);
    await p.setViewportSize({width:390,height:850});await clic('aretesScene');
    assert(await p.evaluate(()=>document.querySelector('#assemblage').scrollWidth<=innerWidth));
    assert.deepEqual(erreurs,[]);console.log(engine,'Sommets et arêtes OK, profondeur, axes, annulation, UV, GLB et JSON.');
  }catch(e){
    await capture('echec');
    console.error((await texte('avertScene')).slice(0,180),await texte('compteScene'),erreurs);
    throw e;
  }finally{await navigateur.close()}
}
main().catch(e=>{console.error(e.stack.slice(0,1200));process.exitCode=1});
