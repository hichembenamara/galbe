'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const agent=path.resolve(process.env.GALBE_AGENT||__dirname+'/../dist/galbe-agent.cjs');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-ply-'));
const fichier=nom=>path.join(dir,nom),lire=nom=>fs.readFileSync(fichier(nom));
function lancer(args,input='',ok=true){
  const r=spawnSync(process.execPath,[agent,...args],{cwd:dir,input,encoding:'utf8',timeout:30000});
  assert.ifError(r.error);assert.equal(r.status,ok?0:1,r.stdout+r.stderr);
  return r.stdout.trim().split('\n').map(JSON.parse);
}
try{
  const ascii='ply\nformat ascii 1.0\nelement vertex 4\nproperty float x\nproperty float y\nproperty float z\n'+
    'property uchar red\nproperty uchar green\nproperty uchar blue\nelement face 1\n'+
    'property list uchar int vertex_indices\nend_header\n'+
    '-1 -1 0 255 0 0\n1 -1 0 0 255 0\n1 1 0 0 0 255\n-1 1 0 15 96 240\n4 0 1 2 3\n';
  fs.writeFileSync(fichier('mire.PLY'),ascii);
  lancer(['mire.PLY','--sortie','a.galbescene']);
  const a=JSON.parse(lire('a.galbescene'));
  assert.deepEqual([a.galbeScene,a.prochainObjet,a.objets[0].couleurActive],[15,2,'COLOR_0']);
  assert.deepEqual(a.bases[0].faces,[0,1,2,0,2,3]);
  const mod={action:'construire',etapes:[{action:'regler',objet:1,pile:[
    {type:'miroir',axe:'x',valeur:0,actif:true}]}]};
  const pose={action:'exporter',nom:'pose.ply',temps:1.5};
  const lignes=[[0,pose],[0,pose],[0,{...pose,nom:'../interdit.ply'}],[0,{...pose,nom:'invalide.ply',temps:11}],
    [0,mod],[1,{...pose,nom:'pile.ply'}],[1,{action:'annuler'}],[2,{...pose,nom:'bis.ply'}]];
  const r=lancer(['--session','mire.PLY','--dossier','.'],lignes.map(([revision,requete],id)=>
    JSON.stringify({id,revision,requete})).join('\n'));
  assert.deepEqual(r.map(x=>x.ok),[true,false,false,false,true,true,true,true],JSON.stringify(r));
  assert.deepEqual(r.map(x=>x.revision),[0,0,0,0,1,1,2,2]);
  assert.equal(r[0].rapport.format,'ply');assert.equal(r[0].rapport.temps,1.5);
  assert(r[0].rapport.nonExportes.includes('textures'));assert(!fs.existsSync(fichier('invalide.ply')));
  assert.deepEqual(lire('pose.ply'),lire('bis.ply'));
  lancer(['a.galbescene','--temps','1.5','--sortie','cli.ply']);
  assert.deepEqual(lire('pose.ply'),lire('cli.ply'));
  lancer(['pose.ply','--sortie','idem.ply']);
  assert.deepEqual(lire('pose.ply'),lire('idem.ply'));
  lancer(['pile.ply','--sortie','pile.galbescene']);
  const p=JSON.parse(lire('pile.galbescene')).bases[0];
  const valeurs=p.attributs.champs[0].valeurs;
  assert.equal(p.faces.length,12);assert.equal(valeurs.length,24);
  for(let i=0;i<8;i++){
    const [x,y]=p.pos.slice(3*i,3*i+2),j=a.bases[0].pos.findIndex((v,k,t)=>k%3===0&&v===(i<4?x:-x)&&t[k+1]===y);
    assert.deepEqual(valeurs.slice(3*i,3*i+3),a.bases[0].attributs.champs[0].valeurs.slice(j,j+3));
  }
  fs.writeFileSync(fichier('invalide.ply'),lire('pose.ply').subarray(0,-1));
  lancer(['invalide.ply','--sortie','invalide.glb'],'',false);
  assert(!fs.existsSync(fichier('invalide.glb')));
  console.log('PLY en session et CLI, V15, compteur, couleurs après miroir, temps et refus atomiques OK.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
