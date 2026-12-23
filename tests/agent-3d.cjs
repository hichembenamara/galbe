// Exécuter uniquement le fichier livré, sans le reste du studio ni accès à un navigateur.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process'),{crc32,deflateSync}=require('node:zlib');
const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-3d-'));
function lancer(args,input='',ok=true){
  const r=spawnSync(process.execPath,['moteur.cjs',...args],{cwd:tmp,input,encoding:'utf8'});
  assert.equal(r.status,ok?0:1,r.stderr||r.stdout);
  const rep=JSON.parse(r.stdout);
  assert.equal(rep.ok,ok);
  return rep;
}
function png(canal,donnees){
  function bloc(nom,contenu){
    const b=Buffer.alloc(12+contenu.length);
    b.writeUInt32BE(contenu.length);b.write(nom,4);b.set(contenu,8);
    b.writeUInt32BE(crc32(b.subarray(4,-4)),b.length-4);return b;
  }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
    bloc('IHDR',[0,0,0,2,0,0,0,5,8,canal,0,0,0]),bloc('IDAT',deflateSync(donnees)),bloc('IEND',[])]);
}
const fichier=nom=>path.join(tmp,nom),lire=nom=>fs.readFileSync(fichier(nom));
try{
  fs.copyFileSync(process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs'),fichier('moteur.cjs'));
  assert.doesNotMatch(lire('moteur.cjs').toString(),/\b(document|window|createImageBitmap|HTMLCanvasElement|OffscreenCanvas|creerAPNG|deltaElements|requestAnimationFrame)\b/);
  assert.doesNotMatch(lire('moteur.cjs').toString(),/function\s+(?:rendre|reunirScene|creerRendu)\s*\(/);
  // La cuisson de textures partage désormais l’échantillonnage numérique avec le rendu.
  assert.match(lire('moteur.cjs').toString(),/function\s+echantillonnerTexture\s*\(/);
  const couleurs=Buffer.from([220,64,15,7,128,40]),ligne=[...couleurs];
  const filtre=Buffer.from([0,...ligne,1,...ligne.slice(0,3),...ligne.slice(3).map((v,i)=>v-ligne[i]),
    2,0,0,0,0,0,0,3,...ligne.map((v,i)=>v-Math.floor((v+(ligne[i-3]||0))/2)),4,0,0,0,0,0,0]);
  const mire=png(2,filtre);fs.writeFileSync(fichier('image.png'),mire);
  const plan=['--creer','plan','--texture','image.png','--sortie'];
  const rep=lancer([...plan,'piece.galbescene']);
  assert(rep.carteCreee);assert.equal(rep.largeur,2);assert.equal(rep.hauteur,5);
  const sortie=JSON.parse(lire('piece.galbescene'));
  assert.equal(sortie.textures[0].pixels,Buffer.concat(Array(5).fill(couleurs)).toString('base64'));
  const carte=['piece.galbescene','--rugosite','image.png','--sortie','deux.galbescene'];
  assert.equal(lancer(carte).canal,'rugosite');
  const deux=JSON.parse(lire('deux.galbescene'));
  assert.equal(deux.galbeScene,5);assert.equal(deux.objets[0].carteRugosite,1);
  assert.deepEqual(deux.textures,[sortie.textures[0],sortie.textures[0]]);
  const gris=png(0,Buffer.from(Array(5).fill([0,31,151]).flat()));
  fs.writeFileSync(fichier('gris.png'),gris);
  lancer(['--creer','plan','--rugosite','gris.png','--sortie','gris.galbescene']);
  const trace=JSON.parse(lire('gris.galbescene'));
  assert.deepEqual([...Buffer.from(trace.textures[0].pixels,'base64').subarray(0,6)],[31,31,31,151,151,151]);
  lancer(['--creer','plan','--texture','image.png','--rugosite','gris.png','--sortie','interdit.glb'],'',false);
  assert.equal(sortie.objets[0].base.faces.length,6);
  assert.equal(lancer([...plan,'piece.glb']).format,'glb');
  const octets=lire('piece.glb');assert.equal(octets.toString('ascii',0,4),'glTF');
  const g=JSON.parse(octets.subarray(20,20+octets.readUInt32LE(12)));
  assert.equal(g.images[0].mimeType,'image/png');
  lancer(['piece.galbescene','--sortie','bis.glb']);assert.deepEqual(lire('bis.glb'),octets);
  lancer([...plan,'piece.glb'],'',false);assert.deepEqual(lire('piece.glb'),octets);
  for(const forme of ['cube','sphere','tore','cone','disque','cylindre']){
    const nom=forme+'.glb';assert.equal(lancer(['--creer',forme,'--sortie',nom]).octets,lire(nom).length);
  }
  lancer(['--creer','plan','--sortie','carte.galbescene'],'{"action":"deplier","objet":1,"mode":"aretes"}');
  assert.equal(JSON.parse(lire('carte.galbescene')).galbeScene,2);
  const rgba=Buffer.from(Array.from({length:5},()=>[0,255,0,0,0,0,0,0,128]).flat());
  fs.writeFileSync(fichier('image.png'),png(6,rgba));
  lancer(['--creer','plan','--rugosite','image.png','--sortie','alpha.galbescene']);
  assert.deepEqual([...Buffer.from(JSON.parse(lire('alpha.galbescene')).textures[0].pixels,'base64').subarray(0,6)],
    [255,0,0,0,0,0]);
  lancer([...plan,'blanc.galbescene']);
  assert.deepEqual([...Buffer.from(JSON.parse(lire('blanc.galbescene')).textures[0].pixels,'base64').subarray(0,6)],
    [255,255,255,127,127,127]);
  const brise=Buffer.from(mire);brise[44]^=1;
  for(const invalide of [brise,mire.subarray(0,-2),Buffer.from('JPEG'),png(3,filtre),png(2,Buffer.alloc(36)),
    png(2,Buffer.from([5,...filtre.subarray(1)]))]){
    fs.writeFileSync(fichier('image.png'),invalide);
    lancer([...plan,'interdit.glb'],'',false);assert(!fs.existsSync(fichier('interdit.glb')));
  }
  lancer(['--creer','tasse','--sortie','interdit.glb'],'',false);
  lancer(['piece.galbescene','--sortie','interdit.glb'],'{"action":"inspecter"}',false);
  lancer(['--creer','plan'],'',false);
  assert(!fs.existsSync(fichier('interdit.glb')));
  const turbine=JSON.parse(fs.readFileSync(path.join(__dirname,'../examples/Turbine.json')));
  const sculpture=lancer(['--aide']).exemples.find(x=>x.etapes?.some(e=>e.action==='sculpter'));
  sculpture.etapes.push({action:'projeterUV',objet:1,mode:'boite'},
    {action:'transformerUV',objet:1,angle:10},{action:'rangerUV',objet:1});
  assert.equal(lancer(['--vide','--sortie','sculpture.glb'],JSON.stringify(sculpture)).triangles,1280);
  const simulation={...turbine,action:'simuler',operation:'construire'};
  const bilan=lancer(['--vide'],JSON.stringify(simulation));
  assert.equal(bilan.applique,false);assert.equal(bilan.trianglesEvalues,3700);
  assert.equal(bilan.etapes.length,18);
  for(const erreur of [
    {action:'fabriquer',recette:'+ sphere 0 0 0 10',detail:97},
    {action:'fabriquer',recette:'@ grille 4 5 1 1\n! ligne 98765 1 0 0'},
    {action:'fabriquer',recette:'@ ico 1 1',chemin:'source'},
    {action:'fabriquer',recette:'@ vis 200000 200000 1 1 0 2 0 2 1'}
  ]){
    const e=lancer(['--vide','--sortie','interdit.glb'],JSON.stringify({...turbine,etapes:[turbine.etapes[0],erreur]}),false);
    assert.match(e.erreur,/Étape 2/);assert(!fs.existsSync(fichier('interdit.glb')));
  }
  const source=JSON.stringify(turbine);
  fs.writeFileSync(fichier('turbine.json'),source);
  const fait=lancer(['--requete','turbine.json','--sortie','turbine.galbescene']);
  assert.deepEqual(fait,{...bilan,action:'construire',applique:true});
  const piece=JSON.parse(lire('turbine.galbescene'));
  assert.deepEqual(piece.vue,turbine.vue);assert.equal(piece.objets.length,9);
  lancer(['--vide','--sortie','turbine.glb'],source);
  lancer(['turbine.galbescene','--sortie','copie.glb']);
  assert.deepEqual(lire('turbine.glb'),lire('copie.glb'));
  if(process.env.EXPORT_DIR)for(const moteur of ['chromium','webkit'])
    assert.deepEqual(lire('turbine.glb'),fs.readFileSync(path.join(process.env.EXPORT_DIR,moteur+'-turbine.glb')),moteur);
  if(process.env.EXPORT_DIR){
    lancer(['--vide','--sortie','orion.glb'],fs.readFileSync(path.resolve(__dirname,'../examples/Orion.json'),'utf8'));
    for(const nom of ['chromium','webkit'])
      assert.deepEqual(lire('orion.glb'),fs.readFileSync(path.join(process.env.EXPORT_DIR,nom+'-orion.glb')),nom);
  }
  const donnees=lire('turbine.glb'),doc=JSON.parse(donnees.subarray(20,20+donnees.readUInt32LE(12)));
  assert.equal(doc.nodes.length,9);
  assert(doc.animations[0].channels.some(c=>c.target.node===0&&c.target.path==='rotation'));
  assert.deepEqual(doc.nodes[0].children,[1,2,3]);
  assert(!lire('moteur.cjs').toString().match(/\bbpy\b|child_process|mcp__blender/));
  lancer(['--schema','op:mesh.spin'],'',false);
  const outils=lancer(['--outils']);
  assert(outils.total>=70);
  assert(lancer(['--outils','rugosite']).resultats.some(f=>f.options?.canal==='rugosite'));
  assert.deepEqual(lancer(['--outils','biseauter']).resultats[0].options,
    {action:'biseauter',objet:1,mode:'aretes',indices:[5],largeur:2,segments:3});
  assert(lancer(['--outils','bezier']).resultats.some(f=>f.options?.recette?.includes('@ bezier')));
  assert.equal(lancer(['--outils','introuvable']).total,0);
  lancer(['--outils','--sortie','piece.glb'],'',false);
  const recettes=[...new Set(outils.resultats.map(e=>e.options?.recette).filter(Boolean))];
  assert(recettes.length>=12);
  const fabrication=recettes.map(recette=>({action:'fabriquer',recette}));
  assert.equal(lancer(['--vide'],JSON.stringify({action:'construire',etapes:fabrication}),false).erreur.includes('--sortie'),true);
  assert.equal(lancer(['--vide'],JSON.stringify({...simulation,etapes:fabrication})).etapes.length,recettes.length);
  console.log('Agent sans Blender, catalogue, simulation, lots Rattle et GLB animé OK.');
  console.log('Agent autonome OK, 7 formes, PNG, filtre 0 à 4, projet et GLB identiques, refus sans écriture.');
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
