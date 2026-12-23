const assert=require('node:assert/strict');
const {collection,rec,reglages,sequence,validerFilm}=require('../cinema/dessin.js');
const g=collection(rec);
const defaults={version:1,...reglages};
assert.deepEqual(validerFilm(JSON.parse(JSON.stringify(defaults))),reglages);
for(const v of [{course:NaN},{finition:1.6},{iris:5},{cles:[{t:0}]},{objet:{pos:[],faces:[]}}])
  assert.throws(()=>validerFilm({...defaults,...v}));
const cle=t=>({t,angle:0,site:0,focale:1,iris:1,point:0,expo:t});
const p=validerFilm({...defaults,cles:[cle(0),cle(2)]});
assert.equal(sequence(1,p).cam.expo,1);
assert.equal(sequence(6,p).cam.expo,2);
assert.throws(()=>validerFilm({...defaults,cles:[cle(2),cle(0)]}));
const tour=validerFilm({...defaults,objet:{pos:[1,0,0,0,1,0,0,0,1],faces:[0,1,2]}});
assert(Object.hasOwn(sequence(1,tour).lots,'modele'));
assert.throws(()=>validerFilm({...defaults,objet:{pos:[1,0,0,0,1,0,0,0,1],faces:[0,1,3]}}));
assert.deepEqual(sequence(27),sequence(27));

function sommet(m,v,i){
  return [0,1,2].map(j=>m[j+12]+[0,1,2].reduce((s,k)=>s+m[4*k+j]*(v[i+k]+m[7]*v[i+k+6]),0));
}
let min=Infinity,max=0,table=Infinity,ecart=0;
for(let i=0;i<768;i++){
  const t=i/24,f=sequence(t),{verre:v,lots,cam}=f;
  assert(Object.values(cam).flat().every(Number.isFinite));
  assert(v[2]>=0);
  assert.equal(v[2]===0,t<=14||t>=19.5);
  for(const [n,b] of Object.entries(lots)){
    assert(g[n]&&b.length%16===0&&b.every(Number.isFinite));
  }
  // Contrôle des patins des cinq doigts, sur les sommets de la surface réellement envoyée au GPU.
  const proches=Array(5).fill(Infinity);
  for(let j=0,k=0;j<lots.pulpe.length;j+=16){
    if(lots.pulpe[j+3]!==6)continue;
    const m=lots.pulpe.slice(j,j+16);
    for(let b=0;b<g.pulpe.length;b+=12){
      const [x,y,z]=sommet(m,g.pulpe,b);
      const d=Math.hypot(x-v[0],y-v[1])-33;
      min=Math.min(min,d);table=Math.min(table,z);
      proches[Math.floor(k/3)]=Math.min(proches[Math.floor(k/3)],d);
    }
    k++;
  }
  if(t>=14&&t<=19.5)max=Math.max(max,...proches);
  if(i===648||i===660||i===690){
    for(const nom of ['peau','rotule']){
      const m=lots[nom],xyz=g[nom];
      let proche=Infinity,borne=nom==='peau'?Infinity:-Infinity;
      for(let j=0;j<xyz.length;j+=12){
        const d=sommet(m,xyz,j).map((u,k)=>u-cam.contact[k]);
        proche=Math.min(proche,Math.hypot(...d));
        borne=nom==='peau'?Math.min(borne,d[0]):Math.max(borne,d[0]);
      }
      ecart=Math.max(ecart,proche,Math.abs(borne));
    }
  }
}
assert(min>=0&&max<.32&&table>0&&ecart<.001,JSON.stringify({min,max,table,ecart}));
console.log('768 images, distance verre / patins (mm)',min,max,'distance minimale à la table',table,'repère du contact',ecart);
