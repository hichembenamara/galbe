const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const lire=n=>fs.readFileSync(__dirname+'/../studio/'+n+'.js','utf8');
const globaux={};
vm.runInNewContext(lire('attributs-pile'),globaux);
assert.deepEqual(Object.keys(globaux),['realiserPileAttributs','transfererCoque']);
const contexte={Float64Array,Uint32Array,Float32Array,Uint8Array};
const api=vm.runInNewContext(['scene','uv','elements','modificateurs','attributs','attributs-pile'].map(lire).join('\n')+
  '\n({realiserPileAttributs,primitiveScene,appliquerPile,creerAttributs,topologieElements,verifierAttributs})',contexte);
const {realiserPileAttributs:realiser,appliquerPile,primitiveScene,creerAttributs,topologieElements,verifierAttributs}=api;
const modes=['sommets','aretes','faces','coins'],types=['selection','nombre','vecteur'];
const m=(type,valeur,actif=true)=>({type,valeur,axe:'x',actif});
function preparer(type){
  const b=primitiveScene(type),a=creerAttributs(b);
  b.uv=Float32Array.from({length:2*b.faces.length},(_,i)=>(i+1)/100);
  b.coutures=new Uint8Array(b.faces.length).fill(1);
  for(const mode of modes){
    a[mode]=a[mode].reverse();
    for(const type of types){
      const n=a[mode].length;
      const valeurs=type==='selection'?Uint8Array.from({length:n},(_,i)=>+(i%3!==1)):
        Float64Array.from({length:n*(type==='vecteur'?3:1)},(_,i)=>i*2-6);
      a.champs.push({nom:mode+'_'+type,mode,type,valeurs});
    }
  }
  return {...b,attributs:a};
}
function memeGeometrie(base,pile){
  const attendu=appliquerPile(base,pile),r=realiser(base,pile);
  for(const k of ['pos','faces','uv','coutures'])assert.deepEqual(r[k],attendu[k]);
  verifierAttributs(r,false,true);
  return r;
}
const plan=preparer('plan'),cube=preparer('cube'),initial=JSON.stringify(cube);
function comparer(avant,apres,mode,i,s,voisin=-1){
  for(const type of types){
    const nom=mode+'_'+type;
    const a=avant.attributs.champs.find(c=>c.nom===nom).valeurs,b=apres.attributs.champs.find(c=>c.nom===nom).valeurs;
    const d=type==='vecteur'?3:1;
    for(let k=0;k<d;k++){
      const x=a[d*s+k],y=a[d*voisin+k];
      const attendu=s<0?0:voisin<0?x:type==='selection'?x*y:(x+y)/2;
      assert.equal(b[d*i+k],attendu,nom+' '+i+' <- '+s+' '+voisin);
    }
  }
}
for(const base of [plan,cube]){
  const sub=memeGeometrie(base,[m('subdiviser',1)]);
  const a=base.attributs,b=sub.attributs,e=topologieElements(base).aretes,g=topologieElements(sub).aretes;
  const v=a.sommets.length;
  for(let i=0;i<b.sommets.length;i++){
    if(i<v){
      assert.equal(b.sommets[i],a.sommets[i]);comparer(base,sub,'sommets',i,i);
    }else{
      assert(b.sommets[i]>=a.prochain);
      comparer(base,sub,'sommets',i,e[2*(i-v)],e[2*(i-v)+1]);
    }
  }
  for(const mode of ['aretes','faces'])assert(b[mode].every(id=>id>=a.prochain));
  const enfants=new Uint8Array(e.length/2);
  for(let i=0;i<b.aretes.length;i++){
    const [x,y]=g.subarray(2*i,2*i+2),parent=x<v?y-v:-1;
    if(parent>=0){assert([e[2*parent],e[2*parent+1]].includes(x));enfants[parent]++;}
    comparer(base,sub,'aretes',i,parent);
  }
  assert(enfants.every(x=>x===2));
  for(let i=0;i<b.faces.length;i++)comparer(base,sub,'faces',i,Math.floor(i/4));
  for(let i=0;i<b.coins.length;i++){
    const debut=3*Math.floor(i/12),sommet=sub.faces[i];
    const triangle=[...base.faces.subarray(debut,debut+3)];
    if(sommet<v){
      const j=debut+triangle.indexOf(sommet);
      assert.equal(b.coins[i],a.coins[j]);comparer(base,sub,'coins',i,j);
    }else{
      const k=e[2*(sommet-v)],l=e[2*(sommet-v)+1];
      assert(b.coins[i]>=a.prochain);
      comparer(base,sub,'coins',i,debut+triangle.indexOf(k),debut+triangle.indexOf(l));
    }
  }
  for(const mod of [m('miroir',0),m('reseau',3)]){
    const r=memeGeometrie(base,[mod]),p=topologieElements(r).aretes;
    for(const mode of modes)for(let i=0;i<r.attributs[mode].length;i++){
      const taille=a[mode].length,copie=Math.floor(i/taille);
      let j=i%taille;
      if(mode==='aretes'){
        const x=p[2*i]%v,y=p[2*i+1]%v;
        j=-1;
        for(let k=0;k<e.length;k+=2)if(e[k]===x&&e[k+1]===y)j=k/2;
        assert(j>=0);
      }else if(mode==='coins'&&copie&&mod.type==='miroir'){
        j=j-j%3+[0,2,1][j%3];
      }
      if(!copie)assert.equal(r.attributs[mode][i],a[mode][j]);
      else assert(r.attributs[mode][i]>=a.prochain);
      comparer(base,r,mode,i,j);
    }
  }
}
const mixte=[m('lisser',1),m('miroir',0),m('subdiviser',2),m('torsion',35),m('reseau',2),m('effiler',15)];
const resultat=memeGeometrie(cube,mixte);
assert.deepEqual(resultat,realiser(cube,mixte));
assert.deepEqual(resultat,mixte.reduce((b,mod)=>realiser(b,[mod]),cube));
assert.deepEqual(realiser(plan,[m('subdiviser',2)]),realiser(realiser(plan,[m('subdiviser',1)]),[m('subdiviser',1)]));
assert.equal(JSON.stringify(cube),initial);

const epingle={...plan,epingles:Uint8Array.from([1,0,0,0,0,0])};
for(const pile of [[],[m('subdiviser',2,false),m('courber',40)]]){
  const r=memeGeometrie(epingle,pile);
  assert.deepEqual(r.epingles,epingle.epingles);assert.deepEqual(r.attributs,epingle.attributs);
}
for(const mod of [m('subdiviser',1),m('miroir',0),m('reseau',2)])
  assert.throws(()=>realiser(epingle,[mod]),/épingles/);
assert.throws(()=>realiser(primitiveScene('cube'),[]),/Attributs/);
assert.throws(()=>realiser(plan,Array(17).fill(m('miroir',0))),/16 modificateurs/);
assert.throws(()=>realiser(plan,[m('inconnu',0,false)]),/type inconnu/);
assert.throws(()=>realiser({...plan,attributs:{...plan.attributs,prochain:1e9}},[m('miroir',0)]),/identifiants/);
const degenere={...plan,faces:Uint32Array.from([0,1,1])};
degenere.attributs=creerAttributs(degenere);
assert.throws(()=>realiser(degenere,[m('subdiviser',1)]),/ambiguë/);

const dense=preparer('plan'),champ=dense.attributs.champs.find(c=>c.nom==='coins_vecteur');
dense.attributs.champs=Array.from({length:32},(_,i)=>({...champ,nom:'v'+i}));
const allocations=[];
contexte.Float64Array=new Proxy(Float64Array,{construct(C,args){
  if(typeof args[0]==='number')allocations.push(args[0]);
  return new C(...args);
}});
assert.throws(()=>realiser(dense,Array(3).fill(m('subdiviser',2))),/16 Mio/);
assert(!allocations.includes(72),'aucun champ vectoriel alloué au premier niveau avant vérification du plafond');
console.log('Pile avec attributs vérifiée sur plan et cube, quatre domaines, trois types et UV.');
