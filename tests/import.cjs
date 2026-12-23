const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=['rendu','animation','modificateurs','uv','texture','scene','formats','import'].map(n=>
  fs.readFileSync(path.join(__dirname,'..','studio',n+'.js'),'utf8')).join('\n');
const {primitiveScene,objetScene,lireScene,evaluerScene,exporterMaillage,lireOBJ,lireSTL}=vm.runInThisContext(
  '(()=>{'+source+'\nreturn {primitiveScene,objetScene,lireScene,evaluerScene,exporterMaillage,lireOBJ,lireSTL}})()');

const plan=objetScene(1,'UV avant',primitiveScene('plan'));
plan.base.uv=new Float32Array([0,0,1,0,1,1,.25,.75,1,1,0,1]);
plan.base.coutures=new Uint8Array(6);
const nu=objetScene(2,'Sans UV',primitiveScene('plan'));
nu.p=[40,0,0];
const dernier=objetScene(3,'UV après',primitiveScene('plan'));
dernier.base.uv=plan.base.uv.map(x=>.125+x);
dernier.base.coutures=new Uint8Array(6);
dernier.p=[80,0,0];
const scene={galbeScene:2,actif:1,objets:[plan,nu,dernier]};
const attendus=evaluerScene(scene,0);
const obj=lireOBJ(exporterMaillage(scene,'obj'));
assert.deepEqual([...obj.pos],attendus.flatMap(o=>[...o.pos]));
assert.deepEqual([...obj.faces],attendus.flatMap((o,i)=>[...o.faces].map(x=>x+4*i)));
assert.deepEqual([...obj.uv],[...plan.base.uv,...Array(12).fill(0),...dernier.base.uv]);
assert.deepEqual([...obj.coutures],[0,0,1,1,0,0,0,0,0,0,0,0,0,0,1,1,0,0]);

const stl=exporterMaillage(scene,'stl');
stl.set(Buffer.from('solid'));
const paquet=Buffer.concat([Buffer.alloc(7),stl,Buffer.alloc(2)]);
const binaire=lireSTL(paquet.subarray(7,-2));
assert.deepEqual([...binaire.pos],[...obj.pos]);
assert.deepEqual([...binaire.faces],[...obj.faces]);
assert.deepEqual(binaire.norm,obj.norm);

const ascii=`solid Plan
 facet normal 0 0 1
  outer loop
   vertex 0 0 0
   vertex 1 0 0
   vertex 1 1 0
  endloop
 endfacet

 facet normal 0 0 1
  outer loop
   vertex -0 0 0
   vertex 1 1 0
   vertex 0 1 0
  endloop
 endfacet
endsolid Plan`;
const lireASCII=texte=>lireSTL(Buffer.from(texte));
const planASCII=lireASCII(ascii.replace('outer loop','outer\tloop').replaceAll('\n','\r\n'));
assert.deepEqual([...planASCII.faces],[0,1,2,0,2,3]);
assert.equal(planASCII.pos.length,12);
assert.deepEqual(planASCII.size,[1,1,0]);

const legacy='v 0 0 0\nv 1 0 0\nv 0 1 0\n';
assert.deepEqual([...lireOBJ(legacy+'f -3 -2 -1 # surface').faces],[0,1,2]);
assert.equal(lireOBJ(legacy+'f 1 2 3').uv,undefined);
for(const face of ['f 1 2 99','f 0 2 3','f -4 2 3','f 1/1 2 3','f 1//1 2 3','f 1/ 2 3','f 1 2 3 2'])
  assert.throws(()=>lireOBJ(legacy+face),/OBJ/);
assert.throws(()=>lireOBJ(legacy+'f 1 1 3'),/dégénéré/);
assert.throws(()=>lireOBJ(legacy+'v NaN 0 0\nf 1 2 3'),/Coordonnée/);
assert.throws(()=>lireOBJ(legacy+'mtllib distant.mtl\nf 1 2 3'),/Directive/);
assert.throws(()=>lireSTL(stl.subarray(0,-1)),/STL/);
const corrompu=stl.slice();
new DataView(corrompu.buffer).setFloat32(96,Infinity,true);
assert.throws(()=>lireSTL(corrompu),/Coordonnée STL/);
assert.throws(()=>lireASCII(ascii.replace('vertex 1 0 0','vertex 0 0 0')),/dégénéré/);
assert.throws(()=>lireASCII(ascii.replace('endfacet','')),/Structure STL/);
const exemples=path.join(__dirname,'..','examples');
for(const nom of fs.readdirSync(exemples).filter(n=>n.endsWith('.galbescene'))){
  const scene=lireScene(fs.readFileSync(path.join(exemples,nom),'utf8'));
  const modeles=evaluerScene(scene,scene.vue?.t??0);
  const obj=lireOBJ(exporterMaillage(scene,'obj')),stl=lireSTL(exporterMaillage(scene,'stl'));
  assert.equal(obj.faces.length,stl.faces.length,nom);
  let i=0;
  for(const {pos,faces} of modeles)for(const coin of faces){
    for(let axe=0;axe<3;axe++){
      const n=pos[3*coin+axe];
      assert(obj.pos[3*obj.faces[i]+axe]===n,nom);
      assert(stl.pos[3*stl.faces[i]+axe]===Math.fround(n),nom);
    }
    i++;
  }
}
console.log('Import OBJ et STL OK, UV mixtes, coutures, soudure et entrées invalides.');
