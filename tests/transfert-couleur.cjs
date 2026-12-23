const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const agent=path.resolve(process.env.GALBE_AGENT||path.join(__dirname,'../dist/galbe-agent.cjs'));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-email-'));
const lire=nom=>fs.readFileSync(path.join(dir,nom));
const lot=(...etapes)=>({action:'construire',etapes});
const regler=(objet,options)=>({action:'regler',objet,...options});
const transfert={action:'transfererCouleur',objet:2,source:1,nom:'Sortie',ecartMaxMm:2};
const proche=(a,b)=>assert(Math.abs(a-b)<1e-10,a+' ≠ '+b);
const cli=(args,input)=>execFileSync(process.execPath,[agent,...args],{cwd:dir,input,encoding:'utf8',timeout:30000});
const sauver=nom=>({action:'exporter',nom});
const octet=x=>Math.round(255*(x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055));

try{
  const email=JSON.parse(cli(['--vide','--requete',path.resolve(__dirname,'../examples/Email.json'),'--sortie','email.galbescene']));
  const bilan=email.etapes.find(e=>e.action==='transfererCouleur');
  assert.equal(bilan.sommets,418);assert.equal(bilan.trianglesSource,1536);
  assert(bilan.ecartRmsMm>0&&bilan.ecartRmsMm<bilan.ecartMaxMm&&bilan.ecartMaxMm<.05);

  for(const mode of ['coins','sommets']){
    // La cage se trouve au-dessus de la seconde copie du plan. La clé du parent l'emmène ailleurs en animation.
    const rgb=[[0,0,0],[1,0,0],[1,1,0],[0,1,0]];
    const couleurs=mode==='coins'?[rgb[0],rgb[1],rgb[2],[0,0,1],[1,1,1],[0,1,1]]:rgb;
    const entree=mode+'.galbescene',debut=lot({action:'ajouter',forme:'plan'},
      {action:'fabriquer',recette:'@ grille 3 3 16 16'},{action:'ajouter',forme:'cube'},
      {action:'projeterUV',objet:1,mode:'xy'},{action:'epingler',objet:1,mode:'coins',indices:[0],marquer:true},
      {action:'attribuer',objet:1,mode,nom:'Original',type:'vecteur',tous:true,valeurs:couleurs},
      {action:'colorer',objet:1,nom:'Original'},
      regler(3,{visible:false,p:[5,-3,2],r:[0,0,90],cles:[{t:0,p:[200,150,90],r:[20,40,68],s:[2,3,4]}]}),
      regler(1,{visible:false,parent:3,pile:[{type:'reseau',axe:'x',valeur:2,actif:true}]}),
      regler(2,{p:[5,32.5,0],rgb:[255,255,255]}));
    cli(['--vide','--sortie',entree],JSON.stringify(debut));
    const avant=JSON.parse(lire(entree)),ordre=lot(transfert),sim={...ordre,action:'simuler',operation:'construire'};
    const exporte=mode+'-sortie.galbescene',ply=mode+'.ply';
    const mauvais=[{ecartMaxMm:1.99},{source:2},{source:3},{source:99},{nom:'UV:test'},{ecartMaxMm:-1},{autre:0},{remplacer:1}];
    const actions=[[0,sim],[0,sauver(mode+'-sim.galbescene')],...mauvais.map(x=>[0,lot({...transfert,...x})]),
      [0,ordre],[1,ordre],[1,sauver(exporte)],[1,sauver(ply)],[1,lot({...transfert,remplacer:true})],
      [2,{action:'annuler'}],[3,{action:'annuler'}],[4,sauver(mode+'-annule.galbescene')]];
    const retours=cli(['--session',entree,'--dossier','.'],actions.map(([revision,requete],id)=>
      JSON.stringify({id,revision,requete})).join('\n')+'\n').trim().split('\n').map(JSON.parse);
    assert.deepEqual(retours.map(r=>r.ok),[true,true,...mauvais.map(()=>false),true,false,true,true,true,true,true,true],
      JSON.stringify(retours.filter(r=>!r.ok)));
    for(const r of retours.filter(r=>!r.ok))assert.equal(r.revision,actions[r.id][0]);
    assert.match(retours[2].erreur,/Écart/);
    const rapport=retours[0].rapport.etapes[0];
    assert.deepEqual(rapport,retours[2+mauvais.length].rapport.etapes[0]);
    assert.equal(rapport.modeSource,mode);assert.equal(rapport.sommets,9);assert.equal(rapport.trianglesSource,4);
    proche(rapport.ecartMaxMm,2);proche(rapport.ecartRmsMm,2);
    assert.deepEqual(lire(entree),lire(mode+'-sim.galbescene'));
    assert.deepEqual(lire(entree),lire(mode+'-annule.galbescene'));

    const apres=JSON.parse(lire(exporte)),base=(s,i)=>s.bases[s.objets[i].base];
    assert.deepEqual(base(avant,0),base(apres,0));assert(base(apres,0).epingles.includes(1));
    assert.deepEqual(base(avant,1).pos,base(apres,1).pos);assert.deepEqual(base(avant,1).faces,base(apres,1).faces);
    const cible=base(apres,1),c=cible.attributs.champs.find(c=>c.nom===apres.objets[1].couleurActive);
    assert.deepEqual([c.nom,c.mode,c.type],['Sortie','sommets','vecteur']);
    const bytes=lire(ply),separateur='end_header\n',entete=bytes.indexOf(separateur),p=entete+separateur.length;
    assert(entete>0);assert.match(bytes.toString('ascii',0,p),/format binary_little_endian 1.0/);
    assert.match(bytes.toString('ascii',0,p),/element vertex 9\n/);assert.match(bytes.toString('ascii',0,p),/element face 8\n/);
    assert.equal(bytes.length,p+27*9+13*8);
    for(let i=0;i<9;i++){
      const [x,y,z]=cible.pos.slice(3*i,3*i+3),u=y+1,v=-x;
      const attendu=[(u+15)/30,(v+15)/30,Number(mode==='coins'&&v>u)];
      attendu.forEach((v,k)=>proche(c.valeurs[3*i+k],v));
      const j=p+27*i;
      [x+5,y+32.5,z].forEach((v,k)=>proche(bytes.readDoubleLE(j+8*k),v));
      assert.deepEqual(Array.from(bytes.subarray(j+24,j+27)),attendu.map(octet));
    }
    for(let i=0;i<8;i++){
      const j=p+27*9+13*i;
      assert.equal(bytes[j],3);
      assert.deepEqual([1,5,9].map(k=>bytes.readInt32LE(j+k)),cible.faces.slice(3*i,3*i+3));
    }
  }
  console.log('Émail · 418 sommets, '+bilan.ecartMaxMm.toFixed(5)+' mm max. Transferts de sommets et coins, parent animé, réseau épinglé, PLY, refus et annulation vérifiés.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
