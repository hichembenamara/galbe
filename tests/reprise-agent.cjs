'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawn}=require('node:child_process');

if(process.platform!=='linux'){
  console.log('Reprise interruption CLI ignorée : test réservé à Linux.');
  process.exit(0);
}

const racine=path.resolve(__dirname,'..');
const agent=path.join(racine,'dist/galbe-agent.cjs');
const scene=path.join(racine,'examples/Depliage.galbescene');
const base=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-reprise-'));
const garde=12000;
const options={action:'serie',nom:'Interrompue',debut:0,images:12,fps:4,largeur:48,echantillons:1,vue:'iso'};

function lancer(dossier,requete){
  const fichier=path.join(dossier,'requete.json');
  fs.writeFileSync(fichier,JSON.stringify(requete));
  return spawn(process.execPath,[agent,scene,'--requete',fichier,'--dossier',dossier],
    {cwd:dossier,stdio:['ignore','pipe','pipe']});
}
function sortie(proc){
  return new Promise(resolve=>{
    let stdout='',stderr='';
    proc.stdout.setEncoding('utf8').on('data',v=>stdout+=v);
    proc.stderr.setEncoding('utf8').on('data',v=>stderr+=v);
    proc.on('close',(code,signal)=>resolve({code,signal,stdout,stderr}));
  });
}
function attendre(f){
  return new Promise((resolve,reject)=>{
    const limite=Date.now()+garde;
    const inspecter=()=>{
      if(fs.existsSync(f))return resolve();
      if(Date.now()>limite)return reject(Error('Délai dépassé avant le premier reçu.'));
      setTimeout(inspecter,10);
    };
    inspecter();
  });
}
function terminer(r){assert.equal(r.code,0,r.stderr);assert.equal(r.signal,null);return JSON.parse(r.stdout.trim())}

(async()=>{
  try{
    const interrompu=path.join(base,'interrompu'),continu=path.join(base,'continu');
    fs.mkdirSync(interrompu,{mode:0o700});fs.mkdirSync(continu,{mode:0o700});
    const enfant=lancer(interrompu,options),fin=sortie(enfant);
    const secours=setTimeout(()=>enfant.kill('SIGKILL'),garde);
    await attendre(path.join(interrompu,'Interrompue','.0001.sha256'));
    assert.equal(enfant.kill('SIGKILL'),true,'la série doit encore être active après son premier reçu');
    const tue=await fin;clearTimeout(secours);
    assert.equal(tue.signal,'SIGKILL');
    const repertoire=path.join(interrompu,'Interrompue');
    const image=path.join(repertoire,'image-0001.png');
    const avant=fs.readFileSync(image),stat=fs.statSync(image);
    const reprise=terminer(await sortie(lancer(interrompu,options)));
    assert.equal(reprise.complet,true);assert(reprise.nouvelles<options.images);
    assert.deepEqual(fs.readFileSync(image),avant);
    assert.equal(fs.statSync(image).ino,stat.ino);assert.equal(fs.statSync(image).mtimeMs,stat.mtimeMs);
    const rendu=terminer(await sortie(lancer(continu,options)));
    assert.equal(rendu.complet,true);assert.equal(rendu.nouvelles,options.images);
    for(let i=1;i<=options.images;i++){
      const nom='image-'+String(i).padStart(4,'0')+'.png';
      assert.deepEqual(fs.readFileSync(path.join(repertoire,nom)),fs.readFileSync(path.join(continu,'Interrompue',nom)),nom);
    }
    console.log('Interruption SIGKILL, reprise et identité des PNG vérifiées.');
  }finally{fs.rmSync(base,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
