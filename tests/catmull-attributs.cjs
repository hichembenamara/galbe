const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['rendu','animation','modificateurs','operations','uv','scene','elements','boucles','attributs','trianguler','polygones','import','catmull'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});
const wasm=fs.readFileSync(process.env.GALBE_WASM||__dirname+'/../dist/galbe.wasm');
vm.runInThisContext(fs.readFileSync(__dirname+'/../portable/moteur.js','utf8').replace('/*WASM*/',wasm.toString('base64')));



for(const obj of [false,true]){
  const source=obj?lireOBJ(`v 0 0 0
v 4 0 0
v 4 4 0
v 0 4 0
f 1 2 3 4`,true):primitiveScene('plan');
  const base=projeterUV(source,'xy');
  base.attributs=source.attributs??creerAttributs(base,10);
  const a=base.attributs,topo=quadsBoucles(base),coin=topo.oppose.indexOf(-1);
  const diag=topo.oppose.findIndex(o=>o>=0);
  base.coutures[coin]=1;
  const ajouter=(nom,mode,type,valeurs)=>a.champs.push({nom,mode,type,valeurs});
  const bord=Float64Array.from(a.aretes,(_,i)=>i===topo.coins[coin]?7:0);
  ajouter('bord','aretes','nombre',bord);
  ajouter('region','faces','nombre',Float64Array.of(9,9));
  const masque=Uint8Array.from(a.sommets,(_,i)=>+(i!==0));
  ajouter('choix','sommets','selection',masque);
  const x=new Float64Array(a.sommets.length);
  base.faces.forEach((v,i)=>x[v]=base.uv[2*i]);
  ajouter('x','sommets','nombre',x);
  ajouter('selection des coins','coins','selection',Uint8Array.from(base.faces,i=>masque[i]));
  ajouter('UV:Copie','coins','vecteur',Float64Array.from({length:3*base.faces.length},(_,i)=>{
    const coin=Math.floor(i/3),k=i%3;
    return k===2?base.coutures[coin]:base.uv[2*coin+k];
  }));
  const avant=structuredClone(base);
  for(const n of [1,2]){
    const sortie=subdiviserCatmull(base,n,[],1).base,at=sortie.attributs;
    verifierAttributs(sortie,false,true);
    assert.deepEqual(at.sommets.slice(0,x.length),a.sommets);
    for(const mode of ['sommets','faces','aretes','coins'])
      assert.ok(at[mode].slice(mode==='sommets'?x.length:0).every(v=>v>=a.prochain));
    assert.deepEqual(base,avant);
    const lire=(nom,mode)=>champAttribut(sortie,nom,mode).valeurs;
    const copie=lire('UV:Copie','coins'),champX=lire('x','sommets'),choix=lire('choix','sommets');
    const coinsChoisis=lire('selection des coins','coins');
    assert.equal(lire('bord','aretes').filter(v=>v===7).length,2**n);
    assert.ok(lire('bord','aretes').every(v=>v===7||v===0));
    assert.ok(lire('region','faces').every(v=>v===9));
    assert.equal(choix[8],0);
    for(const [i,v] of sortie.faces.entries()){
      assert.deepEqual([...copie.slice(3*i,3*i+3)],[sortie.uv[2*i],sortie.uv[2*i+1],sortie.coutures[i]]);
      assert.equal(champX[v],sortie.uv[2*i]);
      assert.equal(choix[v],coinsChoisis[i]);
    }
  }
  for(const [nom,mode,i] of [['bord','aretes',topo.coins[diag]],['region','faces',1],
      ['selection des coins','coins',diag],['UV:Copie','coins',3*diag+2]]){
    const copie=structuredClone(base),v=champAttribut(copie,nom,mode).valeurs;
    v[i]=v[i]===0?1:0;
    assert.throws(()=>subdiviserCatmull(copie,1,[],1),/diagonale/);
  }
}
const disque=primitiveScene('disque',128);
disque.attributs=creerAttributs(disque);
for(let i=0;i<24;i++)disque.attributs.champs.push({nom:'Vecteur '+i,mode:'coins',type:'vecteur',
  valeurs:new Float64Array(3*disque.faces.length)});
assert.throws(()=>subdiviserCatmull(disque,3,[]),/16 Mio/);
console.log('Champs V7 Catmull-Clark : IDs, quatre domaines, carte secondaire, sélections et refus OK.');
