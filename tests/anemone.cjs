const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process'),{lireGlb,matrice,transformer}=require('./relire-geste.cjs');
const agent=process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs');
const recette=path.resolve(__dirname,'../examples/Anemone.json');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-anemone-'));
const sortie=nom=>path.join(dir,nom);
function lancer(...a){
  const rep=JSON.parse(execFileSync(process.execPath,[agent,...a],{encoding:'utf8'}));
  assert(rep.ok,rep.erreur);return rep;
}
try{
  const a=sortie('a.galbescene'),b=sortie('b.galbescene'),glb=sortie('a.glb');
  const r=lancer('--requete',recette,'--sortie',a);
  lancer('--requete',recette,'--sortie',b);
  assert.deepEqual(fs.readFileSync(a),fs.readFileSync(b));
  const lots=r.etapes.filter(e=>e.action==='garnir');
  assert.deepEqual(lots.map(e=>e.racines),[607,424,477,301,24]);
  const s=JSON.parse(fs.readFileSync(a));
  assert.equal(s.objets.length,33);assert.equal(s.bases.length,9);
  // L’icosphère est convexe. À sa surface le maximum des distances signées
  // aux plans orientés des faces est nul, y compris au centre d'un triangle.
  const source=s.bases[0],plans=[];
  const point=i=>source.pos.slice(3*i,3*i+3);
  const produit=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  for(let i=0;i<source.faces.length;i+=3){
    const [a,b,c]=source.faces.slice(i,i+3).map(point);
    const [x,y,z]=b.map((v,k)=>v-a[k]),[u,v,w]=c.map((d,k)=>d-a[k]);
    const n=[y*w-z*v,z*u-x*w,x*v-y*u];
    plans.push([n,produit(a,n),Math.hypot(...n)]);
  }
  const cages=require(recette).etapes.filter(e=>e.type==='fibres');
  for(const [i,c] of cages.entries()){
    const fibre=s.objets[i+1],mesh=s.bases[fibre.base];
    assert.equal(fibre.parent,1);
    const nv=(1+c.segments)*c.cotes,n=lots[i].racines;
    assert.equal(mesh.pos.length,3*n*nv);
    assert.equal(mesh.faces.length,3*n*(2*nv-4));
    for(let j=0;j<n;j++){
      const centre=[0,0,0];
      for(let k=0;k<c.cotes;k++)for(let d=0;d<3;d++)
        centre[d]+=mesh.pos[3*(j*nv+k)+d]/c.cotes;
      let distance=-Infinity;
      for(const [n,d,l] of plans)distance=Math.max(distance,(produit(centre,n)-d)/l);
      assert(Math.abs(distance)<1e-10);
      if(j<16)centre.forEach((v,k)=>assert(Math.abs(v-lots[i].apercu[j].p[k])<1e-10));
    }
  }
  lancer(a,'--sortie',glb);
  const {doc,lire}=lireGlb(glb),racine=doc.nodes[0];
  const copies=racine.children.filter(i=>doc.nodes[i].name.startsWith('Étamine '));
  assert.equal(copies.length,24);
  assert.equal(new Set(copies.map(i=>doc.nodes[i].mesh)).size,1);
  assert.equal(doc.meshes.length,9);
  const anim=doc.animations[0],canal=anim.channels.find(c=>c.target.node===0&&c.target.path==='rotation');
  const piste=anim.samplers[canal.sampler],temps=lire(piste.input).flat(),poses=lire(piste.output);
  const position=(i,t)=>transformer(matrice({...racine,rotation:poses[temps.indexOf(t)]}),[...doc.nodes[i].translation,1]);
  assert(temps.includes(0)&&temps.includes(1.5)&&temps.includes(3));
  let excursion=0;
  for(const i of copies){
    const p=position(i,0),q=position(i,1.5);
    assert.deepEqual(p,position(i,3));
    excursion=Math.max(excursion,1000*Math.hypot(...q.map((v,k)=>v-p[k])));
  }
  assert(excursion>7);
  console.log('Anémone : 1 809 fibres ancrées, 24 instances animées, 9 maillages. Excursion maximale',excursion.toFixed(3),'mm.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
