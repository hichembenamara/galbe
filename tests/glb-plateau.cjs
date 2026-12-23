const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const ctx={};
for(const nom of ['scene','mouvement','ossements','camera','normales','glb'])
  vm.runInNewContext(fs.readFileSync(__dirname+'/../studio/'+nom+'.js','utf8'),ctx);

function lire(objets,hierarchie,plateau){
  const glb=Buffer.from(ctx.exporterGLB(objets,hierarchie,plateau)),n=glb.readUInt32LE(12);
  const doc=JSON.parse(glb.toString('ascii',20,20+n));
  function valeurs(id){
    const a=doc.accessors[id],v=doc.bufferViews[a.bufferView],offset=28+n+v.byteOffset;
    const [taille,lecture]={5121:[1,'readUInt8'],5123:[2,'readUInt16LE'],5125:[4,'readUInt32LE'],5126:[4,'readFloatLE']}[a.componentType];
    return Array.from({length:v.byteLength/taille},(_,i)=>glb[lecture](offset+i*taille));
  }
  return {glb,doc,valeurs};
}
function proches(a,b){
  assert.equal(a.length,b.length);
  a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<1e-8,`${v} au lieu de ${b[i]}`));
}
const nu={nom:'Panneau',base:{},pile:[],p:[0,0,0],r:[0,0,0],s:[1,1,1],cles:[],
  pos:Float64Array.of(0,0,0,100,0,0,100,100,0,0,100,0,50,50,0),
  faces:Uint32Array.of(0,1,4,1,2,4,2,3,4,3,0,4),metal:0,rough:.4,rgb:[255,255,255]};
nu.uv=Float32Array.from(Array.from(nu.faces).flatMap(i=>[nu.pos[3*i]/100,nu.pos[3*i+1]/100]));
const camera={nom:'Profil',position:[100,-200,300],cible:[100,300,300],roulis:90,focale:40,capteur:32};
const soleil={nom:'Jour',type:'soleil',rgb:[128,255,0],intensite:1600,position:[1,2,300],cible:[1,2,0]};
const point={nom:'Ampoule',type:'point',rgb:[255,255,255],intensite:20,position:[100,50,10]};
const spot={nom:'Spot',type:'spot',rgb:[0,0,255],intensite:12.5,position:[0,0,0],cible:[1,2,3],interieur:15,exterieur:45};
const plateau={camera,lumieres:[soleil,point,spot],environnement:{rgb:[40,50,60],intensite:1,sol:true}};
const {doc}=lire([nu],undefined,plateau);
const parNom=nom=>doc.nodes.find(n=>n.name===nom);
assert.deepEqual(doc.scenes[0].nodes,[0,1,2,3,4]);
assert.equal(doc.meshes.length,1);
assert.deepEqual(lire([nu],undefined,{environnement:plateau.environnement,lumieres:[]}).glb,lire([nu]).glb);
assert.deepEqual(doc.extensionsUsed,['KHR_lights_punctual']);
const projection=doc.cameras[parNom(camera.nom).camera].perspective;
proches([projection.aspectRatio,projection.yfov,projection.znear],[4/3,2*Math.atan(.3),.000001]);
const m=parNom(camera.nom).matrix;
proches(m,[0,1,0,0,-1,0,0,0,0,0,1,0,.1,.3,.2,1]);
// Projection glTF d’un point à 200 mm devant l’objectif, 40 mm à droite et 20 mm en haut de l’image.
const delta=[.08,.34,0].map((v,i)=>v-m[12+i]);
const local=[0,4,8].map(j=>delta.reduce((s,v,i)=>s+v*m[j+i],0));
const f=150/Math.tan(projection.yfov/2);
proches([200-f*local[0]/local[2],150+f*local[1]/local[2]],[300,100]);
const lum=(l)=>doc.extensions.KHR_lights_punctual.lights[parNom(l.nom).extensions.KHR_lights_punctual.light];
assert.deepEqual(lum(soleil),{name:soleil.nom,type:'directional',color:[.215861,1,0],intensity:1600});
assert.deepEqual(lum(point),{name:point.nom,type:'point',color:[1,1,1],intensity:20});
assert.deepEqual(parNom(point.nom).translation,[.1,.01,-.05]);
assert.deepEqual(lum(spot),{name:spot.nom,type:'spot',color:[0,0,1],intensity:12.5,
  spot:{innerConeAngle:Math.PI/12,outerConeAngle:Math.PI/4}});
proches(parNom(soleil.nom).matrix.slice(8,11),[0,1,0]);
proches(parNom(spot.nom).matrix.slice(8,11),[-1,-3,2].map(v=>v/Math.sqrt(14)));

const carte={largeur:1,hauteur:1,pixels:Uint8Array.of(128,128,255)};
const matieres=[{nom:'Cuivre',rgb:[255,128,0],metal:1,rough:.3},{nom:'Email',rgb:[128,0,255],metal:0,rough:.2}];
const colore={...nu,texture:carte,carteNormale:carte,matieres,affectation:Uint8Array.of(1,0,1,2)};
const variante={...colore,affectation:Uint8Array.of(2,2,2,2)};
const autre={...colore,matieres:[{...matieres[0],rough:1},matieres[1]]};
const copie={...colore,nom:'Copie',matieres:structuredClone(matieres),affectation:colore.affectation.slice()};
const instances=lire([colore,copie,variante,autre],()=>{});
assert.deepEqual(instances.doc.nodes.map(n=>n.mesh),[0,0,1,2]);
assert.deepEqual(instances.doc.meshes[1].primitives.map(p=>instances.doc.materials[p.material].name),['Email']);
assert.equal(instances.doc.materials[instances.doc.meshes[2].primitives[0].material].normalTexture.index,1);
const pli={nom:'Pli',indices:Uint32Array.of(4),delta:Float64Array.of(0,0,30),poids:.25};
const os={nom:'Axe',parent:-1,tete:[0,0,0],queue:[0,0,50],cles:[]};
const rig={os:[os],ik:[],indices:new Uint8Array(20),poids:Float32Array.from({length:20},(_,i)=>i%4?0:1)};
const objet={...colore,formes:[pli],squelette:rig};
const avant=structuredClone({objet,plateau});
const peau=lire([objet],()=>{},plateau);
assert.deepEqual({objet,plateau},avant);
const classique=lire([{...objet,matieres:undefined,affectation:undefined}],()=>{});
const ref=classique.doc.meshes[0].primitives[0],indices=classique.valeurs(ref.indices);
const [mesh]=peau.doc.meshes;
assert.deepEqual(mesh.extras.targetNames,['Pli']);
const porteur=peau.doc.nodes.find(n=>n.skin===0);
assert.equal(porteur.mesh,0);
assert.deepEqual(porteur.weights,[.25]);
assert.equal(peau.doc.nodes[peau.doc.skins[0].skeleton].name,os.nom);
assert.equal(mesh.primitives.length,3);
for(const [i,p] of mesh.primitives.entries()){
  const material=peau.doc.materials[p.material];
  assert.equal(material.name,[nu.nom,'Cuivre','Email'][i]);
  assert.equal(material.normalTexture?.index,i===0?1:undefined);
  assert.equal(material.pbrMetallicRoughness.baseColorTexture?.index,i===0?0:undefined);
  if(i===1)assert.deepEqual(material.pbrMetallicRoughness,{baseColorFactor:[1,.215861,0,1],metallicFactor:1,roughnessFactor:.3});
  const coins=indices.filter((_,k)=>objet.affectation[Math.floor(k/3)]===i);
  assert.deepEqual(peau.valeurs(p.indices),coins);
  assert.deepEqual(p.attributes,mesh.primitives[0].attributes);
  assert.deepEqual(p.targets,mesh.primitives[0].targets);
  for(const k of ['POSITION','NORMAL','TEXCOORD_0','TANGENT','JOINTS_0','WEIGHTS_0'])
    assert.deepEqual(peau.valeurs(p.attributes[k]),classique.valeurs(ref.attributes[k]));
  for(const k of ['POSITION','NORMAL'])assert.deepEqual(peau.valeurs(p.targets[0][k]),classique.valeurs(ref.targets[0][k]));
}
assert.throws(()=>lire([{...colore,affectation:Uint8Array.of(3,0,1,2)}]),/affectation/);
if(process.env.VALIDER_GLB)require('gltf-validator').validateBytes(peau.glb).then(r=>{
  assert.equal(r.issues.numErrors,0,JSON.stringify(r.issues));assert.equal(r.issues.numWarnings,0,JSON.stringify(r.issues));
});
console.log('GLB plateau OK, projection, lumières, matières, instances, formes et peau.');
