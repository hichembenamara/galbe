// Deux profils de bride, dont le second est modifié par sa sélection persistante.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const moteur=process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs');
const rendu=process.env.GALBE_RENDU||path.join(path.dirname(moteur),'galbe-rendu.cjs');
const dossier=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-clapet-'));
const fichier=nom=>path.join(dossier,nom),lire=nom=>fs.readFileSync(fichier(nom));
const profil='@ tour 32 6 0 24 0 24 4 14 4 14 8 6 8 6 0';
function session(lines,args=[]){
  const r=spawnSync(process.execPath,[fichier('galbe-agent.cjs'),'--session',...args,'--dossier',dossier],{
    cwd:dossier,input:lines.map(x=>typeof x==='string'?x:JSON.stringify(x)).join('\n')+'\n',encoding:'utf8',timeout:120000
  });
  assert.equal(r.status,0,r.stderr||r.stdout);
  return r.stdout.trim().split(/\r?\n/).map(x=>JSON.parse(x));
}
function glbPositions(bytes){
  assert.equal(bytes.toString('latin1',0,4),'glTF');assert.equal(bytes.readUInt32LE(4),2);assert.equal(bytes.readUInt32LE(8),bytes.length);
  const n=bytes.readUInt32LE(12),g=JSON.parse(bytes.toString('utf8',20,20+n)),debut=28+n;
  const p=g.meshes[0].primitives[0].attributes.POSITION,a=g.accessors[p],v=g.bufferViews[a.bufferView];
  assert.equal(a.componentType,5126);assert.equal(a.type,'VEC3');
  return Array.from({length:a.count},(_,i)=>[0,1,2].map(k=>bytes.readFloatLE(debut+v.byteOffset+12*i+4*k)));
}
function scene(nom){return JSON.parse(lire(nom))}
function mesureFermee(r){
  const o=r.controles?.[0]?.objets?.[0];assert(o,JSON.stringify(r));
  assert.equal(o.bords,0);assert.equal(o.conflits,0);assert.equal(o.degeneres,0);assert(o.volumeSigneMm3>0);
  return o;
}
try{
  fs.copyFileSync(moteur,fichier('galbe-agent.cjs'));fs.copyFileSync(rendu,fichier('galbe-rendu.cjs'));
  const creation=JSON.parse(fs.readFileSync(path.join(__dirname,'../examples/Clapet.jsonl'),'utf8').split(/\r?\n/)[0]);

  // Géométrie Rattle et sortie GLB vérifiées à part de la modification.
  const base=session([
    {id:'base',revision:0,requete:{action:'construire',vue:creation.requete.vue,
      etapes:[{...creation.requete.etapes[0],recette:profil},...creation.requete.etapes.slice(1,3)]},
      controles:[{action:'mesurer',objet:1,ferme:true}]},
    {id:'scene',revision:1,requete:{action:'exporter',nom:'Base.galbescene'}},
    {id:'glb',revision:1,requete:{action:'exporter',nom:'Base.glb'}}
  ]);
  assert(base.every(r=>r.ok),JSON.stringify(base));
  const m=mesureFermee(base[0].rapport);
  assert.equal(m.triangles,384);assert.equal(m.sommets,192);
  const original=scene('Base.galbescene').objets[0].base;
  assert(original.uv?.length===original.faces.length*2,'projection UV boîte');
  const positions=glbPositions(lire('Base.glb'));
  assert(positions.length>=original.pos.length/3);
  assert(Math.abs(Math.max(...positions.map(p=>Math.hypot(p[0],p[2])))-.024)<1e-6,'rayon extérieur GLB');
  const lignes=fs.readFileSync(path.join(__dirname,'../examples/Clapet.jsonl'),'utf8').trim().split(/\r?\n/);
  const retours=session(lignes);
  const indisponible=retours.find(r=>!r.ok);
  assert(!indisponible,JSON.stringify(indisponible));
  assert.equal(retours.length,8);
  assert.equal(retours[0].revision,1);const avant=mesureFermee(retours[0].rapport);
  assert.equal(avant.triangles,1344);
  assert.equal(retours[1].revision,1);
  assert.equal(retours[2].revision,1);const sim=mesureFermee(retours[2].rapport);
  assert.equal(retours[3].revision,2);const apresMesure=mesureFermee(retours[3].rapport);
  assert(sim.volumeSigneMm3<avant.volumeSigneMm3);assert.equal(sim.volumeSigneMm3,apresMesure.volumeSigneMm3);
  const volumeRetire=24*Math.sin(Math.PI/24)*(7.5**2-6**2)*8;
  assert(Math.abs(avant.volumeSigneMm3-apresMesure.volumeSigneMm3-volumeRetire)<1e-8);
  assert.equal(apresMesure.triangles,avant.triangles);
  assert.equal(retours[4].revision,2);

  const avantScene=scene('Clapet-avant.galbescene').objets[0].base;
  const apresScene=scene('Clapet-apres.galbescene').objets[0].base;
  assert.deepEqual(apresScene.uv,avantScene.uv,'la transformation des sommets conserve les UV');
  assert.equal(apresScene.pos.length,avantScene.pos.length,'aucun sommet ajouté ou retiré');
  const {indices,ids}=retours[4].rapport;
  assert.equal(indices.length,96);assert.equal(ids.length,indices.length);assert.equal(new Set(ids).size,ids.length);
  const choisis=new Set(indices);
  for(let i=0;i<avantScene.pos.length/3;i++){
    const k=3*i,a=avantScene.pos,b=apresScene.pos,r=Math.hypot(b[k],b[k+1]);
    if(choisis.has(i))assert(Math.abs(r-7.5)<1e-8,'l’alésage passe de 6 à 7,5 mm');
    else for(let j=0;j<3;j++)assert.equal(b[k+j],a[k+j],'extérieur et reste du profil inchangés');
  }
  assert.deepEqual(apresScene.attributs,avantScene.attributs);
  assert.deepEqual(apresScene.attributs.champs.find(c=>c.nom==='revetement').valeurs.slice(0,2),[.2,.7]);

  const reprise=session([{id:'reprise',requete:{action:'selectionner',objet:1,mode:'sommets',selection:'alesage'}}],
    ['Clapet-apres.galbescene']);
  assert(reprise[0].ok,JSON.stringify(reprise));
  assert.deepEqual(reprise[0].rapport.indices,indices);assert.deepEqual(reprise[0].rapport.ids,ids);
  const finalGLB=glbPositions(lire('Clapet.glb'));
  assert(Math.abs(Math.max(...finalGLB.map(p=>Math.hypot(p[0],p[2])))-.024)<1e-6);
  assert(finalGLB.some(p=>Math.abs(Math.hypot(p[0],p[2])-.0075)<1e-6),'alésage modifié présent dans le GLB');
  const finalPng=lire('Clapet.png');assert.equal(finalPng.readUInt32BE(16),960);assert(finalPng.length>10000);
  console.log('Clapet session OK: simulation, application contrôlée, extérieur/UV, sélection stable au rechargement, GLB et PNG.');
}finally{fs.rmSync(dossier,{recursive:true,force:true})}
