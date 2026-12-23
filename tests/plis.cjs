const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const vm=require('node:vm'),{execFileSync}=require('node:child_process');
const {lireGlb}=require('./relire-geste.cjs');
const racine=path.join(__dirname,'..'),agent=process.env.GALBE_AGENT||path.join(racine,'dist/galbe-agent.cjs');
const lot=JSON.parse(fs.readFileSync(path.join(racine,'examples/Pli.json')));
const etape=lot.etapes.find(e=>e.action==='tissu'),marge=etape.autoCollision.distanceMm;
const contacts=vm.runInThisContext(fs.readFileSync(path.join(racine,'studio/tissu.js'),'utf8')+'\n;contactsTissu');
const moins=(a,b)=>a.map((v,j)=>v-b[j]),dot=(a,b)=>a.reduce((s,v,j)=>s+v*b[j],0);
const croix=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const point=(a,b,t)=>a.map((v,j)=>v+t*(b[j]-v));
function distanceSegment(p,a,b){
  const u=moins(b,a),t=dot(moins(p,a),u)/dot(u,u);
  return Math.hypot(...moins(p,point(a,b,Math.min(1,Math.max(0,t)))));
}
function distanceTriangle(p,a,b,c){
  const sommets=[a,b,c],normal=croix(moins(b,a),moins(c,a));
  const interieur=sommets.every((x,j)=>dot(croix(moins(sommets[(j+1)%3],x),moins(p,x)),normal)>=0);
  if(interieur)return Math.abs(dot(moins(p,a),normal))/Math.hypot(...normal);
  return Math.min(...sommets.map((x,j)=>distanceSegment(p,x,sommets[(j+1)%3])));
}
function distanceAretes(a,b,c,d){
  const u=moins(b,a),v=moins(d,c),w=moins(c,a),n=croix(u,v),det=dot(n,n);
  if(det){
    const s=dot(croix(w,v),n)/det,t=dot(croix(w,u),n)/det;
    if(s>=0&&s<=1&&t>=0&&t<=1)return Math.abs(dot(n,w))/Math.sqrt(det);
  }
  return Math.min(distanceSegment(a,c,d),distanceSegment(b,c,d),distanceSegment(c,a,b),distanceSegment(d,a,b));
}
function ecart(points,faces){
  const aretes=new Map();
  let min=Infinity;
  for(let f=0;f<faces.length;f+=3){
    const ids=faces.slice(f,f+3),[a,b,c]=ids.map(i=>points[i]);
    points.forEach((p,i)=>{if(!ids.includes(i))min=Math.min(min,distanceTriangle(p,a,b,c));});
    for(let k=0;k<3;k++){
      const i=ids[k],j=ids[(k+1)%3];aretes.set(Math.min(i,j)+','+Math.max(i,j),[i,j]);
    }
  }
  const liste=[...aretes.values()];
  for(let i=0;i<liste.length;i++)for(let j=i+1;j<liste.length;j++){
    const [a,b]=liste[i],[c,d]=liste[j];
    if(a!==c&&a!==d&&b!==c&&b!==d)
      min=Math.min(min,distanceAretes(points[a],points[b],points[c],points[d]));
  }
  return min;
}
function verifierGlb(fichier,base,avec){
  const {doc,lire}=lireGlb(fichier),animation=doc.animations[0];
  const piste=animation.channels.find(p=>p.target.path==='weights'),sampler=animation.samplers[piste.sampler];
  assert.equal(sampler.interpolation||'LINEAR','LINEAR');
  const primitive=doc.meshes[doc.nodes[piste.target.node].mesh].primitives[0];
  const temps=lire(sampler.input).flat(),poids=lire(sampler.output).flat(),ids=lire(primitive.indices).flat();
  const positions=lire(primitive.attributes.POSITION),formes=primitive.targets.map(f=>lire(f.POSITION));
  assert.equal(formes.length,8);assert.equal(ids.length,base.faces.length);
  let min=Infinity,levre=Infinity;
  for(let k=0;k<=32;k++){
    const t=Math.fround(k*etape.duree/32),droite=temps.findIndex(x=>x>=t);
    assert(droite>=0);const gauche=Math.max(0,droite-1),u=droite?(t-temps[gauche])/(temps[droite]-temps[gauche]):0;
    const w=formes.map((_,j)=>poids[8*gauche+j]*(1-u)+poids[8*droite+j]*u);
    const points=[];
    for(const [coin,i] of ids.entries()){
      const [x,y,z]=positions[i].map((v,j)=>1000*formes.reduce((s,f,l)=>s+w[l]*f[i][j],v));
      points[base.faces[coin]]=[x,-z,y];
    }
    const distance=ecart(points,base.faces);
    if(k%2===0)min=Math.min(min,distance);
    for(const i of etape.epingles)assert(Math.hypot(...moins(points[i],base.pos.slice(3*i,3*i+3)))<1e-5);
    // Les trois sommets du bord libre surplombent la partie horizontale épinglée à Z=0.
    for(const p of points.slice(-3)){
      assert(p[1]>-40&&p[1]<-10);
      levre=Math.min(levre,p[2]);
    }
    if(avec)assert(distance>=marge-1e-5,'Interstice GLB '+distance+' mm à '+t+' s');
  }
  return {min,levre};
}
const dossier=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-plis-'));
try{
  const lancer=(...args)=>execFileSync(process.execPath,[agent,...args],{encoding:'utf8'});
  for(const avec of [true,false]){
    const requete=structuredClone(lot);
    if(!avec)delete requete.etapes.find(e=>e.action==='tissu').autoCollision;
    const req=path.join(dossier,'lot.json'),scene=path.join(dossier,'pli.galbescene'),glb=path.join(dossier,'pli.glb');
    fs.writeFileSync(req,JSON.stringify(requete));fs.rmSync(scene,{force:true});fs.rmSync(glb,{force:true});
    const bilan=JSON.parse(lancer('--vide','--requete',req,'--sortie',scene));
    const r=bilan.etapes.find(e=>e.action==='tissu');
    const doc=JSON.parse(fs.readFileSync(scene)),objet=doc.objets.find(o=>o.id===etape.objet);
    lancer(scene,'--sortie',glb);
    const {min,levre}=verifierGlb(glb,doc.bases[objet.base],avec);
    if(avec){
      assert(r.contactsSommetTriangle>0&&r.contactsAreteArete>0);
      assert(Math.abs(min-r.autoDistanceMinMm)<1e-5);
      assert(r.autoPenetrationMaxMm<1e-7&&r.etirementMax<.01&&r.erreurEpinglesMm===0);
      assert(levre>=marge-1e-5);
    }else{assert(levre<0);assert(min<marge/2);assert.equal(r.autoDistanceMinMm,undefined);}
    console.log((avec?'Avec':'Sans')+' auto-collision, distance minimale '+min.toFixed(5)+' mm, hauteur du bord '+levre.toFixed(4)+' mm.');
  }
}finally{fs.rmSync(dossier,{recursive:true,force:true});}

// Deux arêtes se croisent en projection, loin de leurs quatre extrémités.
const segments=[{a:0,b:3},{a:6,b:9}],fixe=Uint8Array.of(1,1,0,0);
const p=Float64Array.of(-4,0,0,4,0,0,0,-4,.2,0,4,.2),pli=contacts([],segments,fixe,1);
assert.throws(()=>pli.parcourir(p,false,'au repos'),/au repos/);
pli.parcourir(p,true);pli.parcourir(p,false,'à la clé');
assert(pli.stats.contactsAreteArete>0&&p[8]>=1&&p[11]>=1);
const milieu=p.map((v,i)=>i===8||i===11?0:v);
assert.throws(()=>pli.parcourir(milieu,false,'à mi-pose'),/à mi-pose/);

// Deux triangles éloignés de leurs bords se transpercent déjà au repos.
const inter=Float64Array.of(-12,-12,0,12,-12,0,0,12,0,2,0,-8,2,0,8,2,20,8);
const tris=[0,1,2,3,4,5],bords=tris.map((v,k)=>({a:3*v,b:3*tris[k%3===2?k-2:k+1]}));
assert.throws(()=>contacts(tris,bords,new Uint8Array(6),.001).parcourir(inter,false,'au repos'),/au repos/);

// Sous-pas à grand déplacement rigide commun et grand déplacement relatif.
const libre=Float64Array.of(-4,0,0,4,0,0,0,-4,2,0,4,2);
pli.verifierPas(libre.map((x,i)=>i%3===2?x+10:x),libre);
assert.throws(()=>pli.verifierPas(libre.map((x,i)=>i===8||i===11?x-5:x),libre),/sous-pas/);

const cible={id:1,cles:[],pile:[],base:{pos:inter,faces:Uint32Array.from(tris)}},scene={objets:[cible]};
const calcul=vm.runInThisContext('tissuScene'),requete={action:'tissu',objet:1,epingles:[]};
for(const option of [null,{},[],{distanceMm:0},{distanceMm:Infinity},{distanceMm:NaN},{distanceMm:1,extra:true}])
  assert.throws(()=>calcul(scene,{...requete,autoCollision:option},()=>{}),/autoCollision/);
let appels=0;
assert.throws(()=>calcul(scene,{...requete,autoCollision:{distanceMm:1}},()=>{
  if(++appels===3)throw Error('budget avant paires');
}),/budget avant paires/);
assert.throws(()=>calcul(scene,{...requete,autoCollision:{distanceMm:.001}},()=>{}),/au repos/);
