const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const agent=path.resolve(process.env.GALBE_AGENT||path.join(__dirname,'../dist/galbe-agent.cjs'));
const source=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../examples/Helice.json'),'utf8'));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-helice-'));
function session(dir,messages){
  const r=spawnSync(process.execPath,[agent,'--session','--dossier',dir],{
    cwd:dir,input:messages.map(m=>JSON.stringify(m)).join('\n')+'\n',encoding:'utf8',timeout:60000
  });
  assert.equal(r.status,0,r.stderr||r.stdout);
  const reps=r.stdout.trim().split(/\r?\n/).map(x=>JSON.parse(x));
  assert(reps.every(rep=>rep.ok),JSON.stringify(reps));return reps;
}
function croise(a,b,c,d){
  const orient=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
  const sur=(p,q,r)=>Math.abs(orient(p,q,r))<1e-8&&r[0]>=Math.min(p[0],q[0])-1e-8&&r[0]<=Math.max(p[0],q[0])+1e-8&&
    r[1]>=Math.min(p[1],q[1])-1e-8&&r[1]<=Math.max(p[1],q[1])+1e-8;
  const [x,y,z,w]=[orient(a,b,c),orient(a,b,d),orient(c,d,a),orient(c,d,b)];
  return x*y<0&&z*w<0||sur(a,b,c)||sur(a,b,d)||sur(c,d,a)||sur(c,d,b);
}
function dedans(p,poly){
  let dedans=false;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const a=poly[i],b=poly[j];
    if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])dedans=!dedans;
  }
  return dedans;
}
function verifierPales(recette,nombre){
  const valeurs=recette.split('\n')[0].trim().split(/\s+/).slice(3).map(Number),forme=[];
  for(let i=0;i<valeurs.length;i+=2)forme.push([valeurs[i],valeurs[i+1]]);
  const pales=Array.from({length:nombre},(_,k)=>{
    const a=k*2*Math.PI/nombre,c=Math.cos(a),s=Math.sin(a);
    return forme.map(([x,y])=>[x*c-y*s,x*s+y*c]);
  });
  for(let i=0;i<nombre;i++)for(let j=i+1;j<nombre;j++){
    const a=pales[i],b=pales[j];
    for(let x=0;x<a.length;x++)for(let y=0;y<b.length;y++)
      assert(!croise(a[x],a[(x+1)%a.length],b[y],b[(y+1)%b.length]),`collision entre les pales ${i+1} et ${j+1}`);
    assert(!dedans(a[0],b)&&!dedans(b[0],a),`collision entre les pales ${i+1} et ${j+1}`);
  }
}
try{
  for(const pales of [6,12,24]){
    const dir=path.join(tmp,String(pales));fs.mkdirSync(dir);
    const ordre=JSON.parse(JSON.stringify(source));
    ordre.etapes[0].valeurs.pales=pales;
    const sources=ordre.etapes[0].noeuds.filter(n=>n.type==='recette');
    assert.equal(sources.length,4);
    verifierPales(sources.find(n=>n.id==='pale').recette,pales);
    const reps=session(dir,[
      {id:'helice',revision:0,requete:ordre,controles:[{action:'mesurer',ferme:true,maxTriangles:6000}]},
      {id:'export',revision:1,requete:{action:'exporter',nom:'Helice.glb'}}
    ]);
    const construit=reps[0];
    const controle=construit.rapport.controles[0];
    assert(controle.triangles>0&&controle.triangles<=6000);
    assert.equal(controle.objets.length,pales+3);
    assert(controle.objets.every(o=>o.volumeSigneMm3!==null));
    const data=fs.readFileSync(path.join(dir,'Helice.glb'));
    assert.equal(data.toString('ascii',0,4),'glTF');
    const debut=20,fin=debut+data.readUInt32LE(12),g=JSON.parse(data.toString('utf8',debut,fin));
    assert.equal(g.meshes.length,sources.length);
    assert.equal(g.nodes.length,pales+3);
    assert.equal(new Set(g.scenes[g.scene].nodes).size,g.nodes.length);
    assert.equal(g.meshes.length,g.meshes.filter(m=>m.primitives.length===1).length);
    const maillages=new Map();
    for(const n of g.nodes){
      assert(Number.isInteger(n.mesh)&&g.meshes[n.mesh]);
      if(!maillages.has(n.name))maillages.set(n.name,new Set());
      maillages.get(n.name).add(n.mesh);
    }
    for(const n of sources)assert(maillages.has(n.nom),`noeud GLB absent: ${n.nom}`);
    assert.equal(maillages.get('Pale').size,1,'les pales partagent leur maillage source');
    assert.equal([...maillages.values()].flatMap(x=>[...x]).length,sources.length);
  }
  console.log('Hélice : 6, 12 et 24 pales, fermeture, contrôles et GLB vérifiés en session.');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
