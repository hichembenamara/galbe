const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const racine=path.resolve(__dirname,'..'),ctx=vm.createContext({TextDecoder});
for(const f of ['scene','mouvement','conteneur-glb','pistes-glb'])
  vm.runInContext(fs.readFileSync(path.join(racine,'studio',f+'.js'),'utf8'),ctx);
const objet=()=>({cles:[]});
function formes(n){return Array.from({length:n},()=>({poids:.6}))}
const joint=(objet,os)=>({objet,os}),porteur=objet=>({objet,porteur:true});
const roles=new Map([[1,joint(0,0)],[2,porteur(0)]]);
const initial=[{...objet(),formes:formes(2),squelette:{os:[{cles:[]}] }},null,null,{...objet(),formes:formes(1)}];
const noeuds=[{}, {rotation:[Math.SQRT1_2,0,0,Math.SQRT1_2]}, {weights:[.2,.7]}, {}];
const photo=JSON.stringify(initial);
const statique=ctx.lirePosesGLB({doc:{nodes:noeuds}},initial,roles);
assert(Math.abs(statique[0].squelette.os[0].cles[0].r[0]-90)<1e-8);
assert.deepEqual(statique[0].formes.map(f=>f.poids),[.2,.7]);assert.equal(statique[3].formes[0].poids,.6);
function fabriquer(canaux,nodes=noeuds){
  const samplers=[],channels=[],tables=[];
  for(const [node,path,temps,sortie] of canaux){
    const input=tables.push(Float32Array.from(temps))-1,output=tables.push(Float32Array.from(sortie))-1;
    channels.push({target:{node,path},sampler:samplers.push({input,output})-1});
  }
  return {doc:{nodes,animations:[{name:'Clip commun',samplers,channels}]},acces:i=>tables[i]};
}
const canaux=[[0,'translation',[.25,1],[0,0,0,1,2,3]], [1,'rotation',[0,1],[0,0,0,1,1,0,0,0]],
  [2,'weights',[.25,1],[1,.5,0,.75]], [3,'weights',[0,2],[0,1]],
  [0,'rotation',[0,1],[0,0,0,1,1,0,0,0]], [0,'scale',[0,1],[1,1,1,2,2,2]]];
const poses=ctx.lirePosesGLB(fabriquer(canaux),initial,roles);
for(const t of [0,.5,1.5,2,9]){
  const p=ctx.evaluerCanaux(poses[0],t),u=Math.max(0,Math.min(1,(t-.25)/.75));
  assert(Math.abs(p.p[0]-1000*u)<1e-8);
  assert(Math.abs(p.formes[0]-(1-u))<1e-8);assert(Math.abs(p.formes[1]-(.5+.25*u))<1e-8);
  assert(Math.abs(p.os[0][0]-180*Math.min(t,1))<1e-6);
  assert(Math.abs(p.r[0]-180*Math.min(t,1))<1e-6);assert(Math.abs(p.s[2]-(1+Math.min(t,1)))<1e-8);
  assert(Math.abs(ctx.evaluerCanaux(poses[3],t).formes[0]-Math.min(t/2,1))<1e-8);
}
for(const i of [0,3])assert.equal(poses[i].mouvement.actions[0].duree,2);
assert.equal(JSON.stringify(initial),photo);
for(const canal of [[0,'weights',[0,1],[1,1,1,1]],[1,'translation',[0,1],[0,0,0,1,2,3]],
  [2,'rotation',[0,1],[0,0,0,1,0,0,0,1]],[2,'weights',[0,1],[0,0,1]], [2,'weights',[0,1],[0,0,2,0]]])
  assert.throws(()=>ctx.lirePosesGLB(fabriquer([canal]),initial,roles),/Pose GLB/);
for(const w of [[],[1,2],[.5,NaN]])assert.throws(()=>ctx.lirePosesGLB(
  {doc:{nodes:[{},noeuds[1],{weights:w},{}]}},initial,roles),/Pose GLB/);

function versGLB(r){
  const [x,y,z]=r.map(v=>v*Math.PI/360);
  const sx=Math.sin(x),sy=Math.sin(y),sz=Math.sin(z),cx=Math.cos(x),cy=Math.cos(y),cz=Math.cos(z);
  return [sx*cy*cz-cx*sy*sz,cx*cy*sz-sx*sy*cz,-cx*sy*cz-sx*cy*sz,cx*cy*cz+sx*sy*sz];
}
const unite=q=>q.map(v=>v/Math.hypot(...q)),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
// Chaque piste tient dans 301 clés. Ensemble elles dépassent 4 096 clés ou 601 instants.
function serieOs(nombre,taille,decales,alternes){
  const roles=new Map(),objets=[{...objet(),squelette:{os:[]}}],nodes=[{}],canaux=[];
  for(let i=0;i<nombre;i++){
    roles.set(i+1,joint(0,i));objets.push(null);nodes.push({});objets[0].squelette.os.push({cles:[]});
    const t=Array.from({length:taille},(_,j)=>(j+(decales?i/nombre:0))/100);
    const v=t.flatMap((x,j)=>versGLB([alternes?30*(j%2):10*x,0,0]));
    canaux.push([i+1,'rotation',t,v]);
  }
  return ctx.lirePosesGLB(fabriquer(canaux,nodes),objets,roles)[0];
}
for(const [n,k,decalage] of [[15,301,false],[3,250,true]]){
  const o=serieOs(n,k,decalage,false);
  assert(o.squelette.os.every(b=>b.cles.length<=3));
  assert(Math.abs(ctx.evaluerCanaux(o,1.5).os[n-1][0]-15)<.01);
}
assert.throws(()=>serieOs(3,250,true,true),/601 instants/);
const temps=Array.from({length:301},(_,i)=>i/100);
const nombreuses=ctx.lirePosesGLB(fabriquer([
  [0,'translation',temps,temps.flatMap(t=>[t,2*t,3*t])],
  [0,'scale',temps,temps.flatMap(t=>[1+t,1+2*t,1+3*t])],
  [0,'rotation',temps,temps.flatMap(t=>versGLB([t,t,t]))],
  [0,'weights',temps,temps.flatMap(t=>Array(8).fill(t/3))]
],[{}]),[{...objet(),formes:formes(8)}])[0];
ctx.verifierMouvement(nombreuses);
assert(nombreuses.mouvement.actions[0].pistes.every(p=>p.cles.length<301));

for(const nom of ['Main','Geste','Voile','Bassin']){
  const f=ctx.lireConteneurGLB(fs.readFileSync(path.join(racine,'dist',nom+'.glb'))),d=f.doc;
  const objets=d.nodes.map(n=>n.mesh!==undefined&&n.skin===undefined?objet():null),roles=new Map();
  d.nodes.forEach((n,i)=>{
    if(n.mesh===undefined)return;
    let k=i;
    if(n.skin!==undefined){
      const skin=d.skins[n.skin];k=d.nodes.findIndex(n=>n.children?.includes(skin.skeleton));
      assert(k>=0);objets[k]={...objet(),squelette:{os:skin.joints.map(()=>({cles:[]}))}};
      roles.set(i,porteur(k));skin.joints.forEach((node,j)=>roles.set(node,joint(k,j)));
    }
    const mesh=d.meshes[n.mesh],nFormes=mesh.primitives[0].targets?.length??0;
    if(nFormes)objets[k].formes=Array.from({length:nFormes},(_,j)=>({poids:mesh.weights?.[j]??0}));
  });
  const retour=ctx.lirePosesGLB(f,objets,roles),o=retour[0],a=d.animations[0];
  if(o.mouvement){ctx.verifierMouvement(o);ctx.instantsMouvement(o)}
  if(nom==='Main')assert(!o.mouvement);
  if(['Voile','Bassin'].includes(nom))assert.equal(o.formes.length,8);
  let rotations=0,maxDeg=0,maxPoids=0;
  for(const c of a.channels){
    const {node,path}=c.target;
    if(path!=='weights'&&!roles.has(node))continue;
    const {input,output}=a.samplers[c.sampler],temps=f.acces(input,'SCALAR',[5126]);
    const poids=path==='weights',n=poids?o.formes.length:4,valeurs=f.acces(output,poids?'SCALAR':'VEC4',[5126]);
    const valeur=i=>Array.from(valeurs.subarray(n*i,n*(i+1)));
    if(!poids)rotations++;
    for(let i=1;i<temps.length;i++)for(const u of [0,.5,1]){
      const p=ctx.evaluerCanaux(o,(1-u)*temps[i-1]+u*temps[i]);
      const g=valeur(i-1),d=valeur(i);
      if(poids){
        for(let j=0;j<n;j++)maxPoids=Math.max(maxPoids,Math.abs(p.formes[j]-((1-u)*g[j]+u*d[j])));
      }else{
        const q=unite(g),s=unite(d),signe=dot(q,s)<0?-1:1;
        // La somme normalisée donne exactement le milieu du plus court arc.
        const attendu=unite(q.map((v,k)=>(1-u)*v+u*signe*s[k]));
        const observe=versGLB(p.os[roles.get(node).os]);
        maxDeg=Math.max(maxDeg,2*Math.acos(Math.min(1,Math.abs(dot(observe,attendu))))*180/Math.PI);
      }
    }
  }
  if(o.squelette)assert.equal(rotations,15);
  assert(maxDeg<=.1&&maxPoids<=.000011);
  console.log(nom+' : '+rotations+' os animés, '+(o.formes?.length??0)+' formes, écarts max '+maxDeg.toPrecision(4)+'°, '+maxPoids.toPrecision(4)+' en poids.');
}
