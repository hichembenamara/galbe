const assert=require('node:assert/strict');
const vm=require('node:vm');
const lire=nom=>require('node:fs').readFileSync(__dirname+'/../studio/'+nom,'utf8');
const sculpture="'use strict';\n"+lire('sculpture.js');
const {preparer,piquer,sculpter,subdiviser}=
  vm.runInNewContext(lire('rendu.js')+'\n'+sculpture+'\n({preparer,piquer,sculpter,subdiviser})');

// Le module n'ajoute que les trois fonctions du contrat.
const globaux={};
vm.runInNewContext(sculpture,globaux);
assert.deepEqual(Object.keys(globaux).sort(),['piquer','sculpter','subdiviser']);

const pave=(x,y,z)=>({
  pos:Float64Array.from({length:24},(_,i)=>[x,y,z][i%3]*((i/3|0)>>i%3&1)),
  faces:Uint32Array.from([0,2,3,0,3,1,4,5,7,4,7,6,0,1,5,0,5,4,2,7,3,2,6,7,0,4,6,0,6,2,1,3,7,1,7,5])});
const fois=(mesh,n)=>{ while(n--) mesh=subdiviser(mesh); return preparer(mesh.pos,mesh.faces); };
const volume=({pos,faces})=>{
  let v=0;
  for(let i=0;i<faces.length;i+=3){
    const [a,b,c]=[0,1,2].map(k=>[0,1,2].map(j=>pos[3*faces[i+k]+j]));
    v+=a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]);
  }
  return v/6;
};
// Chaque arête orientée a son opposée, une seule fois : surface fermée, orientée, sans couture.
const fermee=({pos,faces})=>{
  const aretes=new Set();
  for(let i=0;i<faces.length;i+=3) for(let k=0;k<3;k++){
    const cle=faces[i+k]+'>'+faces[i+(k+1)%3];
    assert(!aretes.has(cle));
    aretes.add(cle);
  }
  for(const cle of aretes) assert(aretes.has(cle.split('>').reverse().join('>')));
  return pos.length/3-aretes.size/2+faces.length/3;
};
const normales=({pos,faces})=>{
  const n=[];
  for(let i=0;i<faces.length;i+=3){
    const [a,b,c]=[0,1,2].map(k=>[0,1,2].map(j=>pos[3*faces[i+k]+j]));
    const u=b.map((x,j)=>x-a[j]), v=c.map((x,j)=>x-a[j]);
    n.push([u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]]);
  }
  return n;
};
// Le maillage reste valide pour le rendu et aucune face ne s'est retournée.
const valide=(mesh,out)=>{
  const apres=normales(preparer(out,mesh.faces));
  normales(mesh).forEach((n,i)=>assert(n[0]*apres[i][0]+n[1]*apres[i][1]+n[2]*apres[i][2]>0));
};
const dessus=(x,y)=>({origine:[x,y,50],direction:[0,0,-1]});
const proche=(a,b,tol=1e-9)=>assert(Math.abs(a-b)<=tol,`${a} ≠ ${b}`);

// Subdivision : comptes, topologie, forme.
const cube=pave(40,40,4);
proche(volume(cube),6400);
const quatre=subdiviser(cube);
assert.equal(quatre.pos.length/3,26);
assert.equal(quatre.faces.length/3,48);
assert.equal(fermee(cube),2);
assert.equal(fermee(quatre),2);
proche(volume(quatre),6400);
assert.deepEqual(Array.from(quatre.pos.slice(0,24)),Array.from(cube.pos));
assert.equal(cube.faces.length,36);

// Plaque de 4 mm : la brosse de 8 mm englobe la paroi arrière.
const plaque=fois(cube,5);
assert.equal(plaque.faces.length/3,12288);
proche(volume(plaque),6400,1e-6);

// Sélection.
const touche=piquer(plaque,dessus(12.3,17.7));
assert(Number.isInteger(touche.face) && touche.face>=0 && touche.face<12288);
[12.3,17.7,4].forEach((x,k)=>proche(touche.point[k],x));
[0,0,1].forEach((x,k)=>proche(touche.normal[k],x));
for(let k=0;k<3;k++){
  const coin=[0,1,2].map(j=>plaque.pos[3*plaque.faces[3*touche.face+j]+k]);
  assert(Math.min(...coin)-1e-9<=touche.point[k] && touche.point[k]<=Math.max(...coin)+1e-9);
}
const dessous=piquer(plaque,{origine:[12.3,17.7,-50],direction:[0,0,1]});
proche(dessous.point[2],0);
proche(dessous.normal[2],-1);
assert.equal(piquer(plaque,dessus(100,17.7)),null);
assert.equal(piquer(plaque,{origine:[12.3,17.7,50],direction:[0,0,1]}),null);
assert(piquer(plaque,dessus(20,20)), 'un rayon sur un sommet partagé touche');
const biais=piquer(plaque,{origine:[0,20,24],direction:[Math.SQRT1_2,0,-Math.SQRT1_2]});
[20,20,4].forEach((x,k)=>proche(biais.point[k],x));

// Peinture en relief : source intacte, dégradé, paroi arrière épargnée.
const copie=plaque.pos.slice();
const relief=sculpter(plaque,touche,8,1,'relief',false);
assert.equal(relief.constructor.name,'Float64Array');
assert.equal(relief.length,plaque.pos.length);
assert.deepEqual(plaque.pos,copie);
valide(plaque,relief);
const sommets=[...Array(plaque.pos.length/3).keys()];
const ecart=(v,p,pos=plaque.pos)=>Math.hypot(pos[3*v]-p[0],pos[3*v+1]-p[1],pos[3*v+2]-p[2]);
const dz=(out,v)=>out[3*v+2]-plaque.pos[3*v+2];
const bouge=(out,v)=>[0,1,2].some(k=>out[3*v+k]!==plaque.pos[3*v+k]);
const haut=sommets.filter(v=>plaque.pos[3*v+2]===4).sort((a,b)=>ecart(a,touche.point)-ecart(b,touche.point));
const sommet=Math.max(...haut.map(v=>dz(relief,v)));
assert(sommet>1.4 && sommet<=1.6+1e-9, `amplitude ${sommet}`);
haut.forEach((v,i)=>i && assert(dz(relief,v)<=dz(relief,haut[i-1])+1e-12));
assert(sommets.some(v=>plaque.pos[3*v+2]===0 && ecart(v,touche.point)<8));
for(const v of sommets){
  if(plaque.pos[3*v+2]<4 || ecart(v,touche.point)>=8) assert(!bouge(relief,v));
  else assert(dz(relief,v)>0 && relief[3*v]===plaque.pos[3*v] && relief[3*v+1]===plaque.pos[3*v+1]);
}
const moitie=sculpter(plaque,touche,8,.5,'relief',false);
proche(Math.max(...haut.map(v=>dz(moitie,v))),sommet/2);

// Miroir autour de mid[0], y compris quand les deux touches se recouvrent.
const cle=(x,y,z)=>[x,y,z].map(n=>Math.round(n*1e4)).join();
const index=new Map(sommets.map(v=>[cle(plaque.pos[3*v],plaque.pos[3*v+1],plaque.pos[3*v+2]),v]));
const jumeau=v=>index.get(cle(40-plaque.pos[3*v],plaque.pos[3*v+1],plaque.pos[3*v+2]));
for(const [x,mode] of [[12.3,'relief'],[18,'relief'],[18,'pincer'],[12.3,'creux']]){
  const impact=piquer(plaque,dessus(x,17.7));
  const seul=sculpter(plaque,impact,8,1,mode,false), double=sculpter(plaque,impact,8,1,mode,true);
  valide(plaque,double);
  assert(sommets.filter(v=>bouge(double,v)).length>sommets.filter(v=>bouge(seul,v)).length);
  for(const v of sommets){
    const j=jumeau(v);
    proche(double[3*v]-plaque.pos[3*v],-(double[3*j]-plaque.pos[3*j]));
    proche(double[3*v+1],double[3*j+1]);
    proche(double[3*v+2],double[3*j+2]);
  }
  assert(Math.max(...haut.map(v=>Math.abs(dz(double,v))))<=1.6+1e-9, 'pas de double dose au recouvrement');
}

// Creux répété : la paroi arrière n'est jamais atteinte.
let creuse=plaque;
for(let i=0;i<40;i++){
  const out=sculpter(creuse,piquer(creuse,dessus(12.3,17.7)),8,1,'creux',false);
  if(!out) break;
  if(!i) assert(Math.min(...haut.map(v=>dz(out,v)))<-1.4);
  valide(creuse,out);
  creuse=preparer(out,plaque.faces);
}
const fond=Math.min(...haut.map(v=>creuse.pos[3*v+2]));
assert(fond>0 && fond<1, `fond à ${fond}`);
sommets.forEach(v=>plaque.pos[3*v+2]<4 && assert(!bouge(creuse.pos,v)));

// Pincer rapproche sans changer la hauteur.
const pince=sculpter(plaque,touche,8,1,'pincer',false);
valide(plaque,pince);
assert(haut.filter(v=>bouge(pince,v)).length>50);
for(const v of sommets) if(bouge(pince,v)){
  assert(plaque.pos[3*v+2]===4 && pince[3*v+2]===4);
  assert(ecart(v,touche.point,pince)<ecart(v,touche.point));
}

// Aplatir rabat une bosse, et ne fait rien sur un plan. Lisser non plus.
const bosse=preparer(relief,plaque.faces);
const centre=haut.filter(v=>ecart(v,touche.point)<5);
const denivele=pos=>Math.max(...centre.map(v=>pos[3*v+2]))-Math.min(...centre.map(v=>pos[3*v+2]));
const plat=sculpter(bosse,piquer(bosse,dessus(12.3,17.7)),8,1,'aplatir',false);
valide(bosse,plat);
assert(denivele(plat)<.5*denivele(bosse.pos), `${denivele(plat)} contre ${denivele(bosse.pos)}`);
assert.equal(sculpter(plaque,touche,5,1,'aplatir',false),null);
assert.equal(sculpter(plaque,touche,5,1,'lisser',false),null);

// Lissage d'une sphère bruitée : la rugosité baisse sous la brosse, l'arrière ne bouge pas.
const octa=subdiviser(subdiviser(subdiviser(subdiviser({
  pos:Float64Array.from([1,0,0,-1,0,0,0,1,0,0,-1,0,0,0,1,0,0,-1]),
  faces:Uint32Array.from([0,2,4,2,1,4,1,3,4,3,0,4,2,0,5,1,2,5,3,1,5,0,3,5])}))));
for(let v=0;v<octa.pos.length/3;v++){
  const r=(20+.4*Math.sin(97*v))/Math.hypot(octa.pos[3*v],octa.pos[3*v+1],octa.pos[3*v+2]);
  for(let k=0;k<3;k++) octa.pos[3*v+k]*=r;
}
const boule=preparer(octa.pos,octa.faces);
assert.equal(fermee(boule),2);
const pole=piquer(boule,dessus(1.3,.7));
assert(pole.point[2]>19 && pole.normal[2]>.7);
const lisse=sculpter(boule,pole,10,1,'lisser',false);
valide(boule,lisse);
const calotte=[...Array(boule.pos.length/3).keys()].filter(v=>ecart(v,pole.point,boule.pos)<6);
const rugosite=pos=>{
  const r=calotte.map(v=>Math.hypot(pos[3*v],pos[3*v+1],pos[3*v+2])), m=r.reduce((a,b)=>a+b)/r.length;
  return Math.sqrt(r.reduce((a,b)=>a+(b-m)**2,0)/r.length);
};
assert(calotte.length>20 && rugosite(lisse)<.6*rugosite(boule.pos), `${rugosite(lisse)} contre ${rugosite(boule.pos)}`);
for(let v=0;v<boule.pos.length/3;v++) if(boule.pos[3*v+2]<0)
  for(let k=0;k<3;k++) assert.equal(lisse[3*v+k],boule.pos[3*v+k]);
const bombe=sculpter(boule,pole,10,1,'relief',true);
valide(boule,bombe);

// Limites.
const brut=preparer(cube.pos,cube.faces);
assert.equal(sculpter(brut,piquer(brut,dessus(12.3,17.7)),5,1,'relief',false),null, 'brosse plus fine que la maille');
assert.equal(sculpter(plaque,null,8,1,'relief',false),null);
assert.equal(sculpter(plaque,touche,8,0,'relief',false),null);
assert.equal(sculpter(plaque,touche,0,1,'relief',false),null);
assert.equal(sculpter(plaque,touche,8,NaN,'relief',false),null);
assert.deepEqual(sculpter(plaque,touche,8,5,'relief',false),relief);
assert.throws(()=>sculpter(plaque,touche,8,1,'inconnu',false),/Mode de sculpture inconnu/);
const dense=fois(plaque,2);
assert.equal(dense.faces.length/3,196608);
assert.equal(fermee(dense),2);
proche(volume(dense),6400,1e-6);
assert.throws(()=>subdiviser(dense),/200 000 triangles/);
let t=performance.now();
const loin=piquer(dense,dessus(12.3,17.7));
const tPiquer=performance.now()-t;
t=performance.now();
const touches=['creux','relief','pincer'].map(mode=>sculpter(dense,loin,8,1,mode,true));
const tTouche=(performance.now()-t)/3;
touches.forEach(out=>valide(dense,out));
console.log(`Sculpture OK (196 608 triangles : piquer ${tPiquer.toFixed(1)} ms, touche en miroir ${tTouche.toFixed(1)} ms)`);
