const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=['rendu','animation','modificateurs','uv','texture','scene','formats'].map(n=>
  fs.readFileSync(path.join(__dirname,'..','studio',n+'.js'),'utf8')).join('\n');
const {primitiveScene,objetScene,lireScene,evaluerScene,exporterMaillage}=vm.runInThisContext(
  '(()=>{'+source+'\nreturn {primitiveScene,objetScene,lireScene,evaluerScene,exporterMaillage}})()');

function lireOBJ(texte){
  const groupes=[],v=[],vt=[],vn=[],f=[];
  for(const ligne of texte.trimEnd().split('\n')){
    const [mot,...champs]=ligne.split(' ');
    if(mot==='#')continue;
    if(mot==='g'){
      assert.match(champs.join(' '),/^[a-zA-Z0-9_-]+$/);
      groupes.push(champs[0]);
    }else if(mot==='f'){
      assert.equal(champs.length,3);
      f.push(champs.map(coin=>{
        const [p,t,n]=coin.split('/').map(Number);
        assert(p>0&&p<=v.length);
        assert(t>=0&&t<=vt.length);
        assert(n>0&&n<=vn.length);
        return [p,t,n];
      }));
    }else{
      const tableau={v,vt,vn}[mot];
      assert(tableau,'entrée OBJ inconnue '+mot);
      assert.equal(champs.length,mot==='vt'?2:3);
      const valeurs=champs.map(Number);
      assert(valeurs.every(Number.isFinite));
      tableau.push(valeurs);
    }
  }
  return {groupes,v,vt,vn,f};
}

function lireSTL(octets){
  assert(octets instanceof Uint8Array);
  const b=Buffer.from(octets),n=b.readUInt32LE(80);
  assert.match(b.toString('ascii',0,80),/^Galbe - mm, Z haut/);
  assert.equal(b.length,84+50*n);
  return Array.from({length:n},(_,i)=>{
    const p=84+50*i;
    assert.equal(b.readUInt16LE(p+48),0);
    const triplet=j=>Array.from({length:3},(_,k)=>b.readFloatLE(p+4*(3*j+k)));
    const [normale,a,c,d]=Array.from({length:4},(_,j)=>triplet(j));
    const u=c.map((x,k)=>x-a[k]),v=d.map((x,k)=>x-a[k]);
    const croix=u.map((_,k)=>u[(k+1)%3]*v[(k+2)%3]-u[(k+2)%3]*v[(k+1)%3]);
    const l=Math.hypot(...croix);
    assert(l>0&&croix.every((x,k)=>Math.abs(normale[k]-x/l)<1e-6));
    return {normale,sommets:[a,c,d]};
  });
}

function bornes(v){
  const min=[Infinity,Infinity,Infinity], max=[-Infinity,-Infinity,-Infinity];
  for(const p of v)p.forEach((x,j)=>{min[j]=Math.min(min[j],x);max[j]=Math.max(max[j],x)});
  return [min,max];
}

const plan=objetScene(1,'Étage\nmtllib danger \\ #',primitiveScene('plan'));
plan.base.uv=new Float32Array([0,0,1,0,1,1, .25,.75,1,1,0,1]);
plan.base.coutures=new Uint8Array(6);
plan.p=[100,200,30];
const cube=objetScene(2,'Etage',primitiveScene('cube'));
cube.pile=[{type:'reseau',axe:'x',valeur:2,actif:true}];
const parent=objetScene(3,'Caché',primitiveScene('cube'));
parent.visible=false;
parent.cles=[0,2].map(t=>({t,p:[0,0,10*t],r:[0,0,0],s:[1,1,1]}));
plan.parent=3;
const vue={az:0,el:0,zoom:1,mid:[0,0,0],diam:40,pan:[0,0],t:1,soleil:0,fond:'studio',largeur:512};
const scene={galbeScene:2,actif:1,objets:[plan,cube,parent],vue};

const obj=lireOBJ(exporterMaillage(scene,'obj'));
assert.deepEqual(obj.groupes,['Etage_mtllib_danger__1','Etage_2']);
assert.deepEqual(bornes(obj.v.slice(0,4)),[[85,185,40],[115,215,40]]);
assert.equal(obj.f.length,26);
assert.deepEqual(obj.vt.map(x=>x.join(',')),['0,0','1,0','1,1','0.25,0.75','1,1','0,1']);
assert.deepEqual(obj.vn.slice(0,6),Array.from({length:6},()=>[0,0,1]));
assert.deepEqual(obj.f.slice(0,3),[
  [[1,1,1],[2,2,2],[3,3,3]],[[1,4,4],[3,5,5],[4,6,6]],[[8,0,7],[7,0,8],[6,0,9]]
]);
const stl=lireSTL(exporterMaillage(scene,'stl',2));
assert.equal(stl.length,26);
assert.deepEqual(stl[0],{normale:[0,0,1],sommets:[[85,185,50],[115,185,50],[115,215,50]]});
assert.deepEqual(bornes(stl.slice(2).flatMap(f=>f.sommets)),[[-15,-15,-15],[49.5,15,15]]);
assert.equal(lireOBJ(exporterMaillage(scene,'obj',0)).v[0][2],30);
assert.equal(lireSTL(exporterMaillage(scene,'stl'))[0].sommets[0][2],40);

for(const fichier of fs.readdirSync(path.join(__dirname,'..','examples')).filter(n=>n.endsWith('.galbescene'))){
  const s=lireScene(fs.readFileSync(path.join(__dirname,'..','examples',fichier),'utf8'));
  const objets=evaluerScene(s,s.vue?.t??0),triangles=objets.reduce((n,m)=>n+m.faces.length/3,0);
  const o=lireOBJ(exporterMaillage(s,'obj'));
  const t=lireSTL(exporterMaillage(s,'stl'));
  assert.equal(o.groupes.length,objets.length,fichier);
  assert.equal(o.f.length,triangles,fichier);
  assert.equal(t.length,triangles,fichier);
  assert.deepEqual(bornes(o.v),bornes(objets.flatMap(m=>Array.from({length:m.pos.length/3},(_,i)=>
    Array.from(m.pos.subarray(3*i,3*i+3))))),fichier);
}

for(const t of [-1,11,NaN,Infinity,'1',null])assert.throws(()=>exporterMaillage(scene,'obj',t),/Temps/);
assert.throws(()=>exporterMaillage(scene,'glb'),/Format/);
assert.throws(()=>exporterMaillage({galbeScene:1,actif:0,objets:[]},'stl'),/aucun objet visible/);
assert.throws(()=>exporterMaillage({galbeScene:1,actif:3,objets:[parent]},'obj'),/aucun objet visible/);
const mauvaisUV={...plan,base:{...plan.base,uv:plan.base.uv.map(()=>Infinity)}};
assert.throws(()=>exporterMaillage({...scene,objets:[mauvaisUV,cube,parent]},'obj'),/UV/);
const precision={...cube,p:[999999,0,0],s:[.001,.001,.001],pile:[]};
assert.throws(()=>exporterMaillage({galbeScene:1,actif:2,objets:[precision]},'stl'),/précision/);
const dense=objetScene(1,'Dense',primitiveScene('tore',128));
assert.throws(()=>exporterMaillage({galbeScene:1,actif:1,objets:Array.from({length:13},(_,i)=>({...dense,id:i+1}))},'stl'),/200 000/);
console.log('OBJ et STL OK, exemples, mm Z haut, UV, normales, animation, modificateurs et limites.');
