'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const {spawnSync}=require('node:child_process');
const agent=path.resolve(__dirname,'../dist/galbe-agent.cjs');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-chemins-'));
const fichier=nom=>path.join(dir,nom);
function lancer(args,input=''){
  const r=spawnSync(process.execPath,[agent,...args],{cwd:dir,input,encoding:'utf8',timeout:30000});
  assert.ifError(r.error);
  assert.equal(r.status,0,r.stderr||r.stdout);
  return r.stdout.trim().split('\n').map(l=>JSON.parse(l));
}
const lot=(...etapes)=>({action:'construire',etapes});
function construire(entree,sortie,...etapes){
  return lancer([entree,'--sortie',sortie],JSON.stringify(lot(...etapes)))[0].etapes;
}
function base(nom){
  const scene=JSON.parse(fs.readFileSync(fichier(nom)));
  return scene.bases?scene.bases[scene.objets[0].base]:scene.objets[0].base;
}
function valeurs(b,nom,mode,type){
  const c=b.attributs.champs.find(a=>a.nom===nom);
  assert(c,nom); assert.equal(c.mode,mode); assert.equal(c.type,type);
  return c.valeurs;
}
const champ=(nom,graine,options={})=>({action:'champ',objet:1,nom,source:{type:'chemin',...graine},plage:[0,10],...options});
const composante=(nom,face,attendu)=>({action:'selectionner',objet:1,nom,critere:'composante',face,attendu});
function proche(a,b){assert(Math.abs(a-b)<1e-8,`${a} au lieu de ${b}`)}
try{
  const points=[[0,0,0],[0,1,0],[4,0,0],[4,1,0],[4,0,1],[4,1,1],[0,0,1],[0,1,1],
    [0,0,2],[0,1,2],[1,0,2]];
  const faces=[[1,3,4],[1,4,2],[3,5,6],[3,6,4],[5,7,8],[5,8,6],[9,10,11]];
  fs.writeFileSync(fichier('bande.obj'),[...points.map(p=>'v '+p.join(' ')),...faces.map(f=>'f '+f.join(' '))].join('\n'));
  const masque=[1,.5,1,.75,.5,.5,1,1,.25,.5,1];
  const attribuer={action:'attribuer',objet:1,mode:'sommets'};
  construire('bande.obj','depart.galbescene',{...attribuer,type:'selection',nom:'Graine',indices:[0],valeur:true},
    {...attribuer,type:'nombre',nom:'Masque',tous:true,valeurs:masque});
  const depart=base('depart.galbescene'),id=depart.attributs.sommets[0];
  const graines=[{indices:[0]},{ids:[id]},{selection:'Graine'}];
  // Au dernier coin, la diagonale d’un panneau de 4 mm puis 5 mm de bords est le plus court chemin.
  const distances=[0,1,4,Math.sqrt(17),5,1+Math.sqrt(17),9,5+Math.sqrt(17)];
  const etapes=[...graines.map((g,i)=>champ('D'+i,{...g,attendu:1})),
    composante('Bande',3,6),composante('Ilot',6,1),
    champ('Inverse',graines[0],{plage:[9,0],profil:'lisse',amplitude:.125,masque:'Masque',
      selection:{nom:'Accessible',seuil:0},attendu:8})];
  const rapports=construire('depart.galbescene','fin.galbescene',...etapes);
  assert.deepEqual(construire('depart.galbescene','bis.galbescene',...etapes),rapports);
  assert.deepEqual(fs.readFileSync(fichier('bis.galbescene')),fs.readFileSync(fichier('fin.galbescene')));
  const fin=base('fin.galbescene');
  assert.deepEqual(fin.faces,depart.faces);
  for(const i of [0,1,2,5]){
    const {graines,accessibles,inaccessibles,distanceMaxMm}=rapports[i].chemin;
    assert.deepEqual([graines,accessibles,inaccessibles],[1,8,3]); proche(distanceMaxMm,distances[7]);
  }
  for(const nom of ['D0','D1','D2']){
    const poids=valeurs(fin,nom,'sommets','nombre');
    assert.equal(poids.length,11);
    poids.forEach((v,i)=>proche(v,(distances[i]??0)/10));
  }
  assert.deepEqual(valeurs(fin,'Bande','faces','selection'),[1,1,1,1,1,1,0]);
  assert.deepEqual(valeurs(fin,'Ilot','faces','selection'),[0,0,0,0,0,0,1]);
  assert.deepEqual(valeurs(fin,'Accessible','sommets','selection'),[1,1,1,1,1,1,1,1,0,0,0]);
  assert.deepEqual(valeurs(fin,'Masque','sommets','nombre'),masque);
  const inverse=valeurs(fin,'Inverse','sommets','nombre');
  assert.equal(inverse.length,11);
  inverse.forEach((v,i)=>{
    const t=Math.max(0,1-(distances[i]??9)/9);
    proche(v,masque[i]*t*t*(3-2*t));
    const delta=fin.pos.slice(3*i,3*i+3).map((x,k)=>x-depart.pos[3*i+k]);
    proche(Math.hypot(...delta),.125*v);
  });
  assert.deepEqual(fin.pos.slice(24),depart.pos.slice(24));
  const invalides=[[{indices:[]},/vide/i],[{indices:[0,0]},/répétée/i],[{indices:[11]},/hors limites/i],
    [{ids:[999]},/périmé/i],[{selection:'Masque'},/sélection nommée/i],[{indices:[0],ids:[id]},/seule source/i],
    [{indices:[0],attendu:2},/effectif/i]];
  const lignes=invalides.map(([g],id)=>({id,revision:0,requete:lot(composante('Avant',6,1),champ('Invalide',g))}));
  lignes.push({id:lignes.length,revision:0,requete:{action:'exporter',nom:'intact.galbescene'}});
  const reponses=lancer(['--session','depart.galbescene','--dossier','.'],lignes.map(q=>JSON.stringify(q)).join('\n')+'\n');
  assert.equal(reponses.length,lignes.length);
  invalides.forEach(([,motif],i)=>{
    const r=reponses[i]; assert.equal(r.ok,false); assert.equal(r.revision,0);
    assert.match(r.erreur,/Étape 2/); assert.match(r.erreur,motif);
  });
  assert.equal(reponses.at(-1).ok,true);
  assert.deepEqual(fs.readFileSync(fichier('intact.galbescene')),fs.readFileSync(fichier('depart.galbescene')));
  console.log('Chemins sur bande repliée, îlot inaccessible, composantes et refus atomiques vérifiés.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
