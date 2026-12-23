// Vérifie les champs de la grille Ondes, l’historique et l’export animé.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {env}=process,engine=process.argv[2]||'chromium';

async function main(){
  const fichier=path.resolve(__dirname,'../examples/Ondes.json');
  assert(fs.existsSync(fichier),'Ondes: exemple pas encore disponible');
  const modele=JSON.parse(fs.readFileSync(fichier,'utf8'));
  const champs=modele.etapes?.filter(e=>e.action==='champ'&&e.objet===1)||[];
  const relief=champs.find(c=>c.nom==='Relief');
  assert(relief,'Ondes, champ de relief manquant');
  assert.equal(relief.amplitude,4.2);
  assert.deepEqual(relief.selection,{nom:'Cretes',seuil:.6});
  assert.equal(relief.source.type,'surface');assert.equal(relief.source.objet,2);

  const navigateur=await require(env.PLAYWRIGHT||'playwright')[engine].launch({executablePath:env.BROWSER_PATH});
  try{
    const p=await navigateur.newPage({viewport:{width:1366,height:840}}),erreurs=[];
    p.on('dialog',d=>d.accept());p.on('pageerror',e=>erreurs.push(e.message));
    p.on('request',r=>{if(/^https?:/.test(r.url()))erreurs.push(r.url())});p.setDefaultTimeout(20000);
    const el=id=>p.locator('#'+id),clic=id=>el(id).click();
    const sortie=async(id,nom,extension)=>{
      const [d]=await Promise.all([p.waitForEvent('download'),clic(id)]),b=fs.readFileSync(await d.path());
      assert(d.suggestedFilename().endsWith('.'+extension));
      if(env.EXPORT_DIR)await d.saveAs(path.join(env.EXPORT_DIR,engine+'-'+nom+'.'+extension));
      return b;
    };
    const sauver=async()=>JSON.parse(await sortie('sauverScene','Ondes','galbescene'));
    await p.goto(pathToFileURL(env.GALBE_HTML||path.resolve(__dirname,'../dist/galbe.html')).href);
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.length);
    await clic('scene');
    await el('fichierScene').setInputFiles({name:'Ondes.json',buffer:fs.readFileSync(fichier),mimeType:'application/json'});
    await p.waitForFunction(()=>document.querySelector('#bilanLot').textContent.startsWith('Construction'));
    const scene=await sauver(),objet=scene.objets.find(o=>o.id===1);
    assert(objet,'Ondes: objet 1 absent');
    const base=scene.bases?scene.bases[objet.base]:objet.base,attributs=base.attributs?.champs||[];
    for(const nom of ['Amorti','Relief','Phase1','Phase2','Phase3','Pente']){
      const c=attributs.find(x=>x.nom===nom);
      assert(c,`Champ ${nom} absent`);assert.equal(c.mode,'sommets');assert.equal(c.type,'nombre');
      assert.equal(c.valeurs.length,base.pos.length/3);
      assert(c.valeurs.every(Number.isFinite),`Valeurs non finies dans ${nom}`);
    }
    const cretes=attributs.find(x=>x.nom==='Cretes');
    assert(cretes,'Sélection Cretes absente');assert.equal(cretes.mode,'sommets');assert.equal(cretes.type,'selection');
    assert.equal(cretes.valeurs.length,base.pos.length/3);
    assert.equal(cretes.valeurs.filter(Boolean).length,relief.attendu);
    const z=Array.from({length:base.pos.length/3},(_,i)=>base.pos[3*i+2]);
    assert(z.every(Number.isFinite));assert(Math.max(...z)-Math.min(...z)>1,'Relief de la grille absent');
    const valeurs=attributs.find(c=>c.nom==='Relief').valeurs;
    assert(z.every((v,i)=>Math.abs(v-4.2*valeurs[i])<1e-8));
    assert(cretes.valeurs.every((v,i)=>v===Number(valeurs[i]>=.6)));

    const anime=await sortie('glbAnime','Ondes','glb');
    assert.equal(anime.toString('ascii',0,4),'glTF');
    const glb=JSON.parse(anime.subarray(20,20+anime.readUInt32LE(12)));
    assert(glb.animations?.[0].channels.some(c=>c.target.path==='weights'),'Piste des formes absente du GLB');
    await clic('undoScene');assert.notDeepEqual((await sauver()).objets,scene.objets,'Annulation sans effet après le lot');
    await clic('redoScene');const retour=await sauver();
    assert.deepEqual(retour.objets,scene.objets);
    assert.deepEqual(retour.bases,scene.bases);
    for(const nom of ['Estampe','Email']){
      const buffer=fs.readFileSync(path.resolve(__dirname,'../examples/'+nom+'.json'));
      const n=JSON.parse(buffer).etapes.length;
      const avant=await el('bilanLot').textContent();
      await el('fichierScene').setInputFiles({name:nom+'.json',buffer,mimeType:'application/json'});
      await p.waitForFunction(([texte,n])=>{
        const bilan=document.querySelector('#bilanLot').textContent;
        return bilan!==texte&&bilan.startsWith('Construction · '+n+' étapes');
      },[avant,n]);
      const projet=JSON.parse(await sortie('sauverScene',nom,'galbescene'));
      const o=projet.objets.find(o=>o.id===(nom==='Estampe'?1:2)),b=projet.bases[o.base];
      if(nom==='Estampe'){
        const z=b.pos.filter((_,i)=>i%3===2);
        assert(Math.min(...z)<-4.9&&Math.max(...z)>4.9&&z[0]===0);
      }else{
        const c=b.attributs.champs.find(c=>c.nom===o.couleurActive);
        assert.equal(c.valeurs.length,418*3);
        assert(Math.max(...c.valeurs)-Math.min(...c.valeurs)>.5);
      }
      const bytes=await sortie('glbAnime',nom,'glb');
      const contenu=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
      const attr=contenu.meshes[0].primitives[0].attributes;
      assert(Number.isInteger(nom==='Estampe'?attr.TEXCOORD_0:attr.COLOR_0));
    }
    assert.deepEqual(erreurs,[]);console.log(engine,'Ondes, Estampe et Émail, champs, déplacement par texture, transfert de couleur et GLB OK');
  }finally{await navigateur.close()}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1});
