'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const agent=path.resolve(process.env.GALBE_AGENT||__dirname+'/../dist/galbe-agent.cjs');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-polygones-'));
const fichier=nom=>path.join(dir,nom),lire=nom=>fs.readFileSync(fichier(nom),'utf8');
const pos=[[0,0],[2,0],[0,2],[0,-2],[2,-2],[4,0],[8,0],[8,1],[5,1],[5,4],[4,4]].map(([x,y])=>[x,y,1]);
const contours=[[0,1,2],[1,0,3,4],[5,6,7,8,9,10]];
const uv=contours.map((c,p)=>c.map((_,k)=>[(p+1)/4,k/8]));
const lecture={action:'polygones',objet:1},exporter={action:'exporterPolygones',objet:1};
function lancer(args,input='',statut=0){
  const r=spawnSync(process.execPath,[agent,...args],{cwd:dir,input,encoding:'utf8',timeout:30000});
  assert.ifError(r.error);assert.equal(r.status,statut,r.stdout+r.stderr);
  return r.stdout.trim().split('\n').map(JSON.parse);
}
function direct(nom,req,sortie,ok=true){
  const [r]=lancer([nom,...(sortie?['--sortie',sortie]:[])],JSON.stringify(req),ok?0:1);
  assert.equal(r.ok,ok,JSON.stringify(r));return r;
}
function verifierOBJ(nom){
  const v=[],vt=[],faces=[];
  for(const ligne of lire(nom).split(/\r?\n/)){
    const [tag,...champs]=ligne.split('#')[0].trim().split(/\s+/);
    if(tag==='v')v.push(champs.map(Number));
    if(tag==='vt')vt.push(champs.map(Number));
    if(tag==='f')faces.push(champs.map(coin=>{
      const [i,t]=coin.split('/').map(Number);
      assert(i&&t);return [v.at(i>0?i-1:i),vt.at(t>0?t-1:t)];
    }));
  }
  assert.deepEqual(faces,contours.map((c,p)=>c.map((s,k)=>[pos[s],uv[p][k]])));
}
try{
  const entete=[...pos.map(v=>'v '+v.join(' ')),...uv.flat().map(t=>'vt '+t.join(' '))].join('\n')+'\n';
  let t=0;
  const faces=contours.map(c=>'f '+c.map(s=>(s-pos.length)+'/'+(t++-uv.flat().length)).join(' '));
  fs.writeFileSync(fichier('source.obj'),entete+faces.join('\n')+'\n');
  lancer(['source.obj','--sortie','piece.galbescene']);
  const scene=JSON.parse(lire('piece.galbescene')),base=scene.objets[0].base;
  assert.equal(scene.galbeScene,7);assert.deepEqual(base.pos,pos.flat());
  const r=direct('source.obj',lecture);
  assert.deepEqual([r.action,r.objet,r.total,r.debut,r.suite],[lecture.action,1,3,0,null]);
  assert.deepEqual(direct('piece.galbescene',lecture).elements,r.elements);
  assert.deepEqual(r.elements.map(e=>e.sommets),contours);
  const arete=(a,b)=>a<b?a+','+b:b+','+a;
  const indexAretes=new Map();
  for(let i=0;i<base.faces.length;i++){
    const cle=arete(base.faces[i],base.faces[i-i%3+(i%3+1)%3]);
    if(!indexAretes.has(cle))indexAretes.set(cle,indexAretes.size);
  }
  assert.deepEqual(r.elements.flatMap(e=>e.triangles).sort((a,b)=>a-b),[0,1,2,3,4,5,6]);
  for(const [p,e] of r.elements.entries()){
    const c=contours[p],bords=new Set(c.map((a,k)=>indexAretes.get(arete(a,c[(k+1)%c.length]))));
    assert.equal(e.id,p+1);assert.deepEqual(e.uv,uv[p]);assert.equal(e.triangles.length,c.length-2);
    assert.deepEqual(new Set(e.aretes),bords);assert.equal(e.aretes.length,c.length);
    const diagonales=new Set();let surface=0;
    for(const f of e.triangles){
      const ids=base.faces.slice(3*f,3*f+3);assert(ids.every(s=>c.includes(s)));
      const [a,b,d]=ids.map(s=>pos[s]),aire=(b[0]-a[0])*(d[1]-a[1])-(b[1]-a[1])*(d[0]-a[0]);
      assert(aire>0);surface+=aire;
      for(const [k,s] of ids.entries()){
        assert.deepEqual(base.uv.slice(6*f+2*k,6*f+2*k+2),uv[p][c.indexOf(s)]);
        const ix=indexAretes.get(arete(s,ids[(k+1)%3]));if(!bords.has(ix))diagonales.add(ix);
      }
    }
    assert.equal(surface,[4,8,14][p]);assert.equal(e.diagonales.length,c.length-3);assert.deepEqual(new Set(e.diagonales),diagonales);
  }
  for(const [debut,limite,suite] of [[0,2,2],[2,1,null]]){
    const page=direct('piece.galbescene',{...lecture,debut,limite});
    assert.deepEqual([page.total,page.debut,page.suite,page.elements],[3,debut,suite,r.elements.slice(debut,debut+limite)]);
  }
  for(const options of [{objet:99},{debut:-1},{limite:0},{limite:257},{limite:1.5}])
    direct('piece.galbescene',{...lecture,...options},null,false);
  direct('piece.galbescene',exporter,'cli.obj');verifierOBJ('cli.obj');
  const retour={...exporter,nom:'retour.obj'};
  const lignes=[[undefined,lecture],[undefined,retour],[1,retour],[0,retour],[0,lecture],[0,{action:'etat'}]];
  const session=lancer(['--session','piece.galbescene','--dossier','.'],
    lignes.map(([revision,requete],id)=>JSON.stringify({id,revision,requete})).join('\n'));
  assert.deepEqual(session.map(q=>q.ok),[true,false,false,true,true,true],JSON.stringify(session));
  assert(session.every(q=>q.revision===0));assert(session.slice(1,3).every(q=>q.diagnostic.code==='REVISION'));
  assert.deepEqual(session[0].rapport.elements,r.elements);assert.deepEqual(session[4].rapport.elements,r.elements);
  assert.equal(session[5].rapport.annuler,false);verifierOBJ('retour.obj');
  const coins=r.elements[2].triangles.flatMap(f=>[3*f,3*f+1,3*f+2]);
  const coin=coins.find(i=>coins.some(j=>j!==i&&base.faces[j]===base.faces[i]));
  assert.notEqual(coin,undefined);base.uv[2*coin]+=.125;
  fs.writeFileSync(fichier('couture.galbescene'),JSON.stringify(scene));
  direct('couture.galbescene',exporter,'impossible.obj',false);assert(!fs.existsSync(fichier('impossible.obj')));
  for(const [i,face] of ['f 1 4 2 5','f 1 2 2 3','f 1 2 3 0','f 2/1 1 4 5'].entries()){
    fs.writeFileSync(fichier('invalide.obj'),entete+face);
    const nom='invalide'+i+'.galbescene';lancer(['invalide.obj','--sortie',nom],'',1);assert(!fs.existsSync(fichier(nom)));
  }
  fs.writeFileSync(fichier('nu.obj'),entete+'f 2 1 4 5\n');
  assert.equal(direct('nu.obj',lecture).elements[0].uv,undefined);
  direct('nu.obj',exporter,'sans-uv.obj');
  assert.deepEqual(direct('sans-uv.obj',lecture),direct('nu.obj',lecture));
  const detacher={action:'construire',etapes:[{action:'separer',objet:1,faces:[r.elements[2].triangles[0]]}]};
  direct('piece.galbescene',detacher,'partiel.galbescene');
  for(const objet of [1,2]){
    direct('partiel.galbescene',{...exporter,objet},'partiel.obj',false);
    assert(!fs.existsSync(fichier('partiel.obj')));
  }
  // 199 999 triangles et un quadrangle supplémentaire excèdent la limite avant préparation.
  fs.writeFileSync(fichier('trop.obj'),entete+'f 1 2 3\n'.repeat(199999)+'f 2 1 4 5\n');
  const [refus]=lancer(['trop.obj','--sortie','trop.galbescene'],'',1);
  assert.match(refus.erreur,/200 000 triangles/);
  assert(!fs.existsSync(fichier('trop.galbescene')));
  console.log('Polygones OBJ en CLI et session, contours, triangulation, UV, révision et refus atomiques vérifiés.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
