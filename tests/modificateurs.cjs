const assert=require('node:assert/strict');
const vm=require('node:vm');
const source="'use strict';\n"+require('node:fs').readFileSync(__dirname+'/../studio/modificateurs.js','utf8');

// Le module n'ajoute que la fonction du contrat.
const globaux={};
vm.runInNewContext(source,globaux);
assert.deepEqual(Object.keys(globaux),['appliquerPile']);

// Les tableaux typés du module sont espionnés : un refus doit tomber avant toute allocation.
const alloue=[];
const espion=Base=>class extends Base { constructor(...a){ alloue.push(typeof a[0]==='number' ? a[0] : a[0].length ?? 0); super(...a); } };
const appliquerPile=vm.runInNewContext(source+'\nappliquerPile',
  {Float64Array:espion(Float64Array), Uint32Array:espion(Uint32Array)});

// Pavé fermé, normales sortantes, coin en o.
const pave=(x,y,z,o=[0,0,0])=>({
  pos:Float64Array.from({length:24},(_,i)=>o[i%3]+[x,y,z][i%3]*((i/3|0)>>i%3&1)),
  faces:Uint32Array.from([0,2,3,0,3,1,4,5,7,4,7,6,0,1,5,0,5,4,2,7,3,2,6,7,0,4,6,0,6,2,1,3,7,1,7,5])});
const m=(type,valeur,axe='z',actif=true)=>({type,actif,axe,valeur});
const volume=({pos,faces})=>{
  let v=0;
  for(let i=0;i<faces.length;i+=3){
    const [a,b,c]=[0,1,2].map(k=>[0,1,2].map(j=>pos[3*faces[i+k]+j]));
    v+=a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]);
  }
  return v/6;
};
// Chaque arête orientée a son opposée, une seule fois : surface fermée et orientée. Rend V-E+F.
const fermee=({pos,faces})=>{
  const aretes=new Set();
  for(let i=0;i<faces.length;i+=3) for(let k=0;k<3;k++){
    const a=faces[i+k], b=faces[i+(k+1)%3];
    assert(a<pos.length/3 && a!==b);
    assert(!aretes.has(a+'>'+b));
    aretes.add(a+'>'+b);
  }
  for(const cle of aretes) assert(aretes.has(cle.split('>').reverse().join('>')));
  return pos.length/3-aretes.size/2+faces.length/3;
};
const bornes=({pos},k)=>{
  let min=Infinity, max=-Infinity;
  for(let i=k;i<pos.length;i+=3){ min=Math.min(min,pos[i]); max=Math.max(max,pos[i]); }
  return [min,max];
};
const proche=(a,b,tol=1e-9)=>assert(Math.abs(a-b)<=tol*Math.max(1,Math.abs(b)),`${a} ≠ ${b}`);
const points=({pos})=>Array.from({length:pos.length/3},(_,i)=>[pos[3*i],pos[3*i+1],pos[3*i+2]]);

const cube=pave(10,20,30,[5,5,5]);
const V0=6000;

// Pile vide : copie neuve, bon type.
const copie=appliquerPile(cube,[]);
assert.deepEqual([...copie.pos],[...cube.pos]);
assert.deepEqual([...copie.faces],[...cube.faces]);
assert(copie.pos!==cube.pos && copie.faces!==cube.faces);
assert.equal(Object.getPrototypeOf(copie.pos.constructor).name,'Float64Array');
assert.equal(Object.getPrototypeOf(copie.faces.constructor).name,'Uint32Array');
assert.deepEqual(Object.keys(copie),['pos','faces']);

// Non-mutation : maillage et pile intacts après une pile qui passe par tous les types.
const tous=[m('miroir',0,'x'),m('reseau',3,'y'),m('lisser',2),m('subdiviser',1),m('torsion',90),m('courber',-45,'x'),m('effiler',50,'y')];
const avant=[[...cube.pos],[...cube.faces],JSON.stringify(tous)];
tous.forEach(Object.freeze);
const complet=appliquerPile(cube,Object.freeze(tous));
assert.deepEqual([[...cube.pos],[...cube.faces],JSON.stringify(tous)],avant);
assert.equal(complet.faces.length/3,12*2*3*4);
assert.equal(fermee(complet),2*2*3, 'six pavés fermés');
assert(complet.pos.every(Number.isFinite));

// Miroir : copie réfléchie par le plan de l'origine, normales sortantes (volume signé doublé).
for(const [k,axe] of ['x','y','z'].entries()){
  const r=appliquerPile(cube,[m('miroir',0,axe)]);
  assert.equal(r.pos.length,48);
  assert.equal(fermee(r),4);
  proche(volume(r),2*V0);
  points(cube).forEach((p,i)=>assert.deepEqual(points(r)[8+i],p.map((x,j)=>j===k ? -x : x)));
  assert.deepEqual([...r.pos.subarray(0,24)],[...cube.pos]);
}

// Réseau : n copies au pas de 1,15 × la dimension sur l'axe.
const rang=appliquerPile(cube,[m('reseau',4,'y')]);
assert.equal(rang.faces.length/3,48);
assert.equal(fermee(rang),8);
proche(volume(rang),4*V0);
assert.deepEqual(bornes(rang,0),[5,15]);
proche(bornes(rang,1)[1],5+20+3*1.15*20);
proche(rang.pos[3*8+1]-rang.pos[1],23);
assert.throws(()=>appliquerPile({pos:Float64Array.from([0,0,0,1,0,0,0,1,0]),faces:Uint32Array.from([0,1,2])},[m('reseau',2,'z')]),/dimension nulle/);

// Lisser : même topologie, la forme s'arrondit sans se retourner.
const doux=appliquerPile(cube,[m('lisser',3)]);
assert.deepEqual([...doux.faces],[...cube.faces]);
assert.equal(fermee(doux),2);
assert(volume(doux)>0 && volume(doux)<V0);
assert(volume(appliquerPile(cube,[m('lisser',8)]))<volume(doux));

// Subdivision de Loop : triangles × 4, un sommet par arête, surface toujours fermée et lissée.
const fin=appliquerPile(cube,[m('subdiviser',1)]), tresFin=appliquerPile(cube,[m('subdiviser',2)]);
assert.deepEqual([fin.pos.length/3,fin.faces.length/3],[8+18,48]);
assert.deepEqual([tresFin.pos.length/3,tresFin.faces.length/3],[26+72,192]);
assert.equal(fermee(fin),2);
assert.equal(fermee(tresFin),2);
assert(volume(tresFin)>.3*V0 && volume(tresFin)<volume(fin) && volume(fin)<V0);
// Les coins rentrent ; un milieu de diagonale reste dans le plan de sa face, donc la boîte ne déborde pas.
points(fin).forEach((p,i)=>p.forEach((x,k)=>{
  const [min,max]=bornes(cube,k);
  assert(i<8 ? x>min && x<max : x>=min && x<=max, 'coins rabotés');
}));
assert.deepEqual([...tresFin.pos],[...appliquerPile(cube,[m('subdiviser',1),m('subdiviser',1)]).pos]);
// Poids de Loop sur un tétraèdre : arête 3/8, 3/8, 1/8, 1/8 ; sommet de valence 3 : 7/16 et 3/16 par voisin.
const tetra=points(appliquerPile({pos:Float64Array.from([0,0,0,16,0,0,0,16,0,0,0,16]),faces:Uint32Array.from([0,2,1,0,1,3,0,3,2,1,2,3])},[m('subdiviser',1)]));
assert.deepEqual(tetra[0],[3,3,3]);
assert.deepEqual(tetra[1],[7,3,3]);
assert(tetra.some(p=>p.join()==='6,2,2') && tetra.some(p=>p.join()==='6,6,2'));
// Maillage ouvert : le bord reste dans son plan et sur son contour.
const carre={pos:Float64Array.from([0,0,7, 10,0,7, 10,10,7, 0,10,7]),faces:Uint32Array.from([0,1,2,0,2,3])};
const nappe=appliquerPile(carre,[m('subdiviser',2)]);
assert.deepEqual([nappe.pos.length/3,nappe.faces.length/3],[25,32]);
points(nappe).forEach(p=>{ proche(p[2],7); assert(p[0]>=0 && p[0]<=10 && p[1]>=0 && p[1]<=10); });
// Règle de bord 3/4, 1/8, 1/8 : le coin passe à 1,25 puis le milieu de côté (0 ; 5) à (1,25+1,25)/8.
assert.deepEqual(bornes(nappe,0),[.3125,9.6875]);
assert.deepEqual([nappe.pos[0],nappe.pos[1]],[1.5625,1.5625]);

// Torsion : la section de l'origine ne bouge pas, l'angle croît de `valeur` sur la hauteur.
const socle=pave(10,20,30);
const vrille=points(appliquerPile(socle,[m('torsion',90,'z')]));
points(socle).forEach((p,i)=>{
  const attendu=p[2] ? [-p[1],p[0],p[2]] : p;
  attendu.forEach((x,j)=>proche(vrille[i][j],x,1e-12));
});
// Courber : à 360°, la fibre de l'origine devient un cercle de périmètre L et les bouts se rejoignent.
const barre=pave(60,2,2,[-30,-1,-1]);
const fine=appliquerPile(barre,[m('subdiviser',2)]), [x0,x1]=bornes(fine,0), R=(x1-x0)/(2*Math.PI);
const anneau=points(appliquerPile(fine,[m('courber',360,'x')]));
points(fine).forEach((p,i)=>{
  proche(Math.hypot(anneau[i][0],anneau[i][1]-R),R-p[1],1e-9);
  proche(anneau[i][2],p[2]);
});
const boucle=points(appliquerPile(barre,[m('courber',360,'x')]));
points(barre).forEach((p,i)=>{ if(p[0]<0) boucle[i].forEach((x,j)=>proche(x,boucle[i+1][j],1e-9)); });
const plie=appliquerPile(barre,[m('courber',90,'x')]);
assert.equal(fermee(plie),2);
assert(volume(plie)>0);
assert.deepEqual([...appliquerPile(barre,[m('courber',0,'x')]).pos],[...barre.pos]);
// Effiler : la base garde sa taille, le bout opposé est mis à l'échelle de 1 + valeur/100.
for(const [valeur,echelle] of [[-90,.1],[-50,.5],[200,3]]){
  const cone=points(appliquerPile(socle,[m('effiler',valeur,'z')]));
  points(socle).forEach((p,i)=>{
    const e=p[2] ? echelle : 1;
    [e*p[0],e*p[1],p[2]].forEach((x,j)=>proche(cone[i][j],x,1e-12));
  });
}

// Ordre : la pile s'applique de haut en bas, les inactifs sont sautés.
const ab=appliquerPile(cube,[m('effiler',100,'y'),m('reseau',3,'y')]);
const ba=appliquerPile(cube,[m('reseau',3,'y'),m('effiler',100,'y')]);
assert.deepEqual([...ab.faces],[...ba.faces]);
proche(bornes(ab,0)[1],30);
proche(bornes(ba,0)[1],30);
proche(ab.pos[3*8]/ab.pos[0],1, 1e-12);        // effilé puis copié : copies identiques
proche(ba.pos[3*8]/ba.pos[0],(1+23/66)/1,1e-12); // copié puis effilé : la rangée entière s'évase
assert.notDeepEqual([...ab.pos],[...ba.pos]);
assert.deepEqual([...appliquerPile(cube,[m('miroir',0,'x',false),m('torsion',45),m('reseau',12,'z',false)]).pos],
  [...appliquerPile(cube,[m('torsion',45)]).pos]);

// Validation : tout élément est contrôlé, même inactif, même derrière un élément valide.
const refuse=(pile,motif,mesh=cube)=>{
  alloue.length=0;
  assert.throws(()=>appliquerPile(mesh,pile),motif);
  assert.deepEqual(alloue,[], 'refus avant toute allocation');
};
refuse(null,/doit être une liste/);
refuse({length:0},/doit être une liste/);
refuse(Array(17).fill(m('lisser',1)),/limitée à 16/);
assert.equal(appliquerPile(cube,Array(16).fill(m('lisser',1,'z',false))).pos.length,24);
refuse([null],/Modificateur 1 : élément invalide/);
refuse([m('lisser',1),,],/Modificateur 2 : élément invalide/);
for(const type of ['gonfler','Miroir','constructor','toString','',undefined,7])
  refuse([m('lisser',1),{...m('lisser',1),actif:false,type}],/Modificateur 2 : type inconnu/);
for(const actif of [undefined,null,0,1,'true']) refuse([{...m('lisser',1),actif}],/« actif » doit être vrai ou faux/);
for(const axe of ['w','X','xy','',0,undefined,['x']]) refuse([{...m('lisser',1),actif:false,axe}],/axe attendu : x, y ou z/);
const hors={miroir:[1,-1,.5], reseau:[1,13,2.5], lisser:[0,9,1.5], subdiviser:[0,3,1.5],
  torsion:[-360.1,361], courber:[-361,360.5], effiler:[-90.5,200.1]};
for(const [type,valeurs] of Object.entries(hors))
  for(const valeur of [...valeurs,NaN,Infinity,'1',null,undefined])
    for(const actif of [true,false]) refuse([{type,actif,axe:'x',valeur}],RegExp('Modificateur 1 : la valeur de « '+type+' » doit être'));
const bords={miroir:[0], reseau:[2,12], lisser:[1,8], subdiviser:[1,2], torsion:[-360,360], courber:[-360,360], effiler:[-90,200]};
for(const [type,valeurs] of Object.entries(bords)) for(const valeur of valeurs)
  assert(appliquerPile(cube,[m(type,valeur,'y')]).pos.every(Number.isFinite), type+' '+valeur);
// Ce qui est validé est ce qui est appliqué : chaque champ n'est lu qu'une fois.
let lectures=0;
appliquerPile(cube,[{type:'reseau',actif:true,axe:'x',get valeur(){ return ++lectures>1 ? 1e9 : 2; }}]);
assert.equal(lectures,1);
// Maillage.
for(const mesh of [null,{},{pos:new Float64Array(9),faces:new Uint32Array(0)},{pos:new Float64Array(8),faces:Uint32Array.from([0,1,2])},
  {pos:new Float64Array(9),faces:Uint32Array.from([0,1])}]) refuse([],/Maillage invalide/,mesh);
refuse([],/indice de sommet hors bornes/,{pos:new Float64Array(9),faces:Uint32Array.from([0,1,3])});
refuse([],/coordonnée non finie/,{pos:Float64Array.from([0,0,0,1,NaN,0,0,1,0]),faces:Uint32Array.from([0,1,2])});

// Limites : 200 000 triangles et 300 000 sommets, sur l'entrée comme sur chaque étape de la pile.
const grille=(nx,ny)=>{
  const pos=new Float64Array(3*(nx+1)*(ny+1)), faces=new Uint32Array(6*nx*ny);
  for(let j=0;j<=ny;j++) for(let i=0;i<=nx;i++) pos.set([i,j,Math.sin(i/9)*Math.cos(j/7)],3*(j*(nx+1)+i));
  for(let j=0;j<ny;j++) for(let i=0;i<nx;i++){
    const a=j*(nx+1)+i, b=a+1, c=a+nx+1, d=c+1;
    faces.set([a,b,d,a,d,c],6*(j*nx+i));
  }
  return {pos,faces};
};
const pleine=grille(250,200), limite=grille(250,100), trop=grille(250,401);
assert.equal(pleine.faces.length/3,100000);
refuse([],/Maillage : limite de 200 000 triangles dépassée/,trop);
refuse([],/Maillage : limite de 300 000 sommets dépassée/,{pos:new Float64Array(3*300001),faces:Uint32Array.from([0,1,2])});
refuse([m('reseau',3,'x')],/Modificateur 1 \(« reseau »\) : limite de 200 000 triangles dépassée/,pleine);
refuse([m('subdiviser',1)],/Modificateur 1 \(« subdiviser »\) : limite de 200 000 triangles/,pleine);
refuse([m('subdiviser',2)],/Modificateur 1 \(« subdiviser »\) : limite de 200 000 triangles/,limite);
// 12 × 12 × 12 × 2 × 12 = 41 472 triangles, puis × 4 = 165 888 accepté, × 5 = 207 360 refusé.
const longue=n=>[m('lisser',8),m('reseau',12,'x'),m('reseau',12,'y',false),m('reseau',12,'y'),m('miroir',0,'z'),m('reseau',12,'z'),m('reseau',n,'x'),m('torsion',10)];
assert.equal(appliquerPile(cube,longue(4)).faces.length/3,165888);
refuse(longue(5),/Modificateur 7 \(« reseau »\) : limite de 200 000 triangles/);
refuse([m('miroir',0,'x'),m('lisser',1)],/Modificateur 1 \(« miroir »\) : limite de 300 000 sommets/,
  {pos:new Float64Array(3*150001).map((_,i)=>i%7),faces:Uint32Array.from([0,1,2])});
// Sommets après subdivision : 12 500 triangles isolés et 120 000 sommets libres, soit 157 500 sommets,
// puis + 37 500 arêtes (195 000), puis + 112 500 (307 500) alors que les triangles tiennent (200 000).
const epars={pos:new Float64Array(3*157500).map((_,i)=>i%9===0 ? 1+i : i%9===4 || i%9===8 ? 1 : 0),
  faces:Uint32Array.from({length:37500},(_,i)=>i)};
const seme=appliquerPile(epars,[m('subdiviser',1)]);
assert.deepEqual([seme.pos.length/3,seme.faces.length/3],[195000,50000]);
refuse([m('subdiviser',2)],/Modificateur 1 \(« subdiviser »\) : limite de 300 000 sommets/,epars);
// Juste aux limites, la pile passe.
const double=appliquerPile(pleine,[m('miroir',0,'z'),m('torsion',30,'x'),m('lisser',1)]);
assert.equal(double.faces.length/3,200000);
let t=performance.now();
const dense=appliquerPile(limite,[m('subdiviser',1),m('lisser',2),m('courber',120,'x'),m('effiler',-40,'y')]);
const duree=performance.now()-t;
assert.deepEqual([dense.faces.length/3,dense.pos.length/3],[200000,251*101+(3*50000+2*350)/2]);
assert(dense.pos.every(Number.isFinite));
assert(Math.max(...alloue)<=3*300000, 'aucun tableau au-delà des limites');

console.log(`Modificateurs OK (pile de 4 jusqu'à 200 000 triangles : ${duree.toFixed(0)} ms)`);
