'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {execFileSync}=require('node:child_process');

const agent=path.resolve(__dirname,'../dist/galbe-agent.cjs');
const cube={action:'ajouter',forme:'cube'};
const inserer={action:'inserer',objet:1,mode:'faces',indices:[2,3],largeur:3,profondeur:-2};
const session=(dossier,commandes)=>execFileSync(process.execPath,[agent,'--session','--dossier',dossier],{
  cwd:dossier,input:commandes.map(([revision,requete],id)=>JSON.stringify({id,revision,requete})).join('\n')+'\n',encoding:'utf8'
}).trim().split('\n').map(JSON.parse);

function triangles(fichier){
  const b=fs.readFileSync(fichier),fin=20+b.readUInt32LE(12);
  assert.deepEqual([b.toString('ascii',0,4),b.readUInt32LE(4),b.readUInt32LE(8),b.toString('ascii',16,20),
    b.toString('ascii',fin+4,fin+8),fin+8+b.readUInt32LE(fin)],['glTF',2,b.length,'JSON','BIN\0',b.length]);
  const g=JSON.parse(b.subarray(20,fin)),bin=b.subarray(fin+8),node=g.nodes[g.scenes[g.scene??0].nodes[0]];
  return g.meshes[node.mesh].primitives.flatMap(p=>{
    const a=g.accessors[p.attributes.POSITION],v=g.bufferViews[a.bufferView],start=(v.byteOffset??0)+(a.byteOffset??0);
    const points=Array.from({length:a.count},(_,i)=>[0,1,2].map(k=>bin.readFloatLE(start+i*12+k*4))).map(([x,y,z])=>[1000*x,-1000*z,1000*y]);
    const ix=p.indices===undefined?points.map((_,i)=>i):(()=>{const a=g.accessors[p.indices],v=g.bufferViews[a.bufferView],start=(v.byteOffset??0)+(a.byteOffset??0),size={5121:1,5123:2,5125:4}[a.componentType],read={5121:'readUInt8',5123:'readUInt16LE',5125:'readUInt32LE'}[a.componentType];return Array.from({length:a.count},(_,i)=>bin[read](start+i*size));})();
    return Array.from({length:ix.length/3},(_,i)=>ix.slice(i*3,i*3+3).map(j=>points[j]));
  });
}
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
function verifier(fichier,modele){
  const faces=triangles(fichier),aretes=new Map(),sommets=new Map();let volume=0,bas=0;
  for(const [a,b,c] of faces){
    const n=cross(sub(b,a),sub(c,a)); assert.ok(Math.hypot(...n)>1e-8,'triangle non dégénéré');
    volume+=dot(a,n)/6;
    if([a,b,c].every(p=>Math.abs(p[2]+15)<.002))bas+=Math.hypot(...n)/2;
    for(const p of [a,b,c]){const k=p.map(x=>Math.round(x*1e6)).join(',');if(!sommets.has(k))sommets.set(k,sommets.size);}
    const ids=[a,b,c].map(p=>sommets.get(p.map(x=>Math.round(x*1e6)).join(',')));
    for(let i=0;i<3;i++){const p=ids[i],q=ids[(i+1)%3],k=[Math.min(p,q),Math.max(p,q)].join(','),e=aretes.get(k)??{n:0,s:0};e.n++;e.s+=p<q?1:-1;aretes.set(k,e);}
  }
  for(const e of aretes.values())assert.deepEqual(e,{n:2,s:0},'maillage fermé et orienté');
  assert.equal(sommets.size-aretes.size+faces.length,modele==='Portee'?0:2,'Euler de la pièce');
  assert(volume>0);
  if(modele==='Portee'){
    const anneau=[...new Set(faces.flat().filter(([x,y,z])=>z>2.5&&Math.hypot(x,y)<15).map(p=>p.join(',')))];
    assert.equal(anneau.length,48);
    const angles=anneau.map(p=>{
      const [x,y,z]=p.split(',').map(Number);
      assert(Math.abs(z-3)<1e-6&&Math.abs(Math.hypot(x,y)-11)<1e-6);
      return Math.atan2(y,x);
    }).sort((a,b)=>a-b);
    for(let i=1;i<48;i++)assert(Math.abs(angles[i]-angles[i-1]-Math.PI/24)<1e-6);
    return;
  }
  if(modele==='Ecrin'){
    assert.equal(faces.length,52);
    // Demi-largeur et altitude locales de chacun des six contours successifs.
    for(const [w,h] of [[15,15],[12.6,15.15],[11.95,16],[11.4,16],[10.55,11],[10,10.6]]){
      const coins=faces.flat().filter(([x,y,z])=>Math.abs(Math.abs(x)-w)<1e-6&&Math.abs(Math.abs(y)-w)<1e-6&&Math.abs(z-h)<1e-6);
      assert.equal(new Set(coins.map(p=>p.join(','))).size,4);
    }
    return;
  }
  assert.ok(Math.abs(volume-25536)<.01,'volume analytique du chanfrein');
  assert.ok(Math.abs(bas-900)<.01,'face inférieure non déplacée');
  const points=faces.flat();
  assert.ok(points.some(p=>Math.abs(p[2]-13)<.002&&Math.abs(Math.abs(p[0])-12)<.002),'largeur 3 mm et fond à z=13');
  assert.ok(points.some(p=>Math.abs(p[2]-15)<.002&&Math.abs(Math.abs(p[0])-15)<.002),'bord extérieur');
  assert.ok(faces.some(t=>t.every(p=>Math.abs(p[1]-15)<.002||Math.abs(p[1]-12)<.002)&&
    t.some(p=>Math.abs(p[2]-13)<.002)&&t.some(p=>Math.abs(p[2]-15)<.002)),'bord incliné');
}

const dossier=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-insertion-'));
try{
  const commandes=[[0,{action:'construire',etapes:[cube]}],[1,{action:'exporter',nom:'avant.galbescene'}],
    [1,{action:'construire',etapes:[inserer]}],[2,{action:'exporter',nom:'insertion.glb'}],
    [2,{action:'exporter',nom:'apres.galbescene'}],
    [2,{action:'construire',etapes:[{...inserer,profondeur:-31}]}],[2,{action:'exporter',nom:'refus-profondeur.galbescene'}],
    [2,{action:'construire',etapes:[{...inserer,largeur:16}]}],[2,{action:'exporter',nom:'refus-largeur.galbescene'}]];
  const r=session(dossier,commandes);
  assert.ok(r[0].ok&&r[1].ok&&r[2].ok&&r[3].ok&&r[4].ok,JSON.stringify(r));
  assert.ok(!r[5].ok&&!r[7].ok&&r[6].ok&&r[8].ok,'intersections refusées sans transaction');
  const apres=fs.readFileSync(path.join(dossier,'insertion.glb'));
  const etat=fs.readFileSync(path.join(dossier,'apres.galbescene'));
  assert.deepEqual(fs.readFileSync(path.join(dossier,'refus-profondeur.galbescene')),etat);
  assert.deepEqual(fs.readFileSync(path.join(dossier,'refus-largeur.galbescene')),etat);
  assert.ok(apres.length>0);
  verifier(path.join(dossier,'insertion.glb'));
  for(const nom of ['Portee','Ecrin']){
    const fichier=path.join(dossier,nom+'.glb');
    execFileSync(process.execPath,[agent,'--requete',path.resolve(__dirname,'../examples',nom+'.json'),'--sortie',fichier]);
    verifier(fichier,nom);
  }
  console.log('Insertion GLB : fermé, volume 25 536 mm³, largeur 3 mm, face inférieure fixe, deux refus atomiques.');
}finally{fs.rmSync(dossier,{recursive:true,force:true});}
