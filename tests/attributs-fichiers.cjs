const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const m of ['rendu','animation','modificateurs','uv','texture','elements','attributs','scene'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+m+'.js','utf8'),{filename:m+'.js'});

const plan=projeterUV(primitiveScene('plan'),'xy');
let base=epinglerUV(plan,[0],true);
for(const q of [
  {mode:'coins',nom:'bord',type:'selection',indices:[0,5],valeur:true},
  {mode:'coins',nom:'usure',type:'nombre',indices:[0,3],valeurs:[-.125,.5]},
  {mode:'sommets',nom:'direction',type:'vecteur',indices:[1,3],valeurs:[[1,2,-3],[-.25,0,.25]]}
])base=modifierAttribut(base,{action:'attribuer',...q});
// Deux coins sur le même sommet ont des valeurs indépendantes. Les IDs peuvent présenter des trous.
assert.equal(base.faces[0],base.faces[3]);
base.attributs.coins[0]=42;base.attributs.prochain=50;
const couleur={largeur:1,hauteur:1,pixels:Uint8Array.of(12,23,34)};
const normale={largeur:1,hauteur:1,pixels:Uint8Array.of(128,128,255)};
const premier={...objetScene(1,'Plan marqué',base),texture:couleur,carteNormale:normale};
const second={...objetScene(2,'Plan témoin',plan),texture:couleur};
const scene={galbeScene:versionScene([premier,second]),actif:2,objets:[premier,second]};
const texte=ecrireScene(scene),fichier=JSON.parse(texte),retour=lireScene(texte);
assert.equal(fichier.galbeScene,7);
assert.equal(fichier.textures.length,2);
assert.equal(fichier.objets[0].texture,fichier.objets[1].texture);
assert.notEqual(fichier.objets[0].texture,fichier.objets[0].carteNormale);
assert.deepEqual(fichier.objets[0].base.attributs.champs.map(c=>c.valeurs),[
  [1,0,0,0,0,1],[-.125,0,0,.5,0,0],[0,0,0,1,2,-3,0,0,0,-.25,0,.25]
]);
assert.equal(retour.objets[0].texture,retour.objets[1].texture);
assert.deepEqual(retour,scene); // Vérifie aussi les classes des tableaux réhydratés.
assert.equal(ecrireScene(retour),texte);
assert.deepEqual(indicesAttributs(retour.objets[0].base,'coins',{ids:[42,6]}),[0,5]);
assert.deepEqual(indicesAttributs(retour.objets[0].base,'coins',{selection:'bord'}),[0,5]);

const sansImages={galbeScene:7,actif:1,objets:[objetScene(1,'Nu',base)]};
const nu=ecrireScene(sansImages);
assert.equal(Object.hasOwn(JSON.parse(nu),'textures'),false);
assert.deepEqual(lireScene(nu),sansImages);
for(const corrompre of [m=>m.pos[0]=NaN,m=>m.faces[0]=420,m=>m.uv[0]=Infinity,m=>m.coutures[2]=2]){
  const copie=structuredClone(sansImages);
  corrompre(copie.objets[0].base);
  assert.throws(()=>ecrireScene(copie),/invalide/);
}
const ancienne={...scene,galbeScene:6,objets:[{...premier,base:plan},second]};
assert.deepEqual(lireScene(ecrireScene(ancienne)),ancienne);

function rejeter(modifier,message){
  const copie=JSON.parse(texte);
  modifier(copie.objets[0].base.attributs,copie);
  assert.throws(()=>lireScene(JSON.stringify(copie)),message);
}
for(const mode of ['sommets','aretes','faces','coins']){
  rejeter(a=>a[mode][0]=a[mode][1],mode+' : ID dupliqué');
  rejeter(a=>a[mode].pop(),mode+' : mauvaise longueur');
}
for(const invalide of [0,-1,.5,'1',null,50,1e9+1])rejeter(a=>a.coins[0]=invalide,'ID invalide');
for(const invalide of [1,42,42.5,'51',1e9+1])rejeter(a=>a.prochain=invalide,'compteur invalide');
for(const nom of ['', ' bord','bord\n','a'.repeat(65),false,'direction'])rejeter(a=>a.champs[0].nom=nom,'nom invalide');
for(const modifier of [
  a=>delete a.champs,a=>a.inconnu=true,a=>a.champs[0].inconnu=0,
  a=>a.faces={0:1,1:2,length:2},a=>a.champs[1].valeurs={length:6},
  a=>a.champs[0].mode='sommet',a=>a.champs[2].type='couleur',
  a=>a.champs[0].valeurs.push(0),a=>a.champs[1].valeurs.pop(),a=>a.champs[2].valeurs.pop(),
  a=>a.champs[2].valeurs=Array(4).fill([0,0,0]),a=>a.champs[0].valeurs[0]=true,
  a=>a.champs[0].valeurs[1]=2,a=>a.champs[1].valeurs[1]=null,
  a=>a.champs[2].valeurs[0]='1',a=>a.champs[2].valeurs[0]=-1e9-1,
  a=>a.champs=Array.from({length:33},(_,i)=>({...a.champs[0],nom:'c'+i}))
])rejeter(modifier,String(modifier));
rejeter((a,s)=>s.galbeScene=6,'version trop ancienne');
rejeter((a,s)=>delete s.objets[0].base.attributs,'V7 sans attributs');
rejeter((a,s)=>delete s.textures,'table de textures absente');
rejeter((a,s)=>s.objets[0].carteNormale='1','référence de normale mal typée');

for(const modifier of [
  a=>a.sommets=Array.from(a.sommets),a=>a.champs[0].valeurs=new Float64Array(6),
  a=>a.champs[1].valeurs=new Float32Array(6),a=>a.champs[2].valeurs[0]=Infinity,
  a=>a.aretes.fill(1),a=>a.champs[0].valeurs[0]=2
]){
  const copie=structuredClone(scene);
  modifier(copie.objets[0].base.attributs);
  assert.throws(()=>ecrireScene(copie),/attribut/i,String(modifier));
}

// 32 champs vectoriels sur les 12 288 coins occupent exactement 9 Mio par jeu de valeurs.
const tore=primitiveScene('tore',64),identifiants=creerAttributs(tore);
function etat(){
  const champs=Array.from({length:32},(_,i)=>({nom:'v'+i,mode:'coins',type:'vecteur',
    valeurs:new Float64Array(3*tore.faces.length)}));
  const o=objetScene(1,'Tore',{...tore,attributs:{...identifiants,champs}});
  return {galbeScene:7,actif:1,objets:[o]};
}
const lourd=etat(),h=historiqueScene(lourd);
assert.equal(lourd.objets[0].base.attributs.champs[0].valeurs.byteLength*32,9*1024*1024);
assert.throws(()=>ecrireScene({...lourd,objets:[...lourd.objets,{...etat().objets[0],id:2}]}),/16 Mio/);
for(let i=0;i<8;i++)h.changer({...lourd});
for(let i=0;i<8;i++){assert(h.peutAnnuler,'champs partagés comptés plusieurs fois');h.annuler()}
assert.equal(h.scene,lourd);
for(let i=0;i<8;i++)h.changer(etat());
let n=0;
while(h.peutAnnuler){h.annuler();n++}
assert.equal(n,6,'sept jeux de valeurs tiennent dans 64 Mio');
console.log('Scène V7 OK, textures partagées, IDs, attributs typés, fichiers invalides et budgets.');
