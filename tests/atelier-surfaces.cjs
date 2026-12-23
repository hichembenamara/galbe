// Exerce les surfaces dans l’atelier Galbe via le lot JSON et vérifie leur export GLB.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {env}=process,engine=process.argv[2]||'chromium';

async function main(){
  const navigateur=await require(env.PLAYWRIGHT||'playwright')[engine].launch({executablePath:env.BROWSER_PATH});
  try{
    const p=await navigateur.newPage({viewport:{width:1366,height:840}}),erreurs=[];
    p.on('dialog',d=>d.accept());p.on('pageerror',e=>erreurs.push(e.message));
    p.on('request',r=>{if(/^https?:/.test(r.url()))erreurs.push(r.url())});
    p.setDefaultTimeout(14000);
    const el=id=>p.locator('#'+id),clic=id=>el(id).click(),texte=id=>el(id).textContent();
    const telecharger=async id=>{
      const [d]=await Promise.all([p.waitForEvent('download'),clic(id)]);
      return fs.readFileSync(await d.path());
    };
    const sauver=async()=>JSON.parse(await telecharger('sauverScene'));
    const lireGLB=async()=>{
      const b=await telecharger('glbAnime');
      assert.equal(b.toString('ascii',0,4),'glTF');
      return JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
    };
    const lot={action:'construire',etapes:[
      {action:'ajouter',forme:'plan'},
      {action:'solidifier',objet:1,epaisseur:2,decalage:0}
    ]};

    await p.goto(pathToFileURL(env.GALBE_HTML||path.resolve(__dirname,'../dist/galbe.html')).href);
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.length);
    await clic('scene');await clic('supprScene');
    const vide=await sauver();assert.deepEqual(vide.objets,[]);
    await p.locator('summary').filter({hasText:'Construction JSON'}).click();
    await el('lotScene').fill(JSON.stringify({action:'simuler',operation:'construire',etapes:lot.etapes}));
    await el('videScene').check();await clic('essaiLot');
    assert.match(await texte('bilanLot'),/^Simulation/);
    assert.deepEqual(await sauver(),vide);

    await el('lotScene').fill(JSON.stringify({action:'construire',etapes:[...lot.etapes,
      {action:'solidifier',objet:2,epaisseur:0,decalage:0}]}));
    await clic('validerLot');
    assert.match(await texte('avertScene'),/Étape 3/);
    assert.deepEqual(await sauver(),vide);

    await el('lotScene').fill(JSON.stringify(lot));await clic('validerLot');
    const scene=await sauver();
    assert.equal(scene.objets.length,2);
    assert.equal(scene.actif,2);
    assert.equal(scene.objets[0].id,1);assert.equal(scene.objets[0].visible,false);
    assert.equal(scene.objets[1].id,2);assert.equal(scene.objets[1].visible,true);
    assert.match(await texte('bilanLot'),/Construction.*2 étapes/);
    const glb=await lireGLB();
    assert.equal(glb.asset.version,'2.0');assert(glb.nodes.length>=1);
    const cassette=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../examples/Cassette.json')));
    await el('videScene').check();
    await el('lotScene').fill(JSON.stringify(cassette));
    await clic('validerLot');
    const repare=await sauver();
    assert.equal(repare.objets.length,6);
    assert.deepEqual(repare.objets.slice(0,2).map(o=>o.visible),[false,true]);
    assert.deepEqual(repare.objets.slice(0,2).map(o=>repare.bases[o.base].faces.length/3),[24,44]);
    const sortie=await lireGLB();
    assert.equal(sortie.meshes.length,5);
    const coquille=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../examples/Coquille.json')));
    await el('videScene').check();
    await el('lotScene').fill(JSON.stringify(coquille));
    await clic('validerLot');
    const controle=await sauver();
    assert.equal(controle.objets.length,12);
    assert.deepEqual(controle.objets.slice(0,4).map(o=>o.visible),[false,true,true,true]);
    for(const o of controle.objets.slice(1,4)){
      const b=controle.bases[o.base];
      assert.deepEqual([b.faces.length,b.uv.length,b.coutures.length],[2304,4608,2304]);
    }
    const console3D=await lireGLB();
    assert.equal(console3D.meshes.length,11);
    await el('videScene').check();
    await el('lotScene').fill(fs.readFileSync(path.resolve(__dirname,'../examples/Coupe.json'),'utf8'));
    await clic('validerLot');
    const turbine=await sauver();
    assert.deepEqual(turbine.objets.slice(0,3).map(o=>o.visible),[false,true,true]);
    assert.deepEqual(turbine.objets.slice(0,3).map(o=>turbine.bases[o.base].faces.length/3),[4000,2146,2246]);
    const moities=(await lireGLB()).meshes.slice(0,2);
    assert.deepEqual(moities.map(m=>m.primitives.length),[2,2]);
    p.setDefaultTimeout(45000);
    for(const nom of ['Empreinte','Etau','Patine','Serrage','Mire','Marquage','Pli','Lanterne','Repere','Carene','Diatomee','Soufflet','Rivetage','Balise','Nappe','Palpeur','Torsade','Rail','Diapason','Portee','Ecrin','Panneau','Levre','Capot','Couvercle']){
      await el('videScene').check();
      await el('lotScene').fill(fs.readFileSync(path.resolve(__dirname,'../examples/'+nom+'.json'),'utf8'));
      await clic('validerLot');
      const s=await sauver();
      if(['Carene','Diatomee','Soufflet','Rivetage','Balise','Nappe','Palpeur','Torsade','Rail','Diapason','Portee','Ecrin','Panneau','Levre','Capot','Couvercle'].includes(nom)){
        const glb=await telecharger('glbAnime');
        if(env.EXPORT_DIR)fs.writeFileSync(path.join(env.EXPORT_DIR,engine+'-'+nom+'.glb'),glb);
        const g=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)));
        const tailles={Balise:[25,10616],Nappe:[15,16632],Palpeur:[28,12524],Torsade:[23,16872],Rail:[28,1500],Diapason:[29,2910],Portee:[26,8856],Ecrin:[27,3136],Panneau:[2,4],Levre:[2,34],Capot:[2,224],Couvercle:[3,272]};
        if(tailles[nom]){
          assert.equal(s.objets.length,tailles[nom][0]);
          const triangles=g.nodes.filter(n=>n.mesh!==undefined).reduce((n,o)=>n+g.meshes[o.mesh].primitives.reduce((k,p)=>k+g.accessors[p.indices].count/3,0),0);
          assert.equal(triangles,tailles[nom][1]);
          if(nom==='Capot'){
            await p.click('#listeScene [title="Carter · ouvert"]');await clic('aretesScene');
            await el('numeroElement').fill('84');await el('choisirElement').press('Enter');await el('boucleScene').press('Enter');
            assert.match(await texte('etatElements'),/20 arêtes/);
            await el('outilAretes').selectOption('remplirGrille');await el('colonnesGrille').fill('6');
            await el('testerAretes').press('Enter');assert.match(await texte('avertScene'),/Grille 6 × 4 .*20 → 0/);
            await el('validerAretes').press('Enter');
            const apres=await sauver(),a=apres.bases[apres.objets[0].base],b=s.bases[s.objets[1].base];
            for(const cle of ['pos','faces','uv','coutures'])assert.deepEqual(a[cle],b[cle]);
          }
          if(nom==='Palpeur')assert(g.animations[0].channels.some(c=>c.target.node===1&&c.target.path==='translation'));
          if(nom==='Torsade')assert.equal(s.objets.filter(o=>o.parent===1).length,8);
        }else if(nom==='Soufflet'){
          const a=g.meshes[0].primitives[0].attributes;
          assert(Number.isInteger(a.TEXCOORD_0)&&Number.isInteger(a.COLOR_0));
          assert.equal(s.objets[0].couleurActive,'Patine');
        }else if(nom==='Rivetage'){
          const rivets=g.nodes.filter(n=>n.name?.startsWith('Rivet '));
          assert.equal(rivets.length,18);
          assert.equal(new Set(rivets.map(o=>o.mesh)).size,1);
        }else if(nom==='Carene'){
          assert.deepEqual(g.meshes.map(m=>g.accessors[m.primitives[0].indices].count/3),[3520,928]);
        }else{
          assert.equal(g.meshes.length,6);
          assert.equal(g.materials.filter(m=>m.normalTexture&&m.pbrMetallicRoughness.baseColorTexture).length,2);
          assert(g.meshes.slice(0,2).every(m=>Number.isInteger(m.primitives[0].attributes.TEXCOORD_0)));
        }
      }else if(nom==='Empreinte'||nom==='Patine'){
        assert.equal(s.objets[0].visible,false);
        const g=await lireGLB();
        assert(g.materials.some(m=>m.normalTexture&&m.pbrMetallicRoughness.baseColorTexture));
      }else if(nom==='Etau'){
        assert.deepEqual([s.objets[2],s.objets[9]].map(o=>o.cles.length),[14,14]);
      }else{
        const g=await lireGLB();
        assert.equal(s.objets.length,{Serrage:23,Mire:9,Marquage:2,Pli:2,Lanterne:15,Repere:5}[nom]);
        if(nom==='Serrage')assert.deepEqual([s.objets[6],s.objets[13]].map(o=>o.cles.length),[36,36]);
        if(nom==='Lanterne'){
          assert.equal(s.galbeScene,17);
          assert(g.materials.some(m=>m.emissiveTexture&&m.extensions.KHR_materials_emissive_strength));
          assert(g.materials.some(m=>m.pbrMetallicRoughness.metallicRoughnessTexture));
        }else if(nom==='Marquage')assert.equal(g.meshes.reduce((n,m)=>n+g.accessors[m.primitives[0].indices].count/3,0),1348);
        else assert(g.animations[0].channels.length>0);
      }
    }
    assert.deepEqual(erreurs,[]);
    console.log(engine,'Solidifier, réparation de Cassette, subdivision de Coquille, section, cuisson, charnière, enveloppe, treillis, projections UV, simulation, refus atomique, état source/résultat et export GLB OK');
  }finally{await navigateur.close()}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1});
