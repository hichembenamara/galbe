const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const nom of ['rendu','animation','modificateurs','uv','scene','plateau','glb','conteneur-glb','instances'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+nom+(nom==='instances'?'.cjs':'.js'),'utf8'));

const source=objetScene(1,'Tore',primitiveScene('tore',32));
Object.assign(source,{p:[12,-41,11],s:[2,3,4],r:[0,0,90]});
const voisin=objetScene(2,'Autre',primitiveScene('cube'));
voisin.parent=1;
const plateau={lumieres:[{type:'point',nom:'Studio',position:[0,20,30],rgb:[255,200,30],intensite:1}]};
const scene={galbeScene:11,prochainObjet:3,objets:[source,voisin],actif:2,plateau};
const initiale=structuredClone(scene);
const req={action:'instancier',objet:1};
const grille=Object.freeze({nombre:Object.freeze([10,10,10]),pas:Object.freeze([25,-60,80])});
const serie=instancierGLB(scene,{...req,grille});
const {doc,acces}=lireConteneurGLB(serie.donnees);
const [primitive]=doc.meshes[0].primitives;
const n=doc.accessors[primitive.indices].count/3;
assert.equal(n,1024);
assert.deepEqual(serie.rapport,{action:'instancier',objet:1,instances:1000,triangles:1024000,
  trianglesUniques:1024,octets:serie.donnees.length});
assert.equal(doc.meshes.length,1);
assert.deepEqual(doc.scenes[0].nodes,Array.from({length:1000},(_,i)=>i));
assert.equal(doc.nodes.length,1000);
assert(doc.nodes.every(node=>node.mesh===0&&node.children===undefined));
assert.equal(doc.extensions?.KHR_lights_punctual,undefined);
assert.equal(doc.materials.length,1);

const xyz=acces(primitive.attributes.POSITION,'VEC3',[5126]);
// Sur l'équateur, (20,0,0) local devient (12,-1,11) mm après échelle, rotation et translation.
let equateur=-1;
for(let i=0;i<xyz.length;i+=3)
  if([.012,.011,.001].every((v,k)=>Math.abs(xyz[i+k]-v)<1e-8)){equateur=i;break}
assert(equateur>=0);
function verifierPoint(node,mm){
  const [x,y,z]=node.translation.map((d,k)=>(xyz[equateur+k]+d)*1000);
  [x,-z,y].forEach((v,k)=>assert(Math.abs(v-mm[k])<1e-4));
}
for(const [i,point] of [[0,[12,-1,11]],[1,[37,-1,11]],[10,[12,-61,11]],
                         [100,[12,-1,91]],[999,[237,-541,731]]])
  verifierPoint(doc.nodes[i],point);
const translations=Object.freeze([Object.freeze([333,-222,-111]),Object.freeze([-98,42,6])]);
const liste=lireConteneurGLB(instancierGLB(scene,{...req,translations}).donnees);
verifierPoint(liste.doc.nodes[0],[345,-223,-100]);
verifierPoint(liste.doc.nodes[1],[-86,41,17]);

const une=instancierGLB(scene,{...req,translations:[[0,0,0]]});
function bin(octets){return octets.subarray(28+new DataView(octets.buffer,octets.byteOffset).getUint32(12,true))}
assert.deepEqual(bin(serie.donnees),bin(une.donnees));
assert(serie.donnees.length-une.donnees.length<1000*100);
assert.deepEqual(scene,initiale);

const bicolore={...voisin,parent:0,matieres:[{nom:'Acier',rgb:[50,60,70],rough:.4,metal:.9}],
  affectation:Uint8Array.from({length:12},(_,i)=>i%2)};
const deuxMatieres=instancierGLB({...scene,objets:[source,bicolore]},{...req,objet:2,translations});
const docMatieres=lireConteneurGLB(deuxMatieres.donnees).doc;
assert.equal(docMatieres.meshes.length,1);
assert.deepEqual(docMatieres.meshes[0].primitives.map(p=>docMatieres.accessors[p.indices].count),[18,18]);
assert.equal(deuxMatieres.rapport.triangles,24);
const avecPile={...voisin,parent:0,pile:[{type:'reseau',axe:'x',valeur:3,actif:true}]};
const troisCubes={...scene,objets:[source,avecPile]};
assert.throws(()=>instancierGLB(troisCubes,{...req,objet:2,translations,maxTriangles:71}),/Budget/);
assert.equal(instancierGLB(troisCubes,{...req,objet:2,translations,maxTriangles:72}).rapport.trianglesUniques,36);

const dixMille={nombre:[100,100,1],pas:[1,1,1]};
assert.throws(()=>instancierGLB(scene,{...req,grille:dixMille}),/Budget/);
const maximum=instancierGLB(scene,{...req,grille:dixMille,maxTriangles:10240000});
assert.equal(maximum.rapport.instances,10000);
assert.equal(maximum.rapport.triangles,10240000);
assert.deepEqual(bin(maximum.donnees),bin(une.donnees));
for(const [q,erreur] of [
  [{autre:true,grille},/Requête/],[{action:'exporter',grille},/Requête/],[{objet:0,grille},/identifiant/],
  [{objet:3,grille},/visible/],[{objet:2,grille},/racine/],[{},/soit/],[{grille,translations:[]},/soit/],
  [{grille:{...grille,inconnu:1}},/Grille/],[{grille:{...grille,nombre:[1,2.5,2]}},/Grille/],
  [{grille:{...grille,nombre:[100,101,1]}},/10 000/],[{grille:{...grille,pas:[0,0,NaN]}},/Grille/],
  [{grille:{nombre:[1,1,3],pas:[0,0,8e5]}},/Translation/],[{translations:[]},/translations/],
  [{translations:Array(10001)},/10 000/],[{translations:[[,0,0]]},/Translation/],
  [{translations:[[0,0,Infinity]]},/Translation/],[{translations:[[0,0,1e6]]},/bornes/],
  [{grille,maxTriangles:1023999},/Budget/],[{grille,maxTriangles:50000001},/maxTriangles/],
  [{grille,maxTriangles:null},/maxTriangles/]
])assert.throws(()=>instancierGLB(scene,{...req,...q}),erreur);
for(const [changement,erreur] of [
  [{visible:false},/visible/],[{cles:[{t:0,p:source.p,s:source.s,r:source.r}]},/statique/],
  [{mouvement:{}},/statique/],[{formes:[{}]},/statique/],[{squelette:{}},/rigide/],[{pilotes:[{}]},/statique/],
  [{generateur:{ids:[1,2]}},/graphe/]
])assert.throws(()=>instancierGLB({...scene,objets:[{...source,...changement},voisin]},{...req,grille}),erreur);
assert.throws(()=>instancierGLB({...scene,objets:[source,{...voisin,generateur:{ids:[2,1]}}]},{...req,grille}),/graphe/);
assert.throws(()=>instancierGLB({...scene,objets:Array(65).fill(source)},{...req,grille}),/nombre/);
assert.deepEqual(scene,initiale);
console.log('Grande série OK : 1 000 instances, 1 024 000 triangles, GLB '+serie.donnees.length+
  ' octets dont '+bin(serie.donnees).length+' de BIN partagé. Limites et refus vérifiés.');
