'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const agent=path.resolve(__dirname,'../dist/galbe-agent.cjs'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-grille-'));
const fichier=nom=>path.join(dir,nom+'.galbescene');
const exporter=nom=>({action:'exporter',nom:nom+'.galbescene'});
const lire=nom=>fs.readFileSync(fichier(nom));
const cible={objet:1,mode:'aretes'},grille={action:'remplirGrille',...cible,selection:'Contour',attendu:4};
function session(lignes,initial){
  const input=lignes.map(([revision,requete],id)=>JSON.stringify({id,revision,requete})).join('\n')+'\n';
  const args=[agent,'--session',...(initial?[fichier(initial)]:[]),'--dossier',dir];
  const sortie=require('node:child_process').execFileSync(process.execPath,args,{input,encoding:'utf8',timeout:30000});
  const retours=sortie.trim().split(/\r?\n/).map(JSON.parse);
  assert.equal(retours.length,lignes.length);
  for(const [i,r] of retours.entries()){
    const [revision,,attendu]=lignes[i],refus=attendu instanceof RegExp;
    assert.equal(r.id,i);assert.equal(r.ok,!refus,JSON.stringify(r));
    assert.equal(r.revision,refus?revision:attendu);
    if(refus)assert.match(r.erreur,attendu);
  }
  return retours;
}
try{
  const initial={action:'construire',etapes:[{action:'ajouter',forme:'cube'},
    {action:'supprimerFaces',objet:1,faces:[2,3]},
    {action:'selectionner',objet:1,nom:'Contour',critere:'bord',attendu:4}]};
  const lignes=[
    [0,initial,1],[1,exporter('avant'),1],
    [1,{...grille,action:'simuler',operation:'remplirGrille'},1],[1,exporter('simulation'),1],
    [1,{action:'remplirGrille',objet:1,mode:'sommets',indices:[4,5,6,7]},/mode aretes/],
    [1,{...grille,colonnes:0},/colonnes/i],
    [1,{...grille,colonnes:2},/colonnes/],
    [1,{...grille,decalage:4},/décalage/i],
    [1,{action:'remplirGrille',...cible,indices:[7,11,14]},/boucle/],
    [1,{...grille,attendu:3},/effectif|attendu/i],
    [1,{...grille,optionInconnue:true},/inconnu/i],
    [1,exporter('refus'),1],
    [1,grille,2],[2,{action:'inspecter',...cible,attribut:'Contour'},2],
    [2,exporter('apres'),2],[2,{action:'annuler'},3],[3,exporter('annule'),3],
    [3,{action:'retablir'},4],[4,exporter('retabli'),4]
  ];
  const r=session(lignes),bilan=r[12].rapport,
    simulation=r[2].rapport,contour=r[13].rapport;
  assert.deepEqual(simulation,{...bilan,action:'simuler',applique:false});
  assert.deepEqual([bilan.colonnes,bilan.lignes,bilan.decalage,bilan.bordsAvant,bilan.bordsApres,
    bilan.sommetsAjoutes,bilan.trianglesAjoutes],[1,1,0,4,0,0,2]);
  assert.deepEqual(bilan.indices,[16,14,11,7]);
  assert.deepEqual(bilan.ids,bilan.indices.map(i=>contour.elements[i].id));
  assert.deepEqual(contour.elements.filter(e=>e.valeur).map(e=>e.i),[7,11,14,16]);
  assert(contour.elements.every(e=>e.nature!=='bord'));
  for(const nom of ['simulation','refus','annule'])assert.deepEqual(lire(nom),lire('avant'));
  assert.deepEqual(lire('retabli'),lire('apres'));
  const [reprise]=session([[0,{action:'remplirGrille',...cible,ids:bilan.ids,decalage:-1},1]],'annule');
  assert.deepEqual(reprise.rapport.ids,[bilan.ids[3],...bilan.ids.slice(0,3)]);
  session([[0,{action:'construire',etapes:[{action:'ajouter',forme:'plan'}]},1],
    [1,{action:'remplirGrille',...cible,indices:[0,1,3,4],decalage:1},/volume nul/]]);
  // La pointe du fond traverse le futur couvercle, sans toucher les parois.
  session([[0,{action:'construire',etapes:[{action:'fabriquer',recette:'@ grille 3 3 12 12'},
    {action:'selectionner',objet:1,nom:'Socle',critere:'bord'},
    {action:'extruderBord',...cible,selection:'Socle',attendu:8,delta:[0,0,-2]},
    {action:'deplacer',objet:1,mode:'sommets',indices:[4],delta:[0,0,-4]},
    {action:'selectionner',objet:1,nom:'Contour',critere:'bord'}]},1],
    [1,exporter('pointe'),1],[1,{...grille,attendu:8},/auto-intersection/],[1,exporter('intact'),1]]);
  assert.deepEqual(lire('intact'),lire('pointe'));
  console.log('Grille de contour JSONL : simulation, quatre arêtes, fermeture, identifiants, historique et refus atomiques vérifiés.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
