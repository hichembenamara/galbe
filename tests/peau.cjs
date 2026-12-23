const assert=require('node:assert/strict');
const vm=require('node:vm');
const lire=chemin=>require('node:fs').readFileSync(__dirname+'/../'+chemin,'utf8');
const source=lire('cinema/peau.js');
const {preparer,mainHumaine}=vm.runInNewContext(lire('studio/rendu.js')+'\n'+source+'\n({preparer,mainHumaine})');

// Le module n'ajoute que la fonction du contrat.
const globaux={};
vm.runInNewContext(source,globaux);
assert.deepEqual(Object.keys(globaux),['mainHumaine']);

const point=(pos,i)=>[pos[3*i],pos[3*i+1],pos[3*i+2]];
const ecart=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const scalaire=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
// Normale unitaire et aire de chaque triangle.
const triangles=({pos,faces})=>{
  const n=[];
  for(let i=0;i<faces.length;i+=3){
    const [a,b,c]=[0,1,2].map(k=>point(pos,faces[i+k]));
    const u=b.map((x,j)=>x-a[j]), v=c.map((x,j)=>x-a[j]);
    const w=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]], l=Math.hypot(...w);
    n.push({n:w.map(x=>x/l),aire:l/2,cote:Math.min(ecart(a,b),ecart(b,c),ecart(c,a)),long:Math.max(ecart(a,b),ecart(b,c),ecart(c,a))});
  }
  return n;
};
const volume=({pos,faces})=>{
  let v=0;
  for(let i=0;i<faces.length;i+=3){
    const [a,b,c]=[0,1,2].map(k=>point(pos,faces[i+k]));
    v+=a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]);
  }
  return v/6;
};
// Chaque arête orientée a son opposée, une seule fois : surface fermée, orientée, sans couture.
const euler=({pos,faces})=>{
  const aretes=new Set();
  for(let i=0;i<faces.length;i+=3) for(let k=0;k<3;k++){
    const cle=faces[i+k]+'>'+faces[i+(k+1)%3];
    assert(!aretes.has(cle));
    aretes.add(cle);
  }
  for(const cle of aretes) assert(aretes.has(cle.split('>').reverse().join('>')));
  return pos.length/3-aretes.size/2+faces.length/3;
};
// Sommet le plus haut d'un doigt, repéré par sa colonne en X.
const bout=(pos,x)=>{
  let b=-1;
  for(let i=0;i<pos.length/3;i++) if(Math.abs(pos[3*i]-x)<9.5&&(b<0||pos[3*i+1]>pos[3*b+1])) b=i;
  return b;
};

const flexions=[0,.25,.5,.75,1];
const mains=flexions.map(f=>mainHumaine(f));
const [detendue,,,,tendre]=mains;
const nt=detendue.faces.length/3, ns=detendue.pos.length/3;
assert(nt<30000);

// Contrat : tableaux typés indexés, tous les sommets utilisés, topologie indépendante de la flexion.
for(const m of mains) for(const {pos,faces} of [m,m.ongles]){
  assert.equal(pos.constructor.name,'Float64Array');
  assert.equal(faces.constructor.name,'Uint32Array');
  assert(pos.length%3===0 && faces.length%3===0 && pos.every(Number.isFinite));
  assert.equal(new Set(faces).size,pos.length/3);
  assert(faces.every(i=>i<pos.length/3));
}
for(const m of mains){
  assert.deepEqual(m.faces,detendue.faces);
  assert.deepEqual(m.ongles.faces,detendue.ongles.faces);
  assert.equal(m.pos.length,ns*3);
  assert.equal(m.ongles.pos.length,5*81*3);
}
// Hors de [0,1] la flexion est bornée, et un appelant ne peut pas abîmer les appels suivants.
assert.deepEqual(mainHumaine(-3).pos,detendue.pos);
assert.deepEqual(mainHumaine(7).pos,tendre.pos);
assert.deepEqual(mainHumaine(NaN).pos,detendue.pos);
mainHumaine(.5).faces.fill(0);
assert.deepEqual(mainHumaine(.5),mains[2]);

// Surface fermée de genre zéro, tournée vers l'extérieur, sans triangle dégénéré ni retourné.
const repos=triangles(detendue);
let aireMin=Infinity, coteMin=Infinity, longMax=0, accord=1;
mains.forEach((m,k)=>{
  assert.equal(euler(m),2);
  const v=volume(m);
  assert(v>.97*volume(detendue) && v<1.03*volume(detendue) && v>200000);
  for(const maillage of [m,m.ongles]){
    const {norm,faces}=preparer(maillage.pos,maillage.faces), t=triangles(maillage);
    assert(norm.every(Number.isFinite));
    for(let i=0;i<faces.length;i++){
      assert(Math.abs(Math.hypot(norm[3*i],norm[3*i+1],norm[3*i+2])-1)<1e-5);
      accord=Math.min(accord,scalaire(point(norm,i),t[i/3|0].n));
    }
  }
  triangles(m).forEach((t,i)=>{
    aireMin=Math.min(aireMin,t.aire); coteMin=Math.min(coteMin,t.cote); longMax=Math.max(longMax,t.long);
    assert(scalaire(t.n,repos[i].n)>0, 'triangle retourné '+i+' à '+flexions[k]);
    assert(t.aire>.2*repos[i].aire && t.aire<4*repos[i].aire);
  });
});
assert(aireMin>.01 && coteMin>.1 && longMax<9 && accord>.7);

// Repère : bras coupé à Y=-80, poignet à l'origine, pouce côté -X, paume vers +Z.
const bornes=pos=>[0,1,2].map(k=>{
  let a=Infinity, b=-Infinity;
  for(let i=k;i<pos.length;i+=3){ a=Math.min(a,pos[i]); b=Math.max(b,pos[i]); }
  return [a,b];
});
const [bx,by,bz]=bornes(detendue.pos);
assert(Math.abs(by[0]+80)<1e-9);
assert(bx[0]<-65 && bx[1]<42 && bz[0]>-25);
const poignet=bornes(detendue.pos.filter((_,i)=>Math.abs(detendue.pos[i-i%3+1])<3));
assert(poignet.every(([a,b])=>Math.abs(a+b)<8) && poignet[0][1]-poignet[0][0]<60);
// Les trois commissures entre les doigts marquent le haut de la paume, autour de Y=80.
const commissures=[-19.5,.5,19.5].map(milieu=>{
  let creux=Infinity;
  for(let x=milieu-2;x<=milieu+2;x+=.5){
    let y=-Infinity;
    for(let i=0;i<ns;i++) if(Math.abs(detendue.pos[3*i]-x)<1&&detendue.pos[3*i+1]<120) y=Math.max(y,detendue.pos[3*i+1]);
    creux=Math.min(creux,y);
  }
  return creux;
});
const commissure=(commissures[0]+commissures[1]+commissures[2])/3;
assert(commissures.every(y=>y>70 && y<90) && Math.abs(commissure-80)<3);

// Doigts : colonnes en X, bouts détendus entre 160 et 175, flexion monotone vers +Z sans poing.
const colonnes=[-30,-10,10,29];
const bouts=colonnes.map(x=>bout(detendue.pos,x));
bouts.forEach((b,d)=>{
  const [x,y,z]=point(detendue.pos,b);
  assert(Math.abs(x-colonnes[d])<3 && y>=160 && y<=175 && z>15 && z<40);
  let avant=z;
  for(const m of mains.slice(1)){ const p=point(m.pos,b); assert(p[2]>avant); avant=p[2]; }
  const fin=point(tendre.pos,b);
  assert(fin[1]>115 && fin[2]<85 && Math.abs(fin[0]-colonnes[d])<4);
});
for(let d=1;d<4;d++) for(const m of mains) assert(ecart(point(m.pos,bouts[d-1]),point(m.pos,bouts[d]))>14);
// Deux doigts voisins ne se touchent à aucune flexion.
const phalanges=colonnes.map(()=>[]);
for(let i=0;i<ns;i++) if(detendue.pos[3*i+1]>92){
  const d=colonnes.reduce((a,x,k)=>Math.abs(detendue.pos[3*i]-x)<Math.abs(detendue.pos[3*i]-colonnes[a])?k:a,0);
  phalanges[d].push(i);
}
let jeu=Infinity;
for(const m of mains) for(let d=1;d<4;d++) for(const i of phalanges[d-1]) for(const j of phalanges[d])
  jeu=Math.min(jeu,ecart(point(m.pos,i),point(m.pos,j)));
assert(jeu>2.5);
// Le bras ne bouge pas (la base du pouce entraîne un peu le talon de la paume), le reste suit continûment.
let course=0;
for(let i=0;i<ns;i++){
  const d=ecart(point(detendue.pos,i),point(tendre.pos,i));
  assert(d<(detendue.pos[3*i+1]<-15?1e-12:detendue.pos[3*i+1]<0?.5:Infinity));
  course=Math.max(course,d);
  assert(ecart(point(mains[2].pos,i),point(mains[1].pos,i))<.3*course+12);
}
assert(course>40 && course<90);

// Ongles : sur le dos des doigts, posés sur la peau à toute flexion.
for(const m of [detendue,mains[2],tendre]){
  const t=triangles(m.ongles), dos=preparer(m.pos,m.faces), normale=new Map();
  dos.faces.forEach((s,i)=>normale.set(s,point(dos.norm,i)));
  for(let i=0;i<m.ongles.pos.length/3;i++){
    const p=point(m.ongles.pos,i);
    let proche=0, d=Infinity;
    for(let j=0;j<ns;j++){ const e=ecart(p,point(m.pos,j)); if(e<d){ d=e; proche=j; } }
    assert(d<2.5);
    if(i%81===40) assert(scalaire(normale.get(proche),t[(i/81|0)*128+72].n)>.85);
  }
}
// Main détendue : les quatre ongles longs regardent le dos (-Z), celui du pouce le côté (-X).
const dosOngle=(d,k)=>triangles(detendue.ongles).slice(128*d,128*d+128).reduce((somme,t)=>somme+t.n[k],0)/128;
for(let d=1;d<5;d++) assert(dosOngle(d,2)<-.6 && Math.abs(dosOngle(d,0))<.1);
assert(dosOngle(0,0)<-.6);

// Point de contact : la pulpe de l'index, sommet le plus avancé vers +Z de sa dernière phalange.
let contact=-1;
const sommetIndex=point(detendue.pos,bouts[0]);
for(let i=0;i<ns;i++){
  const p=point(detendue.pos,i);
  if(Math.abs(p[0]-sommetIndex[0])<8 && p[1]>sommetIndex[1]-14 && (contact<0||p[2]>detendue.pos[3*contact+2])) contact=i;
}
const mm=p=>p.map(v=>v.toFixed(1)).join(' ');
console.log(`Main humaine OK : ${ns} sommets, ${nt} triangles, ongles ${detendue.ongles.faces.length/3} triangles, `+
  `aire min ${aireMin.toFixed(3)} mm², arête ${coteMin.toFixed(2)} à ${longMax.toFixed(2)} mm, `+
  `volume ${(volume(detendue)/1000).toFixed(0)} cm³, course max ${course.toFixed(1)} mm, jeu entre doigts ${jeu.toFixed(1)} mm, commissures Y=${commissures.map(y=>y.toFixed(1)).join('/')}`);
console.log('Bouts détendus (index à auriculaire) : '+bouts.map(b=>mm(point(detendue.pos,b))).join(' | '));
console.log('Bouts à flexion 1 : '+bouts.map(b=>mm(point(tendre.pos,b))).join(' | '));
console.log(`Contact pulpe de l'index, sommet ${contact} : ${mm(point(detendue.pos,contact))} à 0, `+
  `${mm(point(mains[2].pos,contact))} à 0.5, ${mm(point(tendre.pos,contact))} à 1`);
