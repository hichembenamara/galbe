const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=['rendu','camera','lumiere','animation','modificateurs','uv','depliage','scene','operations','elements','biseau','boucles','glissement','pont','decoupe','commande'].map(n=>
  fs.readFileSync(path.join(__dirname,'..','studio',n+'.js'),'utf8')).join('\n');
const {primitiveScene,objetScene,lireScene,ecrireScene,projeterUV,commandeMaillage}=vm.runInThisContext('(()=>{'+source+
  '\nreturn {primitiveScene,objetScene,lireScene,ecrireScene,projeterUV,commandeMaillage}})()');

const cube=objetScene(1,'Cube',projeterUV(primitiveScene('cube'),'boite'));
cube.cles=[{t:0,p:[0,0,0],r:[0,0,0],s:[1,1,1]},{t:4,p:[50,0,0],r:[0,90,0],s:[1,1,1]}];
const plan={...objetScene(7,'Plan',primitiveScene('plan')),parent:1};
const vue={az:0,el:.2,pan:[0,0],mid:[0,0,0],zoom:1,diam:60,t:2,soleil:30,largeur:960,fond:'studio'};
const json=ecrireScene({galbeScene:2,actif:7,vue,objets:[cube,plan]});
const scene=lireScene(json);
const cmd=req=>commandeMaillage(scene,req);

const liste=cmd({action:'inspecter'});
assert.equal(liste.scene,scene);
assert.deepEqual(liste.rapport,{action:'inspecter',actif:7,objets:[
  {id:1,nom:'Cube',sommets:8,aretes:18,triangles:12,bornes:{min:[-15,-15,-15],max:[15,15,15]}},
  {id:7,nom:'Plan',sommets:4,aretes:5,triangles:2,bornes:{min:[-15,-15,0],max:[15,15,0]}}]});

const page=cmd({action:'inspecter',objet:1,mode:'sommets',debut:6,limite:1}).rapport;
assert.deepEqual(page,{action:'inspecter',objet:1,mode:'sommets',total:8,debut:6,suite:7,elements:[{i:6,p:[15,15,15]}]});
const fin=cmd({action:'inspecter',objet:7,mode:'aretes',debut:3}).rapport;
assert.equal(fin.suite,null);assert.equal(fin.elements.length,2);
for(const e of cmd({action:'inspecter',objet:7,mode:'aretes'}).rapport.elements){
  assert(e.sommets[0]<e.sommets[1]);
  assert.deepEqual(e.a,Array.from(scene.objets[1].base.pos.slice(3*e.sommets[0],3*e.sommets[0]+3)));
}
assert.equal(cmd({action:'inspecter',objet:1,mode:'sommets',debut:8}).rapport.elements.length,0);

// Les quatre sommets du dessus par zone, bords inclus : même rapport en simulation et en déplacement.
const haut={objet:1,mode:'sommets',zone:{min:[-15,-15,15],max:[15,15,15]},delta:[0,0,5],attendu:4};
const essai=cmd({action:'simuler',...haut}),fait=cmd({action:'deplacer',...haut});
assert.equal(essai.scene,scene);assert.notEqual(fait.scene,scene);
assert.deepEqual(essai.apercu,fait.scene);
assert.deepEqual({...essai.rapport,action:0,applique:0},{...fait.rapport,action:0,applique:0});
assert.deepEqual(fait.rapport,{action:'deplacer',applique:true,objet:1,mode:'sommets',selection:4,sommets:4,
  points:[4,5,6,7].map(i=>({i,avant:Array.from(cube.base.pos.slice(3*i,3*i+3)),apres:[...cube.base.pos.slice(3*i,3*i+2),20]})),
  apercu:[4,5,6,7],delta:[0,0,5],avant:{min:[-15,-15,-15],max:[15,15,15]},apres:{min:[-15,-15,-15],max:[15,15,20]},verifie:[0,2]});
assert.equal(ecrireScene(scene),json);
const [c2,p2]=fait.scene.objets;
assert.equal(p2,scene.objets[1]);assert.equal(c2.base.faces,scene.objets[0].base.faces);
assert.equal(c2.base.uv,scene.objets[0].base.uv);assert.equal(c2.cles,scene.objets[0].cles);
assert.equal(fait.scene.actif,7);assert.equal(fait.scene.vue,scene.vue);
assert.deepEqual(Array.from(c2.base.pos.slice(12)),[-15,-15,20,15,-15,20,15,15,20,-15,15,20]);
assert.equal(ecrireScene(lireScene(ecrireScene(fait.scene))),ecrireScene(fait.scene));

// Arêtes : par indices, puis par zone où les deux extrémités doivent être dedans.
const triangles=cmd({action:'inspecter',objet:1,mode:'faces',debut:2,limite:1}).rapport;
assert.equal(triangles.suite,3);assert.equal(triangles.total,12);
assert.deepEqual(triangles.elements[0],{i:2,sommets:[4,5,6],centre:[5,-5,15],normale:[0,0,1],aireMm2:450});
const contour={action:'selectionner',objet:1,mode:'faces',indices:[2],type:'coplanaires'};
assert.deepEqual(cmd({...contour,angle:0,attendu:2}).rapport.indices,[2,3]);
assert.equal(cmd({...contour,type:'liees'}).rapport.indices.length,12);
assert.equal(cmd({...contour,type:'reduire'}).selection.length,0);
assert(cmd({...contour,type:'etendre'}).selection.length>2);
for(const champs of [{angle:null},{angle:91},{type:'bords'},{type:'vives'},{type:'liees',angle:2},{attendu:3},{indices:[12]}])
  assert.throws(()=>cmd({...contour,...champs}));
const aretes=cmd({action:'inspecter',objet:7,mode:'aretes'}).rapport.elements;
const diag=aretes.find(e=>e.a[0]!==e.b[0]&&e.a[1]!==e.b[1]);
const tire=cmd({action:'deplacer',objet:7,mode:'aretes',indices:[diag.i],delta:[0,0,3]});
assert.equal(tire.rapport.sommets,2);assert.deepEqual(tire.rapport.apres,{min:[-15,-15,0],max:[15,15,3]});
const bord=cmd({action:'simuler',objet:7,mode:'aretes',zone:{min:[-15,-15,0],max:[15,-15,0]},delta:[0,-2,0]}).rapport;
assert.equal(bord.selection,1);assert.equal(bord.sommets,2);assert.equal(bord.apres.min[1],-17);
assert.equal(cmd({action:'simuler',objet:1,mode:'aretes',zone:{min:[-15,-15,15],max:[15,15,15]},delta:[1,0,0]}).rapport.selection,5);
assert.deepEqual(cmd({action:'simuler',objet:1,mode:'sommets',indices:[7,0],delta:[-1,0,0]}).rapport.apercu,[0,7]);

const soudure={objet:1,mode:'sommets',indices:[0,1],attendu:2,soudure:'centre'};
const essaiSoudure=cmd({action:'simuler',...soudure}),faitSoudure=cmd({action:'souder',...soudure});
assert.equal(essaiSoudure.scene,scene);assert.notEqual(faitSoudure.scene,scene);
assert.deepEqual(essaiSoudure.selection,[0,1]);assert.equal(essaiSoudure.rapport.sommetsRetires,faitSoudure.rapport.sommetsRetires);
assert.equal(essaiSoudure.rapport.trianglesRetires,faitSoudure.rapport.trianglesRetires);
assert.equal(essaiSoudure.rapport.applique,false);assert.equal(faitSoudure.rapport.applique,true);
assert.equal(faitSoudure.rapport.soudure,'centre');assert(!('delta' in faitSoudure.rapport));assert(!('points' in faitSoudure.rapport));
const proche=cmd({action:'simuler',...soudure,soudure:'distance',distance:30});
assert.equal(proche.rapport.distance,30);
const parZone=cmd({action:'souder',objet:1,mode:'aretes',zone:{min:[-15,-15,-15],max:[15,-15,-15]},
  attendu:1,soudure:'distance',distance:30});
assert.equal(parZone.rapport.sommetsRetires,1);assert.equal(parZone.rapport.trianglesRetires,2);
assert.deepEqual(parZone.scene.objets[0].base,cmd({action:'souder',...soudure,soudure:'distance',distance:30}).scene.objets[0].base);

const aretesCube={objet:1,mode:'aretes'};
const catalogue=cmd({...aretesCube,action:'inspecter'}).rapport.elements;
assert.equal(catalogue.filter(e=>e.nature==='plane').length,6);
const vives=cmd({...aretesCube,action:'selectionner',type:'vives',attendu:12});
assert.equal(vives.scene,scene);assert.deepEqual(vives.selection,catalogue.filter(e=>e.nature==='vive').map(e=>e.i));
const biseau={...aretesCube,indices:[5],largeur:2,segments:3};
const coupe={...aretesCube,indices:[10],nombre:1,position:.25};
for(const [operation,opts,nf] of [['biseauter',biseau,12],['couper',coupe,8]]){
  const sim=cmd({...opts,operation,action:'simuler'}),resultat=cmd({...opts,action:operation});
  assert.equal(sim.scene,scene);assert.equal(sim.rapport.applique,false);
  assert.deepEqual(sim.apercu,resultat.scene);
  assert.deepEqual({...sim.rapport,action:operation,applique:true},resultat.rapport);
  assert.equal(resultat.rapport.trianglesAjoutes,nf);assert.equal(resultat.rapport.indices.length,4);
  assert.equal(resultat.rapport.ilotsAvant,6);assert.deepEqual(resultat.rapport.verifie,[0,2]);
  assert.equal(resultat.scene.objets[1],scene.objets[1]);assert.equal(resultat.scene.objets[0].cles,scene.objets[0].cles);
  assert.deepEqual(lireScene(ecrireScene(resultat.scene)),resultat.scene);
}
const anneau=cmd({...aretesCube,action:'selectionner',type:'anneau',indices:[10]}).rapport.indices;
assert.deepEqual(anneau,[10,12,13,15]);
const coupee=cmd({...coupe,action:'couper'});
assert.deepEqual(cmd({...coupe,action:'couper',indices:anneau}).scene,coupee.scene);
const boucle=commandeMaillage(coupee.scene,{...aretesCube,action:'selectionner',type:'boucle',indices:[coupee.rapport.indices[0]]});
assert.deepEqual(boucle.selection,coupee.rapport.indices);
const topologie=lireScene(fs.readFileSync(path.join(__dirname,'../examples/Topologie.galbescene'),'utf8'));
const bords=commandeMaillage(topologie,{...aretesCube,action:'selectionner',type:'bords',attendu:24}).selection;
const bordPlan=cmd({...aretesCube,objet:7,action:'selectionner',type:'bords',attendu:4}).selection;
assert.deepEqual(bordPlan,aretes.filter(e=>e.i!==diag.i).map(e=>e.i));
assert.throws(()=>cmd({...aretesCube,action:'selectionner',type:'bords'}),/vide/);
assert.throws(()=>cmd({...aretesCube,objet:7,action:'selectionner',type:'vives'}),/vide/);
assert.deepEqual(commandeMaillage(tire.scene,{...aretesCube,objet:7,action:'selectionner',type:'vives'}).selection,[diag.i]);
function geste(s,operation,options){
  const avant=ecrireScene(s),req={...aretesCube,...options};
  const sim=commandeMaillage(s,{...req,action:'simuler',operation});
  const resultat=commandeMaillage(s,{...req,action:operation});
  assert.equal(ecrireScene(s),avant);assert.equal(sim.scene,s);
  assert.deepEqual(sim.apercu,resultat.scene);
  assert.deepEqual({...sim.rapport,action:operation,applique:true},resultat.rapport);
  assert.deepEqual(lireScene(ecrireScene(resultat.scene)),resultat.scene);
  return resultat;
}
const pont=geste(topologie,'relier',{indices:[1,24],segments:3});
const initial=ecrireScene(topologie);
for(const action of [{action:'simuler',operation:'relier'},{action:'relier'}])
  assert.throws(()=>commandeMaillage(topologie,{...aretesCube,...action,indices:[1,24],segments:1,torsion:6}),/intersection/);
assert.equal(ecrireScene(topologie),initial);
assert.deepEqual(pont,geste(topologie,'relier',{indices:[24,1],segments:3}));
assert.deepEqual(pont.scene,geste(topologie,'relier',{indices:bords,segments:3,torsion:12}).scene);
assert.deepEqual(pont.rapport.bords.flat(),bords);
assert.equal(pont.rapport.ilotsApres,pont.rapport.ilotsAvant+1);
const ligne=commandeMaillage(pont.scene,{...aretesCube,action:'selectionner',type:'boucle',indices:[50]}).selection;
const glisse=geste(pont.scene,'glisser',{indices:ligne,facteur:-.26});
assert.equal(glisse.rapport.rails.length,12);assert.equal(glisse.rapport.trianglesAjoutes,0);
const points=[[-20,0],[0,6],[20,0]],libre=geste(glisse.scene,'decouper',{points,plan:'xz',traverser:true});
assert(libre.rapport.indices.length>2);assert.equal(libre.rapport.ilotsApres,glisse.rapport.ilotsApres);
assert.equal(geste(scene,'decouper',{points:[[-20,2],[20,2]]}).rapport.trianglesAjoutes,6);
const approche=[[-14.8,-14.5],[14.7,2]],prise=geste(scene,'decouper',{points:approche,accrochage:1});
assert.deepEqual(prise.rapport.points,[[-15,-15],[15,2]]);
assert.deepEqual(prise,geste(scene,'decouper',{points:prise.rapport.points}));
assert.deepEqual(geste(scene,'decouper',{points:approche,accrochage:0}),geste(scene,'decouper',{points:approche}));
const coutures=(s,type='coutures')=>commandeMaillage(s,{...aretesCube,action:'selectionner',type}).selection;
assert.deepEqual(coutures(scene),[]);
const limites=coutures(scene,'limitesUV');
assert.deepEqual(limites,vives.selection);
const marques=geste(scene,'coutures',{indices:limites,marquer:true,attendu:12});
assert.equal(marques.rapport.couturesApres,12);assert.equal(marques.rapport.ilotsApres,6);
assert.deepEqual(coutures(marques.scene),limites);
const tranche=geste(prise.scene,'coutures',{indices:prise.rapport.indices,marquer:true});
assert.equal(tranche.rapport.couturesAvant,0);assert.equal(tranche.rapport.couturesApres,1);
assert.equal(tranche.rapport.ilotsAvant,6);assert.equal(tranche.rapport.ilotsApres,7);
assert.equal(tranche.scene.objets[0].base.uv,prise.scene.objets[0].base.uv);
assert.deepEqual(coutures(tranche.scene),prise.rapport.indices);
assert.deepEqual(geste(tranche.scene,'coutures',{indices:tranche.rapport.indices,marquer:false}).scene,prise.scene);
const etatAvant=ecrireScene(scene),requeteDeplier={action:'deplier',objet:1,mode:'aretes',marge:0.01};
assert.throws(()=>cmd(requeteDeplier),/fermé/);
const simDeplier=commandeMaillage(marques.scene,{...requeteDeplier,action:'simuler',operation:'deplier'});
const deplie=commandeMaillage(marques.scene,requeteDeplier);
assert.equal(ecrireScene(scene),etatAvant);assert.equal(simDeplier.scene,marques.scene);
assert.deepEqual(simDeplier.apercu,deplie.scene);
assert.deepEqual({...simDeplier.rapport,action:'deplier',applique:true},deplie.rapport);
assert.deepEqual(deplie.rapport.indices,[]);assert.deepEqual(deplie.selection,[]);assert.equal(deplie.rapport.selection,0);
assert.equal(deplie.rapport.marge,0.01);assert.equal(deplie.rapport.sommetsAjoutes,0);
assert.equal(deplie.rapport.ilotsAvant,6);assert.equal(deplie.rapport.ilotsApres,6);
assert.equal(deplie.rapport.couturesAvant,12);assert.equal(deplie.rapport.couturesApres,12);
assert.deepEqual(deplie.rapport.verifie,[0,2]);
assert.equal(deplie.rapport.trianglesAjoutes,0);
assert(deplie.scene.objets[0].base.uv);assert(deplie.scene.objets[0].base.coutures);
assert.deepEqual(lireScene(ecrireScene(deplie.scene)),deplie.scene);
const ancienne={...scene,galbeScene:1,objets:scene.objets.map(o=>({...o,base:{pos:o.base.pos,faces:o.base.faces}}))};
const ancienneDeplie=commandeMaillage(ancienne,{action:'deplier',objet:7,mode:'aretes'});
assert.equal(ancienneDeplie.rapport.ilotsAvant,0);assert(ancienneDeplie.scene.objets[1].base.uv);
assert.equal(ancienneDeplie.scene.objets[1].damier,true);
assert.equal(ancienneDeplie.scene.galbeScene,2);assert.equal(ancienne.galbeScene,1);
assert.deepEqual(lireScene(ecrireScene(ancienneDeplie.scene)),ancienneDeplie.scene);
const coins=commandeMaillage(marques.scene,{action:'inspecter',objet:1,mode:'coins',limite:2}).rapport;
assert.deepEqual(coins.elements.map(x=>x.i),[0,1]);assert.deepEqual(coins.elements[0].uv,[marques.scene.objets[0].base.uv[0],marques.scene.objets[0].base.uv[1]]);
const epingleReq={objet:1,mode:'coins',indices:[0,1],marquer:true};
const simEpingle=commandeMaillage(marques.scene,{action:'simuler',operation:'epingler',...epingleReq});
const epingle=commandeMaillage(marques.scene,{action:'epingler',...epingleReq});
assert.equal(simEpingle.scene,marques.scene);assert.deepEqual(simEpingle.apercu,epingle.scene);
assert.deepEqual(epingle.rapport.indices,[0,1]);assert.equal(epingle.rapport.operation,'epingler');
assert.equal(epingle.rapport.epinglesAvant,0);assert.equal(epingle.rapport.epinglesApres,2);
const trouver={action:'selectionner',objet:1,mode:'coins',type:'epingles'};
assert.deepEqual(commandeMaillage(epingle.scene,{...trouver,attendu:2}).selection,[0,1]);
assert.deepEqual(commandeMaillage(marques.scene,trouver).selection,[]);
for(const modif of [{indices:[0]},{attendu:1},{mode:'aretes'},{type:'vives'},{action:'deplacer'}])
  assert.throws(()=>commandeMaillage(epingle.scene,{...trouver,...modif}));
assert.deepEqual(lireScene(ecrireScene(epingle.scene)),epingle.scene);
assert.equal(commandeMaillage(epingle.scene,{action:'epingler',...epingleReq,marquer:false}).rapport.epinglesApres,0);
assert.throws(()=>commandeMaillage(epingle.scene,{action:'biseauter',objet:1,mode:'aretes',indices:[0],largeur:1}),/perdre.*épingles/);
assert.throws(()=>commandeMaillage(marques.scene,{action:'epingler',...epingleReq,mode:'aretes'}),/mode coins/);
for(const req of [{...epingleReq,zone:{}},{...epingleReq,indices:[0,0]},{...epingleReq,marquer:1},{...epingleReq,indices:[999]}])
  assert.throws(()=>commandeMaillage(marques.scene,{action:'epingler',...req}),/zone|répété|Marquage|indices/);
const facesDeplie=commandeMaillage(marques.scene,{action:'deplier',objet:1,mode:'aretes',faces:[0,1]});
assert.deepEqual(facesDeplie.rapport.faces,[0,1]);
assert.deepEqual(facesDeplie.scene.objets[0].base.uv.slice(12),marques.scene.objets[0].base.uv.slice(12));
for(const faces of [null,[],[0,0],[-1],[1.5],[12]])assert.throws(()=>commandeMaillage(marques.scene,{action:'deplier',objet:1,mode:'aretes',faces}),/face/i);
for(const req of [
  {...requeteDeplier,mode:'sommets'},{...requeteDeplier,marge:-0.001},{...requeteDeplier,marge:0.1001},
  {...requeteDeplier,marge:null},{...requeteDeplier,marge:'0.01'},{...requeteDeplier,indices:[]},
  {action:'simuler',operation:'deplier',objet:1,mode:'aretes',zone:{min:[0,0,0],max:[1,1,1]}},
  {action:'simuler',operation:'deplier',objet:1,mode:'aretes',attendu:1}
])assert.throws(()=>commandeMaillage(marques.scene,req),/mode|marge|champ/i);
for(const req of [
  {action:'coutures',indices:[0],marquer:1},{action:'coutures',indices:[0],marquer:true,attendu:2},
  {action:'coutures',indices:[0],objet:7,marquer:true},{action:'coutures',indices:[1],marquer:true,mode:'sommets'},
  {action:'selectionner',type:'coutures',indices:[0]},{action:'selectionner',type:'limitesUV',objet:7},
  {action:'simuler',operation:'coutures',indices:[0]},{action:'decouper',points:approche,accrochage:null}
])assert.throws(()=>cmd({...aretesCube,...req}));
for(const req of [
  {action:'decouper',points,indices:[]},{action:'decouper',points,attendu:1},{action:'decouper',points,mode:'sommets'},
  {action:'glisser',indices:[5],facteur:0},{action:'glisser',indices:[5],facteur:1},{action:'glisser',indices:[5],points},
  {action:'relier',indices:[5,6],segments:null},{action:'selectionner',type:'bords',indices:[1]},
  {action:'simuler',operation:'decouper',points,zone:{}},{action:'simuler',operation:'relier',indices:[1,24],torsion:1e20}
])assert.throws(()=>commandeMaillage(topologie,{...aretesCube,...req}));
// Biseau sur les douze arêtes, puis deux coupes qui traversent aussi les arrondis.
const arrondi=cmd({...biseau,indices:vives.selection,action:'biseauter'}).scene;
const verticales=commandeMaillage(arrondi,{...aretesCube,action:'inspecter'}).rapport.elements;
const verticale=verticales.find(e=>e.nature==='vive'&&Math.abs(e.b[2]-e.a[2])>20);
const double=commandeMaillage(arrondi,{...aretesCube,action:'couper',indices:[verticale.i],nombre:2});
assert.equal(double.rapport.indices.length,32);assert.equal(double.scene.objets[0].base.faces.length,220*3);
const une=commandeMaillage(double.scene,{...aretesCube,action:'selectionner',type:'boucle',indices:double.rapport.indices.slice(0,1)});
assert.equal(une.selection.length,16);assert(une.selection.every(e=>double.rapport.indices.includes(e)));
assert.deepEqual(lireScene(ecrireScene(double.scene)),double.scene);
const exemple=lireScene(fs.readFileSync(path.join(__dirname,'../examples/Biseau-boucles.galbescene'),'utf8'));
const arrondiExemple=commandeMaillage(exemple,{...aretesCube,action:'biseauter',indices:vives.selection,largeur:5,segments:3});
assert.deepEqual(arrondiExemple.scene.objets[0].base,exemple.objets[1].base);
const etape=commandeMaillage(exemple,{...aretesCube,objet:2,action:'couper',indices:[12],nombre:2});
assert.deepEqual(etape.scene.objets[1].base,exemple.objets[2].base);
assert.equal(commandeMaillage(exemple,{...aretesCube,objet:3,action:'selectionner',indices:[13],type:'boucle'}).selection.length,16);
assert.equal(cmd({...aretesCube,action:'biseauter',zone:{min:[-15,-15,15],max:[15,-15,15]},largeur:2}).rapport.segments,1);
for(const test of [
  {...biseau,action:'simuler'}, {...biseau,action:'biseauter',segments:0},
  {...biseau,action:'biseauter',mode:'sommets'}, {...biseau,action:'biseauter',nombre:1},
  {...coupe,action:'couper',indices:[10,5]}, {...coupe,action:'couper',position:1}, {...coupe,action:'couper',nombre:2},
  {...aretesCube,action:'selectionner',type:'boucle',indices:[5,6]}, {...aretesCube,action:'selectionner',type:'vives',attendu:13},
  {...aretesCube,action:'selectionner',type:'anneau',indices:[7]}, {...aretesCube,action:'selectionner',type:'vives',indices:[]},
  {...biseau,action:'simuler',operation:'toString'}, {...biseau,action:'biseauter',operation:'couper'}
])assert.throws(()=>cmd(test));

const base={action:'simuler',objet:1,mode:'sommets',indices:[0],delta:[1,0,0]};
for(const [req,motif] of [
  [null,/objet/],[[],/objet/],[{},/action inconnue/],[{action:'eval'},/action inconnue/],
  [{action:'inspecter',code:'1'},/champ inconnu/],[{action:'inspecter',delta:[1,0,0]},/champ inconnu/],
  [{action:'inspecter',mode:'sommets'},/sans objet/],[{action:'inspecter',objet:1},/mode inconnu/],
  [{action:'inspecter',objet:'1',mode:'sommets'},/introuvable/],[{action:'inspecter',objet:9,mode:'sommets'},/introuvable/],
  [{action:'inspecter',objet:1,mode:'inconnu'},/mode inconnu/],[{action:'inspecter',objet:1,mode:'sommets',limite:257},/limite/],
  [{action:'inspecter',objet:1,mode:'sommets',debut:9},/debut/],[{action:'inspecter',objet:1,mode:'sommets',debut:.5},/debut/],
  [{...base,debut:0},/champ inconnu/],[{...base,delta:[1,0]},/delta/],[{...base,delta:[1,0,NaN]},/delta/],
  [{...base,soudure:'centre'},/champ inconnu/],[{...soudure,action:'souder',delta:[1,0,0]},/champ inconnu/],
  [{...soudure,action:'deplacer'},/champ inconnu/],[{...base,distance:0},/champ inconnu/],
  [{...soudure,action:'simuler',distance:1},/distance/i],[{...soudure,action:'simuler',soudure:'distance'},/distance/i],
  [{...soudure,action:'simuler',soudure:'distance',distance:1e6+1},/distance/i],[{...soudure,action:'simuler',soudure:'autre'},/soudure/],
  [{...base,delta:[0,0,0]},/delta/],[{...base,delta:'1,0,0'},/delta/],[{...base,indices:undefined},/indices ou zone/],
  [{...base,zone:{min:[0,0,0],max:[1,1,1]}},/indices ou zone/],[{...base,indices:[]},/vide/],
  [{...base,indices:[8]},/indices/],[{...base,indices:[-1]},/indices/],[{...base,indices:['0']},/indices/],
  [{...base,indices:[0,0]},/répété/],[{...base,indices:'0'},/indices/],[{...base,attendu:2},/1 sommets sélectionnés, 2 attendus/],
  [{...base,attendu:0},/attendu/],[{...base,attendu:'1'},/attendu/],
  [{...base,indices:undefined,zone:{min:[1,0,0],max:[0,1,1]}},/zone/],
  [{...base,indices:undefined,zone:{min:[0,0,0],max:[1,1,1],rayon:2}},/champ inconnu/],
  [{...base,indices:undefined,zone:{min:[-1,-1,-1],max:[1,1,1]}},/vide/],
  [{...base,action:'deplacer',delta:[30,0,0]},/aplati/],[{...base,action:'deplacer',delta:[2e6,0,0]},/éloigné/]])
  assert.throws(()=>cmd(req),motif,JSON.stringify(req));
assert.throws(()=>commandeMaillage({...scene,actif:99},{action:'inspecter'}),/Scène invalide/);
assert.equal(ecrireScene(scene),json);
console.log('Commande OK, inspection paginée, simulation, déplacement par indices et zones, refus.');
