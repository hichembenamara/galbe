// Avec EXPORT_DIR, compare les résultats de l'agent à ceux des deux navigateurs.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-agent-'));
const outil=process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs');
const aster=path.resolve(__dirname,'../examples/Aster.galbescene');
const sortie=path.join(tmp,'sortie.galbescene'),ordre=path.join(tmp,'ordre.json');
function lancer(source,req,cible,ok=true,parFichier=false){
  const args=[outil,source];
  const texte=typeof req==='string'?req:JSON.stringify(req);
  if(parFichier){
    fs.writeFileSync(ordre,'\uFEFF'+texte);args.push('--requete',ordre);
  }
  if(cible)args.push('--sortie',cible);
  const r=spawnSync(process.execPath,args,{encoding:'utf8',input:parFichier?'':texte});
  assert.equal(r.status,ok?0:1,r.stderr||r.stdout);
  const rep=JSON.parse(r.stdout);
  assert.equal(rep.ok,ok);
  if(!ok)assert(rep.erreur);
  return rep;
}
try{
  const original=fs.readFileSync(aster);
  const plan=lancer(aster,'');
  assert.equal(plan.objets.length,53);
  const o=plan.objets.find(o=>o.nom==='Échantillon');
  const ligne=lancer(aster,{action:'inspecter',objet:o.id,mode:'aretes',limite:1},null,true,true);
  assert.equal(ligne.suite,1);
  const requete={action:'simuler',objet:o.id,mode:'aretes',indices:[0],attendu:1,delta:[0,0,.2]};
  const sim=lancer(aster,requete);
  assert.equal(sim.sommets,2);assert.equal(sim.applique,false);
  assert.deepEqual(sim.points.map(p=>p.i),ligne.elements[0].sommets);
  const cmd={...requete,action:'deplacer'};
  for(const erreur of ['{','{"action":"eval"}',{...cmd,attendu:2},{...cmd,delta:[1e9,0,0]},requete]){
    lancer(aster,erreur,sortie,false);assert(!fs.existsSync(sortie));
  }
  lancer(aster,cmd,null,false);
  const fait=lancer(aster,cmd,sortie);
  assert.equal(fait.applique,true);assert.deepEqual(fait.points,sim.points);
  const sauvegarde=fs.readFileSync(sortie);
  lancer(aster,cmd,sortie,false);assert.deepEqual(fs.readFileSync(sortie),sauvegarde);
  assert.deepEqual(fs.readFileSync(aster),original);
  const patron=path.join(__dirname,'../examples/Depliage.galbescene');
  const image={largeur:2,hauteur:1,pixels:'/wAAAP8A'},peint=path.join(tmp,'peint.galbescene');
  const peindre={action:'texturer',objet:1,image};
  const essaiTexture=lancer(patron,{...peindre,action:'simuler',operation:'texturer'});
  assert.equal(essaiTexture.applique,false);
  lancer(patron,{...peindre,image:{...image,pixels:'abc'}},peint,false);assert(!fs.existsSync(peint));
  assert.equal(lancer(patron,peindre,peint,true,true).applique,true);
  assert.deepEqual(JSON.parse(fs.readFileSync(peint)).textures,[image]);
  assert.equal(lancer(peint,'').objets[0].texture.largeur,2);
  lancer(patron,peindre,peint,false);
  const demande={action:'simuler',operation:'deplier',objet:1,mode:'aretes',marge:.025};
  const proposition=lancer(patron,demande);
  assert.deepEqual([proposition.ilotsAvant,proposition.ilotsApres,proposition.couturesApres],[6,1,7]);
  const depliage=path.join(tmp,'depliage.galbescene');
  lancer(patron,demande,depliage,false);
  const gesteUV={action:'deplier',objet:1,mode:'aretes',marge:.025};
  lancer(patron,{...gesteUV,indices:[1]},depliage,false);assert(!fs.existsSync(depliage));
  assert.deepEqual(lancer(patron,gesteUV,depliage),{...proposition,action:'deplier',applique:true});
  lancer(patron,gesteUV,depliage,false);
  const demandePoints={action:'epingler',objet:1,mode:'coins',indices:[0,1],marquer:true};
  const fixes=path.join(tmp,'fixes.galbescene'),partiel=path.join(tmp,'partiel.galbescene');
  lancer(patron,{...demandePoints,indices:[0,36]},fixes,false);
  assert(!fs.existsSync(fixes));
  assert.equal(lancer(patron,demandePoints,fixes).epinglesApres,2);
  assert.deepEqual(lancer(fixes,{action:'selectionner',objet:1,mode:'coins',type:'epingles'}).indices,[0,1]);
  const local={...gesteUV,marge:.01,faces:[0,1,2,3]};
  lancer(fixes,{...local,faces:[0,0]},partiel,false);
  assert(!fs.existsSync(partiel));
  lancer(fixes,local,partiel);
  const lireBase=f=>JSON.parse(fs.readFileSync(f)).objets[0].base;
  assert.deepEqual(lireBase(partiel).uv.slice(24),lireBase(patron).uv.slice(24));
  assert.deepEqual(lireBase(partiel).uv.slice(0,4),lireBase(patron).uv.slice(0,4));
  assert.equal(lancer(sortie,'').objets.length,53);
  const soudure={action:'souder',objet:o.id,mode:'sommets',indices:[0,1],attendu:2,soudure:'centre'};
  lancer(aster,soudure,null,false);
  const soudee=path.join(tmp,'soudee.galbescene'),essai={...soudure,action:'simuler'};
  const simulation=lancer(aster,essai);
  assert.equal(simulation.applique,false);assert.equal(simulation.sommetsRetires,1);
  lancer(aster,essai,soudee,false);assert(!fs.existsSync(soudee));
  const rapportSoudure=lancer(aster,soudure,soudee);
  assert.equal(rapportSoudure.applique,true);assert.equal(rapportSoudure.sommetsRetires,simulation.sommetsRetires);
  lancer(aster,soudure,sortie,false);assert.deepEqual(fs.readFileSync(sortie),sauvegarde);
  assert.equal(lancer(soudee,'').objets.find(x=>x.id===o.id).sommets,o.sommets-1);
  const temoin=path.join(tmp,'Aster-temoin.galbescene');
  const exemple=JSON.parse(fs.readFileSync(path.join(__dirname,'../examples/Aster-temoin.json')));
  const cible=plan.objets.find(o=>o.nom==='Bras · témoin');
  assert.equal(exemple.objet,cible.id);
  const rapport=lancer(aster,exemple,temoin);
  assert.deepEqual(rapport.apercu,[4,5,6,7]);assert.equal(rapport.apres.max[2],5);
  const attendu=JSON.parse(original),objet=attendu.objets.find(o=>o.id===cible.id);
  for(const i of [4,5,6,7])objet.base.pos[3*i+2]+=2;
  assert.deepEqual(JSON.parse(fs.readFileSync(temoin)),attendu);
  if(process.env.EXPORT_DIR)for(const moteur of ['chromium','webkit']){
    const source=path.join(process.env.EXPORT_DIR,moteur+'-base.galbescene');
    const trace=path.join(process.env.EXPORT_DIR,moteur+'-zone.galbescene');
    const fichier=path.join(tmp,moteur+'.galbescene'),final=path.join(tmp,moteur+'-final.galbescene');
    const piece=lancer(source,{action:'deplacer',objet:1,mode:'aretes',indices:[5,6],attendu:2,delta:[0,0,3.25]},fichier);
    assert.equal(piece.sommets,3);
    const zone={objet:1,mode:'sommets',zone:{min:[-15,-15,15],max:[15,15,20]},delta:[0,0,2],attendu:4};
    lancer(fichier,{...zone,action:'deplacer'},final);
    assert.deepEqual(JSON.parse(fs.readFileSync(final)),JSON.parse(fs.readFileSync(trace)));
    const prefixe=path.join(process.env.EXPORT_DIR,moteur+'-soudure.');
    const cube=path.join(tmp,moteur+'-soudure.galbescene');
    lancer(prefixe+'base.galbescene',{...soudure,objet:1},cube);
    assert.deepEqual(JSON.parse(fs.readFileSync(cube)),JSON.parse(fs.readFileSync(prefixe+'galbescene')));
    const pieceTest=path.join(process.env.EXPORT_DIR,moteur+'-aretes-base.galbescene');
    const fichierTest=nom=>path.join(tmp,moteur+'-'+nom+'.galbescene');
    const comparaison=nom=>assert.deepEqual(JSON.parse(fs.readFileSync(fichierTest(nom))),
      JSON.parse(fs.readFileSync(path.join(process.env.EXPORT_DIR,moteur+'-'+nom+'.galbescene'))));
    const objet={objet:1,mode:'aretes'};
    const options={...objet,indices:[5],largeur:2,segments:3};
    const simuler=lancer(pieceTest,{...options,action:'simuler',operation:'biseauter'});
    lancer(pieceTest,{...options,action:'biseauter',indices:[7]},fichierTest('biseau'),false);
    const biseaute=lancer(pieceTest,{...options,action:'biseauter'},fichierTest('biseau'));
    assert.deepEqual(simuler.indices,biseaute.indices);comparaison('biseau');
    const anneau=lancer(pieceTest,{...objet,action:'selectionner',type:'anneau',indices:[10]});
    const coupe=lancer(pieceTest,{...objet,action:'couper',indices:anneau.indices,position:.25},fichierTest('coupe'));
    comparaison('coupe');
    const boucle=lancer(fichierTest('coupe'),{...objet,action:'selectionner',type:'boucle',indices:coupe.indices.slice(0,1)});
    lancer(fichierTest('coupe'),{...objet,action:'deplacer',indices:boucle.indices,delta:[0,0,1]},fichierTest('boucle'));
    comparaison('boucle');
    let entree=path.join(process.env.EXPORT_DIR,moteur+'-topologie-base.galbescene');
    const impossible={...objet,action:'relier',indices:[1,24],segments:1,torsion:6};
    assert.match(lancer(entree,impossible,fichierTest('refus'),false).erreur,/intersection/);
    assert(!fs.existsSync(fichierTest('refus')));
    for(const nom of ['relier','glisser','decouper','coutures']){
      const simulation=JSON.parse(fs.readFileSync(path.join(process.env.EXPORT_DIR,moteur+'-'+nom+'.json')));
      const {operation,...options}=simulation;
      assert.equal(operation,nom);
      const req={...options,action:nom},cible=fichierTest(nom);
      const avant=lancer(entree,simulation);
      lancer(entree,req,null,false);lancer(entree,simulation,cible,false);
      assert(!fs.existsSync(cible));
      const apres=lancer(entree,req,cible);
      assert.deepEqual(apres,{...avant,action:nom,applique:true});
      if(nom==='coutures'){
        const marques=lancer(cible,{...objet,action:'selectionner',type:'coutures'}).indices;
        assert(apres.indices.every(i=>marques.includes(i)));
        assert(apres.couturesApres>apres.couturesAvant);
        assert.deepEqual([apres.ilotsAvant,apres.ilotsApres],[3,4]);
        const fichier=nom=>fs.readFileSync(path.join(process.env.EXPORT_DIR,moteur+'-'+nom));
        for(const ext of ['.glb','.anime.glb'])assert.deepEqual(fichier('decouper'+ext),fichier('coutures'+ext));
      }
      comparaison(nom);entree=cible;
    }
    const visee=JSON.parse(fs.readFileSync(path.join(process.env.EXPORT_DIR,moteur+'-accrochage.json')));
    const base=path.join(process.env.EXPORT_DIR,moteur+'-accrochage-base.galbescene');
    const {operation,...geste}=visee;
    assert.equal(operation,'decouper');
    const coupePrecise=lancer(base,{...geste,action:operation},fichierTest('accrochage'));
    assert.deepEqual(coupePrecise.points,visee.points);comparaison('accrochage');
    const approche=lancer(base,{...visee,points:[[-10.4,.1],visee.points[1]],accrochage:.25});
    assert.deepEqual(approche.points[0],visee.points[0]);
    assert.deepEqual(approche.indices,coupePrecise.indices);
    const uv=path.join(process.env.EXPORT_DIR,moteur+'-depliage');
    assert.deepEqual(JSON.parse(fs.readFileSync(uv+'.json')),demande);
    assert.deepEqual(JSON.parse(fs.readFileSync(uv+'-base.galbescene')),JSON.parse(fs.readFileSync(patron)));
    assert.deepEqual(JSON.parse(fs.readFileSync(uv+'.galbescene')),JSON.parse(fs.readFileSync(depliage)));
    const ep=path.join(process.env.EXPORT_DIR,moteur+'-epingles');
    assert.deepEqual(JSON.parse(fs.readFileSync(ep+'.json')),{...local,action:'simuler',operation:'deplier'});
    for(const [suffixe,cible] of [['-base',patron],['-fixes',fixes],['',partiel]])
      assert.deepEqual(JSON.parse(fs.readFileSync(ep+suffixe+'.galbescene')),JSON.parse(fs.readFileSync(cible)));
    console.log(moteur,'et commande locale, scènes JSON identiques.');
  }
  console.log('Agent OK, inspection, simulation, édition, refus et protection des fichiers.');
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
