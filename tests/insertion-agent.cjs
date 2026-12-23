'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'insertion-'));
const agent=path.resolve(__dirname,'../dist/galbe-agent.cjs');
const face={objet:1,mode:'faces'},epingle={action:'epingler',objet:1,mode:'coins',marquer:true};
const inserer={action:'inserer',...face,selection:'Fond',attendu:2,largeur:3,profondeur:-2};
const relire={action:'selectionner',...face,selection:'Fond'};
try{
  const requetes=[
    [0,{action:'construire',etapes:[{action:'ajouter',forme:'cube'},{action:'projeterUV',objet:1,mode:'boite'},
      {action:'attribuer',...face,nom:'Fond',type:'selection',indices:[2,3],valeur:true},{...epingle,indices:[0]}]}],
    [1,relire],[1,{...inserer,action:'simuler',operation:'inserer'}],[1,inserer],[2,relire],
    [2,{action:'selectionner',objet:1,mode:'coins',type:'epingles'}],[2,{...epingle,indices:[6]}],
    [3,inserer],[3,relire],[3,{action:'inserer',objet:1,mode:'aretes',indices:[2,3],largeur:1}],
    [3,{action:'aplatir',...face,selection:'Fond',normale:[0,0,1],centre:[0,0,12]}],
    [4,{action:'aplatir',...face,indices:[2,3],zone:{min:[0,0,0],max:[1,1,1]}}]];
  const input=requetes.map(([revision,requete],id)=>JSON.stringify({revision,requete,id})).join('\n')+'\n';
  const r=require('node:child_process').execFileSync(process.execPath,[agent,'--session','--dossier',dir],{input,encoding:'utf8'}).trim().split('\n').map(JSON.parse);
  for(const i of [0,1,2,3,4,5,6,8,10])assert(r[i].ok,JSON.stringify(r[i]));
  assert.deepEqual(r[2].rapport,{...r[3].rapport,action:'simuler',applique:false});
  assert.deepEqual(r[1].rapport.indices,[2,3]);
  assert.equal(r[3].rapport.trianglesAjoutes,8);
  assert.equal(r[3].rapport.sommetsAjoutes,4);
  for(const i of [3,4,8,10])assert.deepEqual(r[i].rapport.ids,r[1].rapport.ids);
  assert.equal(r[10].rapport.deplacementMaxMm,1);
  assert.deepEqual(r[5].rapport.indices,[0]);
  assert.match(r[7].erreur,/épingl/);
  assert.match(r[9].erreur,/faces/);
  for(const i of [7,9,11])assert(!r[i].ok&&r[i].revision===requetes[i][0]);
  console.log('Insertion JSONL, sélection nommée, identifiants, UV, épingles et refus atomiques OK.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
