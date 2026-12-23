const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const lire=n=>fs.readFileSync(path.join(__dirname,'..',n));
const modules=['rendu','animation','modificateurs','uv','texture','scene','elements','attributs','commande','prevision','graphe','construction'];
const source=lire('portable/moteur.js').toString().replace('/*WASM*/',fs.readFileSync(process.env.GALBE_WASM||path.join(__dirname,'../dist/galbe.wasm')).toString('base64'))+
  '\n'+modules.map(m=>lire('studio/'+m+'.js')).join('\n');
const {construireScene,analyserGraphe,ecrireScene,lireScene}=vm.runInThisContext(
  '(()=>{'+source+'\nreturn {construireScene,analyserGraphe,ecrireScene,lireScene}})()');
const vide={galbeScene:1,actif:0,objets:[]},construire=(s,...etapes)=>construireScene(s,{action:'construire',etapes});
const graphe=(...noeuds)=>({action:'graphe',sortie:noeuds.at(-1).id,noeuds});
const points=[[0,0,0],[0,0,20],[0,0,40],[0,0,60]],profil=[[-2,-1],[2,-1],[2,1],[-2,1]];
const profilRail={id:'tube',type:'balayer',points,profil,pas:4,debut:.25,fin:.75};
const repeter={id:'copies',type:'repartir',entree:'tube',points,nombre:3};
const tr={id:'decale',type:'transformer',entree:'tube',delta:[1,2,3]};
const pres=(a,b)=>{assert.equal(a.length,b.length);a.forEach((v,i)=>assert(Math.abs(v-b[i])<1e-8,JSON.stringify([a,b])))};
const {triangles,sommets,instances}=analyserGraphe(graphe(profilRail,repeter));
assert.deepEqual([triangles,sommets,instances],[108,60,3]);
const defaut=analyserGraphe(graphe({id:'s',type:'balayer',points,profil})).ordre[0];
assert.deepEqual([defaut.pas,defaut.echelles,defaut.axe,defaut.torsion,defaut.debut,defaut.fin],[64,[1,1],[0,0,0],0,0,1]);
for(const [modif,message] of [
  [{points:points.slice(1)},/3k\+1/],[{points:[...points,points[0]]},/3k\+1/],[{points:[[1,2],...points.slice(1)]},/composantes/],
  [{points:[[1e7,0,0],...points.slice(1)]},/nombre/],[{profil:[...profil,[1,2,3]]},/composantes/],[{profil:profil.slice(0,2)},/profil/],
  [{pas:4097},/nombre/],[{pas:3.5},/nombre/],[{axe:[1,2]},/composantes/],[{torsion:-36001},/nombre/],
  [{echelles:[0,1]},/nombre/],[{fin:.25},/début/],[{debut:-1},/nombre/],[{inconnu:0},/champ inconnu/],
])assert.throws(()=>analyserGraphe(graphe({...profilRail,...modif})),message);
for(const modif of [{nombre:1},{nombre:65},{nombre:3.3},{profil},{axe:[0,1]}])
  assert.throws(()=>analyserGraphe(graphe(profilRail,{...repeter,...modif})),/Graphe invalide/);
assert.throws(()=>analyserGraphe(graphe({...profilRail,pas:4096},{...repeter,nombre:7})),/200 000 triangles/);

// La prévision accepte les paramètres dans tous les champs numériques des deux nœuds.
const param={type:'entier',min:0,max:64,defaut:3};
const resolu=analyserGraphe({...graphe({...profilRail,points:[[0,'$n',0],...points.slice(1)],profil:[['$n',-1],...profil.slice(1)],
  rgb:['$n',0,0],axe:['$n',0,0],pas:'$n',torsion:'$n',debut:'$a',fin:'$b',echelles:['$n','$n']},
  {...repeter,nombre:'$n',points:[['$n',0,0],...points.slice(1)],axe:[0,'$n',0],torsion:'$n',debut:'$a',fin:'$b'}),
  parametres:{n:param,a:{...param,defaut:0},b:{...param,defaut:1}}});
assert.equal(resolu.instances,3);assert.deepEqual(resolu.ordre[0].profil[0],[3,-1]);

const parametres={pas:{type:'entier',min:2,max:8,defaut:4}};
const g={...graphe({...profilRail,pas:'$pas'},tr,{...repeter,entree:'decale'}),parametres};
const brut=construire(vide,graphe(profilRail)).scene.objets[0].base;
const {scene,rapport}=construire(vide,g),r=rapport.etapes[0],base=scene.objets[0].base;
assert(scene.objets.every(o=>o.base===base));
assert.deepEqual([base.pos.length/3,base.faces.length/3],[20,36]);
assert.deepEqual(base.uv,brut.uv);assert.deepEqual(base.coutures,brut.coutures);
assert(base.uv.length===6*36&&base.coutures.includes(1));
pres([...base.pos.slice(0,3)],[brut.pos[0]+1,brut.pos[1]+2,brut.pos[2]+3]);
assert.equal(r.octets,20*24+36*39);
assert.deepEqual(r.rails.map(x=>[x.id,x.nombre]),[['tube',5],['copies',3]]);
pres(r.rails.map(x=>x.longueurMm),[60,60]);pres(r.rails.map(x=>x.pasMm),[7.5,30]);
const relu=lireScene(ecrireScene(scene)),regen={action:'regenerer',objet:1,valeurs:{pas:6}};
const renouvele=construire(relu,regen).scene;
const arrondi=lireScene(ecrireScene(scene));
arrondi.objets[1].r[1]+=2e-14;
assert.deepEqual(construire(arrondi,regen).scene,renouvele);
arrondi.objets[1].r[1]+=1e-7;
assert.throws(()=>construire(arrondi,regen),/modifiée/);
assert.deepEqual(renouvele.objets.map(o=>o.id),[1,2,3]);
assert.equal(renouvele.objets[0].base.faces.length/3,52);
for(const k of ['uv','coutures']){
  const b={...base,[k]:k==='uv'?base.uv.map(x=>x+.125):new Uint8Array(base.coutures.length)};
  const editee={...scene,objets:scene.objets.map((o,i)=>i===1?{...o,base:b}:o)};
  assert.throws(()=>construire(lireScene(ecrireScene(editee)),regen),/modifiée/);
}
const gCopies={...graphe(profilRail,{...repeter,nombre:'$n'}),parametres:{n:{type:'entier',min:2,max:4,defaut:3}}};
const habille=construire(vide,gCopies,{action:'texturer',objet:3,image:{largeur:1,hauteur:1,pixels:'AQID'}},
  {action:'regler',objet:3,damier:false}).scene;
const regenCopies=n=>({action:'regenerer',objet:1,valeurs:{n}});
const conserve=construire(habille,regenCopies(4)).scene.objets[2];
assert.equal(conserve.texture,habille.objets[2].texture);assert.equal(conserve.damier,false);
assert.throws(()=>construire(habille,regenCopies(2)),/personnalisée/);
const doubles=construire(vide,graphe(profilRail),graphe({...profilRail,id:'autre',rgb:[7,8,9]}),
  graphe({...profilRail,echelles:[1,2]}),graphe({...profilRail,fin:.9}),graphe({...profilRail,torsion:90}));
assert.deepEqual(doubles.rapport.etapes.map(e=>e.calculs),[1,0,1,1,1]);
assert.equal(doubles.scene.objets[0].base,doubles.scene.objets[1].base);

// Contrôle indépendant par rotations successives des trois vecteurs de base et des positions.
function rotation([x,y,z],r){
  const [a,b,c]=r.map(k=>k*Math.PI/180);
  [y,z]=[y*Math.cos(a)-z*Math.sin(a),y*Math.sin(a)+z*Math.cos(a)];
  [z,x]=[z*Math.cos(b)-x*Math.sin(b),z*Math.sin(b)+x*Math.cos(b)];
  return [x*Math.cos(c)-y*Math.sin(c),x*Math.sin(c)+y*Math.cos(c),z];
}
const axes=[[1,0,0],[0,1,0],[0,0,1]],cube={id:'cube',type:'primitive',forme:'cube'};
for(const signe of [-1,1]){
  const rail={...repeter,points:[0,20,40,60].map(x=>[signe*x,0,0]),axe:[0,0,-signe],entree:'cube',nombre:2};
  for(const angle of [0,37]){
    const ligne={id:'ligne',type:'lineaire',entree:'cube',pas:[2,3,7],nombre:2};
    const roue={id:'roue',type:'radial',entree:'ligne',angle,nombre:1};
    const dernier={id:'tour',type:'radial',entree:'copies',angle:23,nombre:2};
    const objets=construire(vide,graphe(cube,ligne,roue,{...rail,entree:'roue'},dernier)).scene.objets;
    assert(objets.every(o=>o.base===objets[0].base));
    for(let i=0;i<objets.length;i++){
      const exterieur=23+180*Math.floor(i/4),origine=[60*signe*(Math.floor(i/2)%2),0,0];
      const locale=v=>rotation(rotation(v,[0,0,angle]),[0,90*signe,0]);
      const p=locale(i%2?[2,3,7]:[0,0,0]).map((x,j)=>x+origine[j]);
      pres(objets[i].p,rotation(p,[0,0,exterieur]));
      for(const v of axes)pres(rotation(v,objets[i].r),rotation(locale(v),[0,0,exterieur]));
    }
  }
}
console.log('Rails du graphe OK, paramètres, budgets, cache, mesures, poses composées, partage et régénération des UV.');
