const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const lire=n=>fs.readFileSync(__dirname+'/../'+n);
const modules=['rendu','camera','animation','modificateurs','operations','sculpture','glb','uv','texture','scene',
  'elements','attributs','propagation','attributs-pile','biseau','boucles','glissement','pont','decoupe','depliage','commande','construction'];
const code=lire('portable/moteur.js').toString().replace('/*WASM*/',lire('dist/galbe.wasm').toString('base64'))+
  '\n'+modules.map(m=>lire('studio/'+m+'.js')).join('\n');
const {construireScene,commandeMaillage,ecrireScene,lireScene}=vm.runInThisContext(
  '(()=>{'+code+'\nreturn {construireScene,commandeMaillage,ecrireScene,lireScene}})()');
const vide={galbeScene:1,actif:0,objets:[]},cube={action:'ajouter',forme:'cube'};
const attribut=(nom,mode,indices,valeur=true)=>({action:'attribuer',objet:1,nom,mode,type:'selection',indices,valeur});
const faces=attribut('haut','faces',[2,3]),coins=attribut('joint','coins',[7]);
const ordre=(s,req)=>commandeMaillage(s,{objet:1,...req});
const prendre=(s,mode,selection)=>ordre(s,{action:'selectionner',mode,selection}).rapport;
const lireChamp=(s,mode,attribut)=>ordre(s,{action:'inspecter',mode,attribut}).rapport.elements;
function lot(s,...etapes){
  const avant=ecrireScene(s),q={action:'construire',etapes};
  const sim=construireScene(s,{...q,action:'simuler',operation:'construire'}),reel=construireScene(s,q);
  assert.equal(ecrireScene(s),avant);assert.equal(sim.scene,s);
  assert.deepEqual(sim.apercu,reel.scene);
  assert.deepEqual({...sim.rapport,action:'construire',applique:true},reel.rapport);
  assert.deepEqual(lireScene(ecrireScene(reel.scene)),reel.scene);
  return reel.scene;
}
const init=lot(vide,cube,{action:'projeterUV',objet:1,mode:'boite'},faces,coins,
  attribut('bord','aretes',[0,1]),attribut('fixes','sommets',[0,1,2,3]),
  {action:'attribuer',objet:1,mode:'sommets',nom:'poids',type:'nombre',indices:[5,4,7],valeurs:[1,.5,.25]},
  {action:'attribuer',objet:1,mode:'coins',nom:'vecteur',type:'vecteur',selection:'joint',valeur:[1,2,3]});
assert.equal(init.galbeScene,7);
assert.equal(commandeMaillage(init,{action:'inspecter'}).rapport.objets[0].attributs.length,6);
assert.deepEqual(lireChamp(init,'coins','vecteur')[7].valeur,[1,2,3]);
assert.equal(lireChamp(init,'coins','joint')[7].valeur,true);
const haut=prendre(init,'faces','haut');
assert.deepEqual(haut.indices,[2,3]);assert.equal(haut.ids.length,2);
const voisins={action:'selectionner',mode:'faces',type:'coplanaires',attendu:2};
assert.deepEqual(ordre(init,{...voisins,indices:[2]}),ordre(init,{...voisins,ids:[haut.ids[0]]}));
assert.throws(()=>ordre(init,{...voisins,ids:[haut.ids[0]],attendu:1}),/attendus/);
assert.deepEqual(prendre(init,'sommets','fixes').indices,[0,1,2,3]);
const geste={action:'transformerSelection',objet:1,mode:'faces',selection:'haut',poids:'poids',delta:[0,0,4]};
const modifie=lot(init,geste);
assert.deepEqual(lireChamp(modifie,'sommets','poids').map(s=>s.p[2]),[-15,-15,-15,-15,17,19,15,16]);
const deplace=ordre(init,{action:'deplacer',mode:'sommets',ids:prendre(init,'sommets','fixes').ids,delta:[0,0,-1]}).scene;
assert.equal(deplace.objets[0].base.pos[2],-16);
assert.deepEqual(prendre(deplace,'sommets','fixes'),prendre(init,'sommets','fixes'));
const inverse=lot(init,{action:'inverser',objet:1,ids:haut.ids});
assert.deepEqual(prendre(inverse,'coins','joint').indices,[8]);
assert.deepEqual(prendre(inverse,'coins','joint').ids,prendre(init,'coins','joint').ids);
assert.deepEqual(lireChamp(inverse,'coins','vecteur')[8].valeur,[1,2,3]);
const epingle=lot(init,{action:'epingler',objet:1,mode:'coins',selection:'joint',marquer:true});
const extrude=lot(epingle,{action:'extruder',objet:1,selection:'haut',distance:2,attendu:2});
lot(epingle,{action:'projeterUV',objet:1,mode:'boite',selection:'haut',attendu:2});
assert.throws(()=>lot(init,{action:'extruder',objet:1,selection:'haut',distance:2,attendu:3}),/Effectif/);
assert.equal(extrude.objets[0].base.epingles[7],1);
assert.deepEqual(prendre(extrude,'faces','haut'),haut);
assert.equal(lireChamp(extrude,'sommets','poids')[8].valeur,.5);
assert.equal(ordre(extrude,{action:'mesurer',ferme:true}).rapport.objets[0].volumeSigneMm3,28800);
const retire={action:'supprimerFaces',objet:1,selection:'haut'};
assert.throws(()=>lot(epingle,retire),/épingles/);
const sans=construireScene(init,{action:'construire',etapes:[retire]});
assert.equal(sans.rapport.etapes[0].attributs[0].retires,2);
assert.throws(()=>lot(sans.scene,{action:'extruder',objet:1,ids:haut.ids,distance:2}),/périmé/);
const encore=lot(sans.scene,{action:'extruder',objet:1,faces:[0,1],distance:1});
assert.throws(()=>ordre(encore,{action:'selectionner',mode:'faces',ids:haut.ids}),/périmé/);
const pile=[{type:'subdiviser',valeur:1,actif:true,axe:'z'}];
const divise=lot(init,{action:'regler',objet:1,pile},{action:'appliquerPile',objet:1});
assert.equal(prendre(divise,'faces','haut').selection,8);
assert.equal(prendre(divise,'aretes','bord').selection,4);
assert.throws(()=>ordre(divise,{action:'selectionner',mode:'faces',ids:haut.ids}),/périmé/);
const contours=lireScene(lire('examples/Topologie.galbescene').toString());
const anneaux=lot(contours,attribut('extremites','aretes',[1,24]));
const pont=ordre(anneaux,{action:'relier',mode:'aretes',selection:'extremites',segments:3});
assert.deepEqual(prendre(pont.scene,'aretes','extremites'),prendre(anneaux,'aretes','extremites'));
assert.equal(pont.rapport.ids.length,pont.rapport.indices.length);
assert.deepEqual(lireScene(ecrireScene(pont.scene)),pont.scene);

const sphere=lot(vide,{action:'ajouter',forme:'sphere',segments:24},
  {action:'attribuer',mode:'sommets',objet:1,nom:'gauche',type:'selection',zone:{min:[-20,-20,-20],max:[0,20,20]},valeur:true});
const sculpte=lot(sphere,{action:'sculpter',mode:'relief',origine:[4,0,40],direction:[0,0,-1],rayon:10,
  objet:1,force:.5,miroir:true,masque:'gauche'});
const avant=sphere.objets[0].base.pos,apres=sculpte.objets[0].base.pos;
assert.notDeepEqual(avant,apres);
for(const i of prendre(sphere,'sommets','gauche').indices)
  assert.deepEqual(avant.slice(3*i,3*i+3),apres.slice(3*i,3*i+3));
const copie=lot(init,{action:'dupliquer',objet:1},{...faces,objet:2,valeur:false});
assert.deepEqual(prendre(copie,'faces','haut'),haut);
assert.equal(copie.objets[1].base.attributs.champs[0].valeurs.reduce((a,b)=>a+b),0);
const reste=lot(init,{action:'retirerAttribut',objet:1,nom:'bord'});
assert.equal(reste.objets[0].base.attributs.champs.length,5);
const efface=lot(reste,{action:'effacerAttributs',objet:1});
assert.equal(efface.objets[0].base.attributs,undefined);
assert.equal(efface.objets[0].prochainElement,init.objets[0].base.attributs.prochain);
const repris=lot(lireScene(ecrireScene(efface)),{action:'supprimerFaces',objet:1,faces:[0]},faces);
assert.throws(()=>ordre(repris,{action:'selectionner',mode:'faces',ids:haut.ids}),/périmé/);
assert(prendre(repris,'faces','haut').ids.every(i=>i>=efface.objets[0].prochainElement));

const source=ecrireScene(init);
for(const etape of [{...faces,ids:haut.ids},{...faces,indices:[3,3]},{...faces,nom:' '},
  {...faces,mode:'sommets'},{...faces,type:'nombre',valeur:1},{...faces,valeur:1},{...faces,valeurs:[true,false]},
  {...faces,mode:'toto'},{...faces,indices:[13]},{...geste,ids:haut.ids},{...geste,poids:'fixes'},
  {...geste,echelle:[1,0,1]},{...geste,poids:'absent'},{...geste,attendu:3},{...geste,tous:true},
  {action:'extruder',objet:1,faces:[2,3],ids:haut.ids,distance:1},
  {action:'sculpter',objet:1,mode:'relief',origine:[0,0,50],direction:[0,0,-1],rayon:32,force:.2,masque:'joint'}]){
  assert.throws(()=>construireScene(init,{action:'construire',etapes:[geste,etape]}),Error,JSON.stringify(etape));
  assert.equal(ecrireScene(init),source);
}
const chanfrein=lot(init,{action:'biseauter',objet:1,mode:'aretes',indices:[5],largeur:1});
assert.equal(chanfrein.objets[0].base.pos.length/3,10);
assert.equal(prendre(chanfrein,'sommets','fixes').selection,4);
assert.equal(ecrireScene(init),source);
for(const q of [{action:'couper',indices:[5]},
  {action:'decouper',points:[[-20,2],[20,2]]}]){
  const req={...q,mode:'aretes'};
  assert.throws(()=>ordre(init,req),/correspondance/);
  assert.throws(()=>ordre(init,{...req,action:'simuler',operation:q.action}),/correspondance/);
  assert.equal(ecrireScene(init),source);
}
console.log('Attributs et ID V7 OK, simulation, édition, poids, masque, piles, pont, épingles et refus atomiques.');
