const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const moteur=process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs');
const ajouter=nom=>({action:'ajouter',forme:'cube',nom});
const regler=(objet,reglages)=>({action:'regler',objet,...reglages});
const lot=(...etapes)=>({action:'construire',etapes});
const exporter=nom=>({action:'exporter',nom});
const axes=['x','y','z'],p=[11,5,9],r=[22,33,-7],s=[1.5,.5,2],local=[-3,4,5];
const somme=(a,b)=>a.map((v,i)=>v+b[i]),produit=(a,b)=>a.map((v,i)=>v*b[i]);
const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const milieu=(a,b,u)=>a.map((v,i)=>v+(b[i]-v)*u);
const rad=Math.PI/180;
function tourner([x,y,z],i,deg){
  const c=Math.cos(deg*rad),s=Math.sin(deg*rad);
  return [[x,c*y-s*z,s*y+c*z],[c*x+s*z,y,-s*x+c*z],[c*x-s*y,s*x+c*y,z]][i];
}
const euler=(v,r)=>r.reduce((u,a,i)=>tourner(u,i,a),v);
const bras=euler(produit(local,s),r),pivot=somme(p,bras),toleranceMm=.018;
const angles=[{t:0,angle:-42},{t:1,angle:58},{t:2,angle:8}],limites=[-32,38];
const charniere=(i,delta={})=>({action:'charniere',axe:axes[i],objet:i+2,pivot,angles,limites,toleranceMm,...delta});
const parent=regler(1,{p:[12,13,14],r:[7,23,11],s:[1.2,.9,1.4]});
const montage=lot(ajouter('Bâti'),parent,...axes.flatMap((axe,i)=>[ajouter('Mors '+axe),regler(i+2,{p,r,s,parent:1}),charniere(i)]));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-charniere-'));
function session(lignes){
  const input=lignes.map(([revision,requete],id)=>JSON.stringify({revision,requete,id})).join('\n')+'\n';
  const reponse=spawnSync(process.execPath,[moteur,'--session','--dossier',dir],{input,encoding:'utf8',timeout:60000});
  assert.ifError(reponse.error);assert.equal(reponse.status,0,reponse.stderr);
  const rapports=reponse.stdout.trim().split('\n').map(l=>JSON.parse(l));
  assert.equal(rapports.length,lignes.length);
  return rapports.map(({ok,revision,rapport,erreur},i)=>{
    const [ancienne,,nouvelle]=lignes[i];
    assert.equal(ok,nouvelle!==false,'ligne '+i+' '+erreur);
    assert.equal(revision,nouvelle===false?ancienne:nouvelle);
    return rapport;
  });
}
function verifierGLB(blob,scene,rapports){
  assert.equal(blob.toString('ascii',0,4),'glTF');assert.equal(blob.readUInt32LE(8),blob.length);
  const fin=20+blob.readUInt32LE(12),doc=JSON.parse(blob.subarray(20,fin));
  assert.equal(blob.toString('ascii',fin+4,fin+8),'BIN\0');
  function acces(id){
    const a=doc.accessors[id],v=doc.bufferViews[a.bufferView],n={SCALAR:1,VEC3:3,VEC4:4}[a.type];
    assert.equal(a.componentType,5126);assert.equal(v.buffer,0);
    return Array.from({length:a.count},(_,i)=>Array.from({length:n},(_,j)=>
      blob.readFloatLE(fin+8+(v.byteOffset??0)+(a.byteOffset??0)+i*(v.byteStride??4*n)+4*j)));
  }
  function slerp(a,b,u){
    let d=a.reduce((n,x,i)=>n+x*b[i],0);
    if(d<0){d=-d;b=b.map(x=>-x)}
    const angle=Math.acos(Math.min(1,d));
    const q=angle<1e-5?milieu(a,b,u):a.map((v,i)=>(Math.sin((1-u)*angle)*v+Math.sin(u*angle)*b[i])/Math.sin(angle));
    const norme=Math.hypot(...q);return q.map(v=>v/norme);
  }
  const pistes=new Map(),{channels,samplers}=doc.animations[0];
  for(const {target,sampler} of channels){
    const {input,output,interpolation}=samplers[sampler],temps=acces(input).flat(),valeurs=acces(output);
    assert.equal(interpolation,'LINEAR');assert.equal(temps.length,valeurs.length);
    assert.ok(temps.every((t,i)=>!i||temps[i-1]<t));
    pistes.set(target.node+'/'+target.path,{temps,lire(t){
      const i=temps.findIndex(v=>v>=t);
      if(i<=0)return valeurs[i===0?0:valeurs.length-1];
      const u=(t-temps[i-1])/(temps[i]-temps[i-1]);
      return (target.path==='rotation'?slerp:milieu)(valeurs[i-1],valeurs[i],u);
    }});
  }
  const versGLB=([x,y,z])=>[x,z,-y].map(v=>v/1000);
  const croix=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
  function poser(id,point,t){
    const canal=k=>pistes.get(id+'/'+k)?.lire(t)??doc.nodes[id][k];
    const q=canal('rotation'),a=produit(canal('scale'),point),u=croix(q,a).map(x=>2*x);
    return somme(canal('translation'),somme(a,somme(u.map(x=>q[3]*x),croix(q,u))));
  }
  const bati=doc.nodes.findIndex(n=>n.name==='Bâti'),attenduMonde=somme(parent.p,euler(produit(pivot,parent.s),parent.r));
  let maximum=0;
  for(const [i,axe] of axes.entries()){
    const nom='Mors '+axe,id=doc.nodes.findIndex(n=>n.name===nom),o=scene.objets.find(o=>o.nom===nom);
    assert.ok(doc.nodes[bati].children.includes(id));
    const cles=o.cles,rapport=rapports[i];
    assert.equal(cles.length,rapport.cles);assert.equal(rapport.anglesEcretes,2);
    assert.ok(rapport.deriveMaxMm>0&&rapport.deriveMaxMm<=toleranceMm);
    for(const seuil of [.1,.8,1.4])assert.ok(cles.some(c=>Math.abs(c.t-seuil)<1e-10));
    for(const {t,p:position,r:rot} of cles){
      const angle=Math.max(-32,Math.min(38,t<=1?-42+100*t:58-50*(t-1)));
      const attendu=somme(pivot,tourner(bras.map(x=>-x),i,angle));
      assert.ok(distance(position,attendu)<1e-9);
      for(const unite of [[1,0,0],[0,1,0],[0,0,1]]){
        assert.ok(distance(euler(unite,rot),tourner(euler(unite,r),i,angle))<1e-9);
      }
    }
    const quarts=cles.slice(1).flatMap((b,j)=>[.25,.5,.75].map(u=>cles[j].t+u*(b.t-cles[j].t)));
    const temps=pistes.get(id+'/rotation').temps,demis=temps.slice(1).map((t,j)=>(t+temps[j])/2);
    let deriveScene=0;
    for(const [j,b] of cles.slice(1).entries())for(const u of [.25,.5,.75]){
      const a=cles[j],f=u*u*(3-2*u);
      const ancre=somme(milieu(a.p,b.p,f),euler(produit(local,s),milieu(a.r,b.r,f)));
      deriveScene=Math.max(deriveScene,distance(ancre,pivot));
    }
    assert.ok(Math.abs(deriveScene-rapport.deriveMaxMm)<1e-10);
    for(const t of [...quarts,...demis]){
      const obtenu=poser(id,versGLB(local),t),derive=1000*distance(obtenu,versGLB(pivot));
      maximum=Math.max(maximum,derive);
      assert.ok(derive<=toleranceMm,'dérive locale GLB '+derive+' mm à '+t);
      assert.ok(1000*distance(poser(bati,obtenu,t),versGLB(attenduMonde))<=1.4*toleranceMm);
    }
  }
  return maximum;
}
try{
  const invalide=etape=>[1,lot(regler(1,{p:[77,0,0]}),etape),false];
  const refus=[{}, {axe:'w',remplacer:true},{toleranceMm:0,remplacer:true},{limites:[9,-9],remplacer:true},
    {angles:[{t:1,angle:0},{t:1,angle:2}],remplacer:true},{pivot:[1,2],remplacer:true},
    {angles:[{t:1,angle:0},{t:1.00000001,angle:1}],remplacer:true},
    {angles:[{t:0,angle:0},{t:2,angle:36000}],limites:[0,36000],remplacer:true},
    {champInconnu:1}].map(delta=>invalide(charniere(0,delta)));
  const [sim,etat,cree]=session([[0,{...montage,action:'simuler',operation:'construire'},0],[0,{action:'etat'},0],
    [0,montage,1],[1,exporter('avant.galbescene'),1],...refus,
    [1,lot({action:'asservir',objet:2,pilotes:[{source:1,entree:'p.x',canal:'p.x'}]},charniere(0,{remplacer:true})),false],
    [1,exporter('apres.galbescene'),1],[1,exporter('pince.glb'),1],[1,lot(charniere(0,{remplacer:true})),2]]);
  assert.equal(sim.applique,false);assert.equal(etat.objets,0);
  assert.deepEqual(sim.etapes,cree.etapes);
  const lire=n=>fs.readFileSync(path.join(dir,n));
  assert.deepEqual(lire('avant.galbescene'),lire('apres.galbescene'));
  const scene=JSON.parse(lire('avant.galbescene'));
  assert.equal(scene.galbeScene,1);
  const mesure=verifierGLB(lire('pince.glb'),scene,cree.etapes.filter(e=>e.action==='charniere'));
  console.log('Charnière : axes XYZ, butées, annulation et pivots GLB entre clés vérifiés. Dérive maximale '+mesure.toFixed(5)+' mm.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
