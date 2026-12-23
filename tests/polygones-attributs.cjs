'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['rendu','uv','elements','attributs','trianguler','polygones','import'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});

// Le triangle emporte le deuxième sommet du carré vers l’intérieur, la diagonale 0–2 sort du contour.
const source=`v 0 0 0
v 4 0 0
v 4 4 0
v 0 4 0
v 6 0 0
v 6 -1 0
vt 0 0
vt 1 0
vt 1 1
vt 0 1
f 1/1 2/2 3/3 4/4
f 2/4 6/1 5/3`;
const base=lireOBJ(source,true),a=base.attributs;
base.coutures[1]=base.coutures[5]=1;
base.epingles=Uint8Array.from(base.faces,i=>+(i===0||i===1));
a.champs.push(
  {nom:'Masque',mode:'coins',type:'nombre',valeurs:Float64Array.from(base.faces,x=>x+5)},
  {nom:'UV:Patron',mode:'coins',type:'vecteur',valeurs:Float64Array.from(
    Array.from(base.faces,(_,i)=>[1-base.uv[2*i],base.uv[2*i+1],base.coutures[i]]).flat())},
  {nom:'Pli',mode:'aretes',type:'nombre',valeurs:Float64Array.from(a.aretes,i=>i===3?0:i/10)},
  {nom:'Région',mode:'faces',type:'selection',valeurs:Uint8Array.of(1,1,0)});
const avant=structuredClone(base),delta=[-3,3.5,0];
const {base:sortie,rapport}=deplacerPolygones(base,[2],delta);
assert.deepEqual(base,avant);
assert.deepEqual(rapport,{polygones:[2],delta,sommets:3,voisins:1,retriangules:1});
assert.deepEqual([...sortie.faces],[1,2,3,0,1,3,1,5,4]);
function contours(b){
  verifierAttributs(b,false,true);verifierCoutures(b);verifierEpinglesUV(b);
  const a=b.attributs,topo=topologieElements(b),res=[];
  const valeur=(nom,i)=>valeurAttribut(a.champs.find(c=>c.nom===nom),i);
  parcourirPolygonesOBJ(b,({id,sommets,bords,rangs,t,fin})=>{
    for(let i=3*t;i<3*fin;i++){
      assert.equal(valeur('Masque',i),b.faces[i]+5);
      assert.equal(b.epingles[i],+(b.faces[i]<=1));
      assert.deepEqual(valeur('UV:Patron',i),[1-b.uv[2*i],b.uv[2*i+1],b.coutures[i]]);
      assert.equal(b.faces[i],sommets[rangs[i]-1]);
    }
    res.push([id,sommets,bords.map(i=>[a.coins[i],a.aretes[topo.coins[i]],valeur('Pli',topo.coins[i]),
      b.uv[2*i],b.uv[2*i+1],b.epingles[i],b.coutures[i]])]);
  });
  return res;
}
assert.deepEqual(contours(sortie),contours(base));
assert.deepEqual(sortie.attributs.sommets,a.sommets);
assert.deepEqual(sortie.attributs.faces,a.faces);
assert.deepEqual(sortie.attributs.champs.at(-1),a.champs.at(-1));
assert.equal(sortie.attributs.prochain,a.prochain+3);
assert(!sortie.attributs.aretes.includes(3));
assert.equal(sortie.attributs.champs[5].valeurs[topologieElements(sortie).coins[2]],0);
const retour=deplacerPolygones(sortie,[2],delta.map(v=>-v)).base;
assert.deepEqual(contours(retour),contours(base));assert.deepEqual(retour.pos,base.pos);
assert.deepEqual(retour.faces,base.faces);assert(!retour.attributs.aretes.includes(3));
for(const [modifier,motif] of [
  [b=>b.uv[6]=.75,/UV discontinus/],
  [b=>b.epingles[3]=0,/épingles/],
  [b=>b.attributs.champs[3].valeurs[3]=15,/Masque/],
  [b=>b.attributs.champs[4].valeurs[8]=1,/UV:Patron/],
  [b=>b.attributs.champs[5].valeurs[2]=.75,/Pli/],
  [b=>b.attributs.champs[6].valeurs[0]=0,/Région/],
  [b=>b.attributs.prochain=1e9,/identifiants/]
]){
  const b=structuredClone(base);modifier(b);const copie=structuredClone(b);
  assert.throws(()=>deplacerPolygones(b,[2],delta),motif);assert.deepEqual(b,copie);
}
assert.throws(()=>deplacerPolygones(base,[2],[0,0,1]),/non plane/);
assert.throws(()=>deplacerPolygones(base,[2],[1,6,0]),/croisé/);
const nu=lireOBJ(source.replaceAll(/\/[1-4]/g,''),true);
assert.deepEqual(deplacerPolygones(nu,[2],delta).base.faces,sortie.faces);
assert.throws(()=>deplacerPolygones(lireOBJ(source+'\nf 2/2 4/4 5/1',true),[2],delta),/confondue/);

// Chaque sommet du contour est à son tour le seul sommet partagé avec le triangle déplacé.
let changements=0;
for(const n of [4,5,6,9,16,32,64])for(const sens of [1,-1])for(let i=0;i<n;i++){
  const cercle=Array.from({length:n},(_,k)=>[10*Math.cos(k*sens*2*Math.PI/n),10*Math.sin(k*sens*2*Math.PI/n),0]);
  const [x,y]=cercle[i],points=[...cercle,[x,y,1],[x+1,y,1]],coin=k=>k+'/'+k;
  const obj=[...points.map(p=>'v '+p.join(' ')),...points.map((_,k)=>'vt '+k/128+' '+k/64),
    'f '+cercle.map((_,k)=>coin(k+1)).join(' '),'f '+[i+1,n+1,n+2].map(coin).join(' ')].join('\n');
  const b=lireOBJ(obj,true),inverse=[.85*x,.85*y,0],r=deplacerPolygones(b,[2],inverse.map(k=>-k));
  changements+=r.rapport.retriangules;
  verifierAttributs(r.base,false,true);
  parcourirPolygonesOBJ(r.base,({id,sommets,bords})=>{
    if(id===1)for(let k=0;k<n;k++){
      assert.equal(sommets[k],k);assert.equal(r.base.uv[2*bords[k]],k/128);
      assert.equal(r.base.uv[2*bords[k]+1],k/64);
    }
  });
  const retour=deplacerPolygones(r.base,[2],inverse).base;
  assert.deepEqual(retour.faces,b.faces);assert.deepEqual(retour.uv,b.uv);
  assert.deepEqual(retour.attributs.champs,b.attributs.champs);
}
assert.equal(changements,220);
console.log('Voisin concave retriangulé, identifiants, champs, coutures, épingles et refus atomiques vérifiés.');
