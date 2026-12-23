const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const vm=require('node:vm'),os=require('node:os'),{spawnSync}=require('node:child_process');
const racine=path.resolve(__dirname,'..'),agent=process.env.GALBE_AGENT||path.join(racine,'dist/galbe-agent.cjs');
const api=vm.runInThisContext('(()=>{'+['camera','plateau','scene','glb','conteneur-glb'].map(n=>
  fs.readFileSync(path.join(racine,'studio',n+'.js'),'utf8')).join('\n')+
  '\nreturn {cameraAuTemps,cameraPerspective,verifierPlateau,versionScene,pisteCameraGLB,lireConteneurGLB}})()');
const exemple=path.join(racine,'examples/Travelling.json'),requete=JSON.parse(fs.readFileSync(exemple));
const camera=requete.etapes.at(-1).plateau.camera,original=JSON.stringify(camera);
const {cles,...statique}=camera,pose=t=>api.cameraAuTemps(camera,t);
assert.equal(api.cameraAuTemps(statique,2),statique);
assert.equal(api.versionScene([],1,{camera}),16);assert.equal(api.versionScene([],1,{camera:statique}),11);
assert.deepEqual(pose(-1),{...statique,...{position:cles[0].position,cible:cles[0].cible,roulis:cles[0].roulis}});
assert.deepEqual(pose(9),pose(2));assert.equal(pose(.5).roulis,-2.5);
assert.deepEqual(pose(.5).position,[-36.5,-94.5,85.5]);assert.deepEqual(pose(.5).cible,[-1.5,0,7.5]);
pose(0).position.fill(0);assert.equal(JSON.stringify(camera),original);
const tester=cles=>api.verifierPlateau({camera:{...statique,cles}});
const cle=(t,position,cible=[0,0,0])=>({t,position,cible,roulis:0});
tester([cle(.3,[0,0,5]),cle(.5,[0,0,7])]);
for(const mauvais of [null,[],[cles[0]],Array(129).fill(cles[0]),[cles[0],cles[0]],cles.slice().reverse(),
  [cles[0],{...cles[1],t:11}],[cles[0],{...cles[1],focale:42}],[cles[0],{...cles[1],roulis:361}],
  [cles[0],{...cles[1],position:[null,0,0]}],[cles[0],{...cles[1],cible:[1,2]}],
  [cle(0,[17,0,0]),cle(1,[-9,0,0])],[cle(0,[17,0,1]),cle(1,[-9,0,1])]])assert.throws(()=>tester(mauvais),/Plateau/);
const rapide={...camera,cles:[cle(1,[2,3,4]),cle(1+1e-12,[3,4,5])]};
assert.throws(()=>api.pisteCameraGLB(rapide),/GLB/);
assert.throws(()=>api.pisteCameraGLB({...camera,cles:Array.from({length:128},(_,i)=>
  ({...cle(i/127,[2,3,4]),roulis:i%2?360:-360}))}),/4 096/);
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-travelling-')),f=n=>path.join(dir,n);
function cli(args,ok=true){
  const r=spawnSync(process.execPath,[agent,...args],{cwd:dir,encoding:'utf8',timeout:30000});
  assert.ifError(r.error);assert.equal(r.status,ok?0:1,r.stderr||r.stdout);
  const resultat=JSON.parse(r.stdout);assert.equal(resultat.ok,ok);return resultat;
}
const proche=(a,b,tol)=>assert(Math.abs(a-b)<=tol,`${a} diffère de ${b} (±${tol})`);
try{
  cli(['--vide','--requete',exemple,'--sortie','plan.galbescene']);
  const s=JSON.parse(fs.readFileSync(f('plan.galbescene')));
  assert.equal(s.galbeScene,16);assert.equal(s.objets.length,8);assert.deepEqual(s.plateau.camera,camera);
  const mesure={action:'mesurerCadrage',temps:.5,largeur:640,points:[pose(.5).cible]};
  fs.writeFileSync(f('cadre.json'),JSON.stringify(mesure));
  const cadre=cli(['plan.galbescene','--requete','cadre.json']);
  cadre.points[0].ecran.forEach((v,k)=>proche(v,[320,240][k],1e-8));
  cli(['plan.galbescene','--sortie','plan.glb']);
  cli(['plan.glb','--sortie','retour.galbescene']);
  assert.deepEqual(JSON.parse(fs.readFileSync(f('retour.galbescene'))).plateau.camera,camera);
  const octets=fs.readFileSync(f('plan.glb')),{doc,acces}=api.lireConteneurGLB(octets);
  const index=doc.nodes.findIndex(n=>n.camera===0),n=doc.nodes[index],anim=doc.animations[0];
  assert(n.rotation&&n.translation&&!n.matrix);assert.equal(anim.channels.length,2);
  const canaux=Object.fromEntries(anim.channels.map(c=>[c.target.path,anim.samplers[c.sampler]]));
  assert(anim.channels.every(c=>c.target.node===index));
  assert.equal(canaux.translation.input,canaux.rotation.input);
  const temps=acces(canaux.rotation.input,'SCALAR',[5126]),p=acces(canaux.translation.output,'VEC3',[5126]);
  const q=acces(canaux.rotation.output,'VEC4',[5126]);
  assert(temps.length>=3&&temps.length<=4096&&temps.every((t,i)=>!i||t>temps[i-1]));
  const scalaire=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),point=[13,-2,7];
  // Lecture des pistes binaires comme un lecteur glTF : SLERP, changement d’axes et projection perspective.
  for(const t of [0,.001,.137,.5,.773,1,1.161,1.71,2]){
    const j=temps.findIndex(x=>x>=t),i=Math.max(0,j-1),u=j===i?0:(t-temps[i])/(temps[j]-temps[i]);
    const v=point.map((_,k)=>p[3*i+k]+u*(p[3*j+k]-p[3*i+k]));
    const qa=q.slice(4*i,4*i+4),qb=q.slice(4*j,4*j+4);
    const angle=Math.acos(Math.min(1,scalaire(qa,qb)));assert(angle<Math.PI/2);
    const poids=x=>angle<1e-6?x:Math.sin(angle*x)/Math.sin(angle);
    const [x,y,z,w]=Array.from(qa,(e,k)=>poids(1-u)*e+poids(u)*qb[k]);
    const droite=[1-2*(y*y+z*z),2*(x*y+w*z),2*(x*z-w*y)];
    const haut=[2*(x*y-w*z),1-2*(x*x+z*z),2*(y*z+w*x)];
    const arriere=[2*(x*z+w*y),2*(y*z-w*x),1-2*(x*x+y*y)];
    const d=[point[0],point[2],-point[1]].map((e,k)=>e/1000-v[k]);
    const prof=-scalaire(d,arriere),focale=240/Math.tan(doc.cameras[0].perspective.yfov/2);
    const lu=[320+focale*scalaire(d,droite)/prof,240-focale*scalaire(d,haut)/prof,1000*prof];
    const attendu=api.cameraPerspective(640,480,pose(t)).projeter(point);
    lu.forEach((v,k)=>proche(v,attendu[k],k===2?.025:.12));
  }
  function reecrire(changer){
    const d=structuredClone(doc),fin=20+octets.readUInt32LE(12),bin=Buffer.from(octets.subarray(fin));
    changer(d,bin);
    const json=Buffer.from(JSON.stringify(d)),taille=(json.length+3)&~3;
    const copie=Buffer.concat([octets.subarray(0,20),json,Buffer.alloc(taille-json.length,32),bin]);
    copie.writeUInt32LE(copie.length,8);copie.writeUInt32LE(taille,12);fs.writeFileSync(f('modifie.glb'),copie);
  }
  for(const changer of [d=>delete d.nodes[index].extras,d=>d.animations[0].channels.pop(),
    d=>d.nodes[index].extras.galbeCamera.cles[1].roulis++,
    (d,bin)=>bin.writeFloatLE(.7,8+d.bufferViews[d.accessors[canaux.rotation.output].bufferView].byteOffset+32)]){
    reecrire(changer);assert.match(cli(['modifie.glb','--sortie','refus.galbescene'],false).erreur,/caméra|visée|rotation/);
    assert(!fs.existsSync(f('refus.galbescene')));
  }
  reecrire(d=>{delete d.nodes[index].extras;d.animations[0].channels=d.animations[0].channels.filter(c=>c.target.path==='translation')});
  cli(['modifie.glb','--sortie','translation.galbescene']);
  const translatee=JSON.parse(fs.readFileSync(f('translation.galbescene'))).plateau.camera;
  assert.equal(translatee.cles.length,temps.length);
  const fin=translatee.cles.at(-1);fin.position.forEach((v,i)=>proche(v,pose(2).position[i],.001));
  assert.equal(fin.roulis,translatee.cles[0].roulis);
  delete s.plateau.camera.cles;s.galbeScene=11;fs.writeFileSync(f('fixe.galbescene'),JSON.stringify(s));
  cli(['fixe.galbescene','--sortie','fixe.glb']);
  const fixe=api.lireConteneurGLB(fs.readFileSync(f('fixe.glb'))).doc;
  assert(!fixe.animations&&fixe.nodes.find(n=>n.camera===0).matrix);
}finally{fs.rmSync(dir,{recursive:true,force:true})}
console.log('Caméra V16 : interpolation, singularités, bornes, projection GLB interpolée, aller-retour, mutations et V11 statique OK.');
