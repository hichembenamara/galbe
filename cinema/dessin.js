// Adaptateur pour le rendu hors ligne. Seules les sources du dépôt sont exécutées.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
const rec=Object.fromEntries('axe jonc vis coque paume plaque manchette pont rotule phalange pulpe orbe'.split(' ')
  .map(n=>[n,read('segments/'+n+'.galbe')]));
const wasm=fs.readFileSync(path.join(__dirname,'../dist/galbe.wasm')).toString('base64');
const sources=[read('../portable/moteur.js').replace('/*WASM*/',wasm),read('../studio/rendu.js'),
  read('peau.js'),read('collection.js'),read('scene.js')];
const stage=vm.runInThisContext('(()=>{'+sources.join('\n')+'\nreturn {collection,sequence,reglages,validerFilm}})()');
if(require.main===module){
  const [dir,projet]=process.argv.slice(2);
  const p=projet?stage.validerFilm(JSON.parse(fs.readFileSync(projet,'utf8'))):stage.reglages;
  const geometrie={...stage.collection(rec),...(p.objet?stage.collection({},p.objet):{})};
  for(const [n,b] of Object.entries(geometrie))fs.writeFileSync(path.join(dir,n+'.bin'),b);
  const temps=JSON.parse(fs.readFileSync(0,'utf8'));
  for(const t of temps){
    const frame=stage.sequence(t,p);
    for(const n in frame.lots)if(!geometrie[n])delete frame.lots[n];
    process.stdout.write(JSON.stringify(frame)+'\n');
  }
}else module.exports={...stage,rec};
