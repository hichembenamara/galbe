// Passer uniquement par le protocole de l'agent distribué.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const dossier=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'embleme-'));
const cli=process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs');
const fichier=nom=>path.join(dossier,nom+'.galbescene');
const exporter=nom=>({action:'exporter',nom:nom+'.galbescene'});
function session(lignes,source){
  const r=spawnSync(process.execPath,[cli,'--session',...(source?[fichier(source)]:[]),'--dossier',dossier],
    {input:lignes.map(([revision,requete],id)=>JSON.stringify({id,revision,requete})).join('\n')+'\n',encoding:'utf8',timeout:60000});
  assert.equal(r.status,0,r.stderr);
  const recu=r.stdout.trim().split('\n').map(l=>JSON.parse(l));
  assert.equal(recu.length,lignes.length);
  for(const [i,x] of recu.entries())assert.equal(x.ok,lignes[i][2]!==false,JSON.stringify(x).slice(0,320));
  return recu;
}
try{
  const modele=require('../examples/Embleme.json'),construction=(...etapes)=>({action:'construire',etapes});
  const peinture=modele.etapes.find(e=>e.cible?.canal==='couleur');
  const tracer={...peinture,creation:undefined,touches:[{centre:[.5,.5],rayon:.1,rgb:[255,0,0],force:1}],attendu:1};
  const r=session([[0,{...modele,action:'simuler',operation:'construire'}],[0,modele],
    [1,{action:'inspecter'}],[1,exporter('Embleme')],[1,construction({action:'activerUV',objet:1,nom:'Biais'},tracer),false],
    [1,exporter('Intact')],[1,construction({action:'dupliquer',objet:1},{...tracer,attendu:undefined})],
    [2,exporter('Copie')],[2,{action:'annuler'}],[3,exporter('Retour')]]);
  assert.deepEqual(r[0].rapport.etapes,r[1].rapport.etapes);
  assert.deepEqual(r[2].rapport.objets[0].cartesUV,['Biais','Face']);
  assert.match(r[4].erreur,/texels/);
  const octets=fs.readFileSync(fichier('Embleme'));
  for(const nom of ['Intact','Retour'])assert(octets.equals(fs.readFileSync(fichier(nom))));
  const {bases,textures}=JSON.parse(octets),base=bases[0],champ=nom=>base.attributs.champs.find(c=>c.nom===nom).valeurs;
  const masque=champ('masque'),face=champ('UV:Face');
  assert.equal(masque.filter(v=>v>0).length,60);
  assert(masque.some(v=>v===1)&&masque.some((v,i)=>v<1&&base.pos[3*i+2]>0));
  for(let i=0;i<masque.length;i++)if(masque[i]===1)assert.equal(base.pos[3*i+2],0);
  for(let i=0;i<base.faces.length;i++){
    assert.equal(base.uv[2*i],face[3*i]);assert.equal(base.uv[2*i+1],face[3*i+1]);
    assert.equal(base.coutures[i],face[3*i+2]);
  }
  const copie=JSON.parse(fs.readFileSync(fichier('Copie'))),carte=i=>copie.textures[copie.objets[i].texture].pixels;
  assert.equal(carte(5),textures[0].pixels);assert.notEqual(carte(0),carte(5));
  session([[0,construction({action:'activerUV',objet:1,nom:'Biais'},{action:'activerUV',objet:1,nom:'Face'})],
    [1,exporter('Recharge')]],'Embleme');
  assert(octets.equals(fs.readFileSync(fichier('Recharge'))));

  const main=require('../examples/Main.json');
  const [,,poids]=session([[0,main],[1,exporter('Main')],[1,construction({action:'peindre',objet:1,cible:{os:1},
    touches:[{centre:[0,31,9],rayon:13,durete:.7,force:.78}]})],[2,exporter('Peinte')]]);
  assert(poids.rapport.etapes[0].modifies>0);
  const squelette=nom=>JSON.parse(fs.readFileSync(fichier(nom))).objets[0].squelette;
  const avant=squelette('Main'),apres=squelette('Peinte');
  assert.equal(apres.os.length,21);
  assert.deepEqual(apres.indices,avant.indices);
  assert(apres.poids.some((v,i)=>v!==avant.poids[i]));
  for(let i=0;i<apres.poids.length;i+=4)
    assert(Math.abs(apres.poids.slice(i,i+4).reduce((a,b)=>a+b)-1)<1e-6);
  console.log('Peinture OK, Emblème, copie, simulation et annulation, UV, masque et 21 os.');
}finally{fs.rmSync(dossier,{recursive:true,force:true})}
