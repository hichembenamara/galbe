const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=['rendu','camera','lumiere','animation','modificateurs','uv','scene','glb'].map(n=>
  fs.readFileSync(path.join(__dirname,'..','studio',n+'.js'),'utf8')).join('\n');
const {primitiveScene,objetScene,evaluerScene,reunirScene,poseScene,lireScene,ecrireScene,
  historiqueScene,projection,creerRendu,exporterGLB,exporterSceneAnimee}=vm.runInThisContext('(()=>{'+source+
  '\nreturn {primitiveScene,objetScene,evaluerScene,reunirScene,poseScene,lireScene,ecrireScene,historiqueScene,projection,creerRendu,exporterGLB,exporterSceneAnimee}})()');

for(const [type,volume] of Object.entries({cube:27000,cylindre:Math.PI*6750,cone:Math.PI*2250,
  sphere:Math.PI*4500,tore:750*Math.PI**2,plan:0,disque:0})){
  const {pos:p,faces:f}=primitiveScene(type),aretes=new Map();
  let v=0;
  for(let i=0;i<f.length;i+=3){
    const [a,b,c]=f.slice(i,i+3).map(x=>3*x);
    for(const [x,y] of [[a,b],[b,c],[c,a]]){
      const k=x+':'+y;assert(!aretes.has(k));aretes.set(k,true);
    }
    const nx=p[b+1]*p[c+2]-p[b+2]*p[c+1],ny=p[b+2]*p[c]-p[b]*p[c+2],nz=p[b]*p[c+1]-p[b+1]*p[c];
    v+=(p[a]*nx+p[a+1]*ny+p[a+2]*nz)/6;
    if(!volume)assert((p[b]-p[a])*(p[c+1]-p[a+1])>(p[c]-p[a])*(p[b+1]-p[a+1]));
  }
  if(volume){
    for(const k of aretes.keys())assert(aretes.has(k.split(':').reverse().join(':')),type);
    assert(Math.abs(v/volume-1)<.04,type);
    assert.equal(p.length/3-f.length/6,type==='tore'?0:2);
  }
}
assert.throws(()=>primitiveScene('sphere',500));
const a=objetScene(1,'Parent',primitiveScene('cube')),b=objetScene(2,'Enfant',primitiveScene('plan'));
a.p=[10,20,0];a.r=[0,0,90];a.s=[2,1,1];b.parent=1;b.p=[20,0,0];
const scene={galbeScene:1,actif:2,objets:[a,b]};
const h=historiqueScene();
h.changer(scene);
const elements=h.evaluer();
assert.deepEqual(Array.from(elements[1].pos.slice(0,3)),[25,30,0]);
const m=reunirScene(elements,2,[0]);
assert.deepEqual(m.debuts,[0,12]);assert.deepEqual(Array.from(m.marques.slice(11)),[0,2,1]);
assert.equal(m.faces[36],8);
const c={...b,pile:[{type:'reseau',axe:'x',valeur:3,actif:true}]};
h.changer({...scene,objets:[a,c]});assert.equal(h.evaluer()[1].faces.length,18);
assert.equal(h.evaluer(0,2)[1].faces.length,6);
assert.equal(h.evaluer()[1].faces.length,18);
h.annuler();assert.equal(h.scene,scene);h.retablir();assert.equal(h.scene.objets[1],c);
assert.throws(()=>h.changer({...scene,objets:[{...a,parent:2},b]}),/cycle/);
assert.equal(h.scene.objets[1],c);h.annuler();
const cles=[0,2].map(t=>({t,p:[t,0,0],r:[0,t*180,0],s:[1,1,1]}));
const anime={...a,cles,visible:false};
assert.equal(poseScene(anime,1).r[1],180);
h.changer({...scene,objets:[anime,b]});assert(!h.peutRetablir);
assert.equal(h.evaluer(1).length,1);assert.equal(h.evaluer(1)[0].pos[0],-4);
const json=ecrireScene(h.scene);
assert.equal(ecrireScene(lireScene(json)),json);
const pisteComplete=Array.from({length:301},(_,i)=>({...cles[0],t:i/30,p:[i,0,0]}));
const dense={...scene,objets:[{...a,cles:pisteComplete},b]};
assert.equal(lireScene(ecrireScene(dense)).objets[0].cles.at(-1).t,10);
assert.throws(()=>ecrireScene({...dense,objets:[{...a,cles:pisteComplete.concat(cles[0])},b]}),/— clés$/);
for(const modifier of [s=>s.galbeScene++,s=>s.objets[1].inconnu=42,s=>s.objets[1].id=1,s=>s.objets[0].cles.reverse(),
  s=>s.objets[1].base.faces[1]=0,s=>s.objets[1].parent=99,s=>s.objets[1].rgb[1]=256,
  s=>s.objets[1].base.faces[0]=4294967296,s=>s.objets[0].base.pos[2]=null,
  s=>s.objets[0].pile=[{type:'inconnu'}],s=>s.vue={},s=>s.objets[0].s[0]=0]){
  const copie=JSON.parse(json);modifier(copie);assert.throws(()=>lireScene(JSON.stringify(copie)));
}
for(let i=0;i<42;i++)h.changer({...scene,actif:i%2+1});
for(let i=0;i<40;i++){assert(h.peutAnnuler);h.annuler()}
assert(!h.peutAnnuler);
const lourd=objetScene(4,'Dense',primitiveScene('tore',128));
h.changer({...scene,objets:[a,b]});
assert.throws(()=>h.changer({...scene,objets:Array.from({length:13},(_,i)=>({...lourd,id:i+1}))}),/200 000/);
assert.equal(h.scene.objets.length,2);
const paire=[-20,20].map((x,i)=>({...objetScene(i+1,'Face',primitiveScene('cube')),p:[x,0,0],
  rgb:i?[10,10,250]:[250,10,10]}));
const objets=evaluerScene({...scene,objets:paire});
const cam=projection(80,40,{az:0,el:.1,zoom:1,pan:[0,0]},[0,0,0],40);
const pixels=creerRendu(reunirScene(objets),cam,{samples:1})(19,20);
assert(pixels[80]>pixels[82]&&pixels[242]>pixels[240]);
assert.equal(new DataView(exporterGLB(objets).buffer).getUint32(0,true),0x46546c67);
console.log('Scène OK, formes, parentage, animation, historique, limites et matières.');

const glb=Buffer.from(exporterSceneAnimee({...scene,objets:[anime,b]}));
const fin=20+glb.readUInt32LE(12),doc=JSON.parse(glb.subarray(20,fin));
assert.deepEqual(doc.scenes[0].nodes,[1]);assert.deepEqual(doc.nodes[1].children,[0]);
assert.equal(doc.nodes[1].mesh,undefined);assert.equal(doc.meshes.length,1);
const [anim]=doc.animations;
assert.deepEqual(anim.channels.map(c=>c.target.path),['translation','rotation']);
const sortie=doc.accessors[anim.samplers[1].output];
assert.equal(sortie.count,61);
const debut=fin+8+doc.bufferViews[sortie.bufferView].byteOffset;
assert.equal(glb.readFloatLE(debut+16*30+8),-1);
assert.equal(glb.readFloatLE(debut+16*60+12),-1);
assert.throws(()=>exporterSceneAnimee({...scene,objets:[{...anime,cles:[cles[0],{...cles[1],t:2-1e-9},cles[1]]},b]}),/rapprochées/);
console.log('Pistes GLB OK, rotation complète et parent caché.');

// Écrire, sur demande, le GLB et les bornes attendues pour le contrôle indépendant dans Blender.
const aster=lireScene(fs.readFileSync(path.join(__dirname,'../examples/Aster.galbescene'),'utf8'));
const reference={};
for(const t of [0,.5,1,2,3,4,5,6,7,8,9,10]){
  const liste=evaluerScene(aster,t);
  assert.equal(liste.length,53);assert.equal(reunirScene(liste).faces.length/3,6508);
  reference[t]=Object.fromEntries(liste.map(m=>{
    const bas=[Infinity,Infinity,Infinity],haut=[-Infinity,-Infinity,-Infinity];
    m.pos.forEach((v,i)=>{const j=i%3;bas[j]=Math.min(bas[j],v);haut[j]=Math.max(haut[j],v)});
    const parent=liste.find(o=>o.id===m.parent)?.nom||null;
    return [m.nom,{parent,bas,haut,triangles:m.faces.length/3}];
  }));
}
assert.deepEqual(reference[0],reference[10]);
if(process.argv[2]){
  fs.writeFileSync(path.join(process.argv[2],'Aster.glb'),exporterSceneAnimee(aster));
  fs.writeFileSync(path.join(process.argv[2],'Aster.json'),JSON.stringify(reference));
}
console.log('Aster OK, 53 pièces, 6 508 triangles et 12 poses.');
