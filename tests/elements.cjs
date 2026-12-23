const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['rendu','animation','modificateurs','operations','uv','scene','camera','elements'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),{filename:nom+'.js'});
const proche=(a,b,e=1e-9)=>a.forEach((x,i)=>assert(Math.abs(x-b[i])<=e,a+' ≠ '+b));

// Topologie : le plan a 4 arêtes de bord et une diagonale partagée par ses deux triangles.
const plan=projeterUV(primitiveScene('plan'),'xy'),tp=topologieElements(plan);
assert(tp.aretes instanceof Uint32Array&&tp.coins instanceof Uint32Array);
assert.equal(tp.aretes.length,10);assert.equal(tp.coins.length,plan.faces.length);
for(let i=0;i<plan.faces.length;i++){
  const a=plan.faces[i],b=plan.faces[suivantUV(i)],n=tp.coins[i];
  assert.deepEqual([tp.aretes[2*n],tp.aretes[2*n+1]],[Math.min(a,b),Math.max(a,b)]);
}
assert.deepEqual([...tp.coins.slice(0,3)],[0,1,2]);
assert.equal(new Set(tp.coins).size,5);
const cube=primitiveScene('cube'),tc=topologieElements(cube);
const orphelin=topologieElements({...cube,pos:new Float64Array([...cube.pos,1,2,3])});
assert.deepEqual(sommetsElements(orphelin,'sommets',[8]),[8]);
assert.equal(tc.aretes.length/2,18);
assert.equal(new Set(Array.from({length:18},(_,i)=>tc.aretes[2*i]+','+tc.aretes[2*i+1])).size,18);

// Sélection : sommets uniques, un sommet commun à deux arêtes n'apparaît qu'une fois.
const commun=tp.aretes[0],voisines=[...Array(5).keys()].filter(n=>tp.aretes[2*n]===commun||tp.aretes[2*n+1]===commun);
assert(voisines.length>=2);
const choisis=sommetsElements(tp,'aretes',voisines);
assert.equal(new Set(choisis).size,choisis.length);assert.equal(choisis.filter(v=>v===commun).length,1);
assert.deepEqual(sommetsElements(tp,'sommets',[2,0,2]),[2,0]);
assert.deepEqual(sommetsElements(tp,'aretes',[]),[]);
for(const [mode,sel] of [['faces',[0]],['aretes',[5]],['aretes',[-1]],['aretes',[.5]],['sommets',[4]],['sommets','0']])
  assert.throws(()=>sommetsElements(tp,mode,sel));

// Translation : sommet commun déplacé une seule fois, base d'origine intacte, faces et UV partagés.
const avant=Float64Array.from(plan.pos),bouge=translaterElements(plan,[...choisis,commun],[1,2,3]);
assert.deepEqual(plan.pos,avant);
assert(bouge.faces===plan.faces&&bouge.uv===plan.uv&&bouge.coutures===plan.coutures);
for(let v=0;v<plan.pos.length/3;v++)
  proche([...bouge.pos.slice(3*v,3*v+3)],[0,1,2].map(k=>avant[3*v+k]+(choisis.includes(v)?[1,2,3][k]:0)));
assert.deepEqual(Object.keys(translaterElements(cube,[0],[0,0,1])),['pos','faces']);
for(const [s,d] of [[[0],[NaN,0,0]],[[0],[0,0]],[[0],[0,0,Infinity]],[[4],[0,0,1]],[[-1],[0,0,1]],[[.5],[0,0,1]],[[0],[2e6,0,0]]])
  assert.throws(()=>translaterElements(plan,s,d));
const tri={pos:new Float64Array([0,0,0,2,0,0,1,1,0]),faces:new Uint32Array([0,1,2])};
assert.throws(()=>translaterElements(tri,[2],[0,-1,0]),/aplati/);
assert.throws(()=>translaterElements(tri,[1],[-2,0,0]),/aplati/);
assert.equal(translaterElements(tri,[0,1,2],[5,5,5]).pos[8],5);

// Glissement : parent animé à échelle non uniforme, enfant tourné. Preuve par la scène évaluée et projetée.
const parent={...objetScene(1,'Parent',cube),cles:[
  {t:0,p:[0,0,0],r:[0,0,0],s:[1,1,1]},{t:2,p:[30,-10,5],r:[20,40,90],s:[2,1,3]}]};
const enfant={...objetScene(2,'Enfant',cube),parent:1,p:[4,5,6],r:[10,25,30],s:[1,.5,2]};
const scene={galbeScene:1,actif:2,objets:[parent,enfant]};
const cam=projection(640,480,{az:.7,el:.4,zoom:1.3,pan:[.1,-.2]},[1,2,3],80);
const ecran=(s,t,v)=>{const e=evaluerScene(s,t).find(o=>o.id===2);return cam.projeter([...e.pos.slice(3*v,3*v+3)])};
const deplacer=d=>({...scene,objets:[parent,{...enfant,base:translaterElements(cube,[0],d)}]});
for(const t of [0,.8,2]){
  const d=deltaElements(scene,t,cam,37,-21,''),a=ecran(scene,t,0),b=ecran(deplacer(d),t,0);
  proche([b[0]-a[0],b[1]-a[1],b[2]-a[2]],[37,-21,0],1e-6);
  for(const [k,axe] of ['x','y','z'].entries()){
    const l=deltaElements(scene,t,cam,37,-21,axe);
    assert.deepEqual(l.map((x,j)=>j===k||x===0),[true,true,true]);
    // Le déplacement à l'écran est la projection du glissement sur la direction de l'axe à l'écran.
    const u=ecran(deplacer([0,1,2].map(j=>+(j===k))),t,0).map((x,j)=>x-a[j]),c=ecran(deplacer(l),t,0);
    const q=(37*u[0]-21*u[1])/(u[0]*u[0]+u[1]*u[1]);
    proche([c[0]-a[0],c[1]-a[1]],[q*u[0],q*u[1]],1e-6);
  }
}
// L'animation compte : le même glissement ne donne pas le même déplacement local à t=0 et à t=2.
assert(Math.abs(deltaElements(scene,0,cam,37,-21,'')[0]-deltaElements(scene,2,cam,37,-21,'')[0])>1e-3);
assert.deepEqual(deltaElements(scene,1,cam,0,0,''),[0,0,0]);

const seul={galbeScene:1,actif:1,objets:[objetScene(1,'Seul',cube)]},face=projection(640,480,{az:0,el:0,zoom:1,pan:[0,0]},[0,0,0],80);
proche(deltaElements(seul,0,face,face.unit,0,'x'),[1,0,0]);
proche(deltaElements(seul,0,face,0,face.unit,'z'),[0,0,-1]);
assert.throws(()=>deltaElements(seul,0,face,10,10,'y'),/vu de bout/);
const ecrase={...seul,objets:[{...seul.objets[0],s:[1e-200,1,1]},{...objetScene(2,'Fils',cube),parent:1,s:[1e-200,1,1]}],actif:2};
assert.throws(()=>deltaElements(ecrase,0,face,10,10,''),/singulière/);
for(const args of [[seul,NaN,face,1,1,''],[seul,0,face,Infinity,1,''],[seul,0,face,1,1,'w'],[seul,0,{},1,1,''],[{...seul,actif:9},0,face,1,1,'']])
  assert.throws(()=>deltaElements(...args));
console.log('elements : ok');
