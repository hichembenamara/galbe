'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const agent=path.resolve(process.env.GALBE_AGENT||path.join(__dirname,'../dist/galbe-agent.cjs'));
const rendu=path.resolve(process.env.GALBE_RENDU||path.join(path.dirname(agent),'galbe-rendu.cjs'));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-pile-'));
const lire=nom=>fs.readFileSync(path.join(dir,nom));
const construire=(...etapes)=>({action:'construire',etapes});
const exporter=nom=>({action:'exporter',nom});
const regler=pile=>({action:'regler',objet:1,pile});
const cc={type:'catmullClark',valeur:1,actif:true,axe:'z',attendu:1};
const coque={type:'solidifier',valeur:2,actif:true,axe:'z',decalage:0};
const pile=[cc,coque], suspendue=pile.map(m=>({...m,actif:false}));
const plan={action:'ajouter',forme:'plan',nom:'Plaque'};
const uv={action:'projeterUV',objet:1,mode:'xy'};
const attribut={action:'attribuer',objet:1,mode:'sommets',nom:'marque',type:'selection',indices:[0],valeur:true};

function session(lignes,scene) {
  const input=lignes.map(([revision,requete],id)=>JSON.stringify({id,revision,requete})).join('\n')+'\n';
  const sortie=execFileSync(process.execPath,[agent,'--session',...(scene?[scene]:[]),'--dossier','.'],
    {cwd:dir,input,encoding:'utf8',timeout:30000});
  const reponses=sortie.trim().split('\n').map(JSON.parse);
  assert.equal(reponses.length,lignes.length);
  for(const [id,[revision,,attendu]] of lignes.entries()){
    const r=reponses[id];
    assert.equal(r.id,id);
    assert.equal(r.ok,attendu!==false,r.erreur||JSON.stringify(lignes[id][1]));
    assert.equal(r.revision,attendu===false?revision:attendu);
  }
  return reponses;
}
function verifierGLB(nom,triangles) {
  const b=lire(nom);
  assert.equal(b.toString('ascii',0,4),'glTF');
  const g=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12))),p=g.meshes[0].primitives[0];
  assert.equal(g.accessors[p.indices].count,3*triangles);
  const position=g.accessors[p.attributes.POSITION],texture=g.accessors[p.attributes.TEXCOORD_0];
  assert.equal(texture.type,'VEC2');
  assert.equal(texture.count,position.count);
}
function image(nom) {
  execFileSync(process.execPath,[rendu,nom+'.galbescene','--sortie',nom+'.png','--largeur','64',
    '--vue','iso','--echantillons','1'],{cwd:dir,timeout:30000});
  const png=lire(nom+'.png');
  assert.equal(png.readUInt32BE(16),64);
  return png;
}
try{
  session([[0,construire(plan,uv,regler(pile)),1],[1,exporter('pile.galbescene'),1]]);
  const scene=JSON.parse(lire('pile.galbescene')),o=scene.objets[0];
  assert.equal(scene.galbeScene,18);
  assert.deepEqual(o.pile,pile);
  const base=scene.bases[o.base];
  assert.equal(base.faces.length,6);
  assert.equal(base.uv.length,12);

  session([
    [0,exporter('en-service.glb'),0],
    [0,construire(regler([{...cc,decalage:0}])),false],
    [0,construire(regler([{...coque,plis:[]}])),false],
    [0,construire(regler([{...coque,decalage:2}])),false],
    [0,construire(regler([coque,cc])),false],
    [0,exporter('intact.galbescene'),0],
    [0,construire(regler(suspendue)),1],[1,exporter('suspendue.glb'),1],
    [1,exporter('suspendue.galbescene'),1],
    [1,construire(regler(pile)),2],[2,exporter('reactivee.glb'),2],
    [2,construire({action:'appliquerPile',objet:1}),3],
    [3,exporter('appliquee.glb'),3],[3,exporter('appliquee.galbescene'),3]
  ],'pile.galbescene');
  assert.deepEqual(JSON.parse(lire('intact.galbescene')),scene);
  verifierGLB('en-service.glb',32);
  verifierGLB('suspendue.glb',2);
  assert.deepEqual(lire('en-service.glb'),lire('reactivee.glb'));
  assert.deepEqual(lire('en-service.glb'),lire('appliquee.glb'));
  const appliquee=JSON.parse(lire('appliquee.galbescene')),piece=appliquee.objets[0];
  assert.deepEqual(piece.pile,[]);
  const realisee=appliquee.bases?appliquee.bases[piece.base]:piece.base;
  assert.equal(realisee.faces.length,96);
  assert.equal(realisee.uv.length,192);
  const actif=image('pile');
  assert.deepEqual(image('appliquee'),actif);
  assert.notDeepEqual(image('suspendue'),actif);
  const [,exportV7]=session([[0,construire(plan,uv,attribut),1],[1,exporter('attributs.galbescene'),1]]);
  assert(exportV7.ok);
  assert.equal(JSON.parse(lire('attributs.galbescene')).galbeScene,7);
  session([[0,construire(regler([{...cc,attendu:2}])),false],
    [0,exporter('attributs-intacts.galbescene'),0],[0,construire(regler(pile)),1],
    [1,exporter('selection.glb'),1],[1,construire({action:'appliquerPile',objet:1}),2],
    [2,exporter('selection.galbescene'),2],[2,exporter('selection-appliquee.glb'),2]],'attributs.galbescene');
  assert.deepEqual(lire('selection.glb'),lire('selection-appliquee.glb'));
  const selection=JSON.parse(lire('selection.galbescene')),plaque=selection.objets[0];
  const champs=(selection.bases?selection.bases[plaque.base]:plaque.base).attributs.champs;
  const marque=champs.find(c=>c.nom==='marque').valeurs;
  assert.equal(marque.length,18);
  assert.deepEqual(marque.flatMap((v,i)=>v?[i]:[]),[0,9]);
  assert.deepEqual(lire('attributs.galbescene'),lire('attributs-intacts.galbescene'));
  const carte={action:'memoriserUV',objet:1,nom:'Repere'};
  for(const mode of ['sommets','coins']){
    const couleur={action:'colorer',objet:1,nom:'Bleu',mode,rgb:[0,80,224]};
    session([[0,construire(plan,uv,carte,couleur,regler(pile)),1],[1,exporter(mode+'.glb'),1],
      [1,exporter(mode+'.galbescene'),1],[1,construire({action:'appliquerPile',objet:1}),2],
      [2,exporter(mode+'-fixe.glb'),2],[2,exporter(mode+'-fixe.galbescene'),2]]);
    assert.deepEqual(lire(mode+'.glb'),lire(mode+'-fixe.glb'));
    const bytes=lire(mode+'.glb'),g=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
    assert.equal(g.accessors[g.meshes[0].primitives[0].attributes.COLOR_0].type,'VEC3');
    const teinte=image(mode);
    assert.deepEqual(teinte,image(mode+'-fixe'));assert.notDeepEqual(teinte,actif);
    const s=JSON.parse(lire(mode+'-fixe.galbescene')),b=s.bases[s.objets[0].base];
    const copie=b.attributs.champs.find(c=>c.nom==='UV:Repere').valeurs;
    b.coutures.forEach((v,i)=>assert.deepEqual(copie.slice(3*i,3*i+3),[b.uv[2*i],b.uv[2*i+1],v]));
  }
  console.log('Pile V18 avec UV, suspension, réactivation, application, GLB et PNG identiques, refus atomiques et attributs V7 vérifiés.');
}finally{
  fs.rmSync(dir,{recursive:true,force:true});
}
