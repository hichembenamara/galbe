'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');

const agent=path.resolve(process.env.GALBE_AGENT||__dirname+'/../dist/galbe-agent.cjs');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-scan-reel-'));
const fichier=nom=>path.join(dir,nom);
const rgb=[[128,64,200],[220,128,20],[90,200,128],[32,128,240]];
function lineaire(v){v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}
function lancer(args,input=''){
  const r=spawnSync(process.execPath,[agent,...args],{cwd:dir,input,encoding:'utf8',timeout:30000});
  assert.ifError(r.error);assert.equal(r.status,0,r.stderr||r.stdout);
  return r.stdout.trim().split('\n').map(JSON.parse);
}
function lireAccessor(glb,doc,index){
  const a=doc.accessors[index],v=doc.bufferViews[a.bufferView];
  const dims={SCALAR:1,VEC2:2,VEC3:3,VEC4:4},dim=dims[a.type];
  assert(dim);assert.equal(a.componentType,5126);
  const start=28+glb.readUInt32LE(12)+v.byteOffset+(a.byteOffset||0);
  const stride=v.byteStride||dim*4,out=[];
  for(let i=0;i<a.count;i++)for(let j=0;j<dim;j++)out.push(glb.readFloatLE(start+i*stride+j*4));
  return out;
}

try{
  fs.writeFileSync(fichier('scan.ply'),[
    'ply','format ascii 1.0','element vertex 4','property float x','property float y','property float z',
    'property uchar red','property uchar green','property uchar blue','element face 2',
    'property list uchar int vertex_indices','end_header',
    `-15 -15 0 ${rgb[0].join(' ')}`,`15 -15 0 ${rgb[1].join(' ')}`,
    `15 15 0 ${rgb[2].join(' ')}`,`-15 15 0 ${rgb[3].join(' ')}`,
    '3 0 1 2','3 0 2 3',''
  ].join('\n'));
  const reqs=[
    {action:'construire',etapes:[
      {action:'ajouter',forme:'plan',nom:'Cage'},
      {action:'transfererCouleur',objet:2,source:1,nom:'Scan',ecartMaxMm:.001},
      {action:'regler',objet:1,visible:false}
    ]},
    {action:'exporter',nom:'scan.glb'}
  ];
  const result=lancer(['--session','scan.ply','--dossier',dir],reqs.map((requete,id)=>
    JSON.stringify({id,revision:id,requete})).join('\n')+'\n');
  assert.equal(result.length,2);assert(result.every(r=>r.ok),JSON.stringify(result));
  assert.equal(result[0].revision,1);assert.equal(result[0].rapport.etapes[1].nom,'Scan');
  assert.equal(result[1].revision,1);assert.equal(result[1].rapport.format,'glb');

  const glb=fs.readFileSync(fichier('scan.glb'));
  assert.equal(glb.toString('ascii',0,4),'glTF');
  const jsonLength=glb.readUInt32LE(12),doc=JSON.parse(glb.toString('utf8',20,20+jsonLength).trim());
  assert.equal(doc.meshes.length,1);assert.equal(doc.nodes.length,1);
  const primitive=doc.meshes[0].primitives[0],colors=lireAccessor(glb,doc,primitive.attributes.COLOR_0);
  const positions=lireAccessor(glb,doc,primitive.attributes.POSITION);
  assert.equal(colors.length,12);assert.equal(positions.length,12);
  const attendus=[
    [-.015,0,.015,rgb[0]],[.015,0,.015,rgb[1]],
    [.015,0,-.015,rgb[2]],[-.015,0,-.015,rgb[3]]
  ];
  for(let i=0;i<positions.length/3;i++){
    const p=positions.slice(3*i,3*i+3),attendu=attendus.find(x=>x.slice(0,3).every((v,k)=>Math.abs(v-p[k])<1e-7));
    assert(attendu,`position exportée inconnue: ${p}`);
    for(let c=0;c<3;c++)assert(Math.abs(colors[3*i+c]-lineaire(attendu[3][c]))<1e-6,
      `COLOR_0 ${i}/${c}: ${colors[3*i+c]} != ${lineaire(attendu[3][c])}`);
  }
  console.log('Scan PLY -> cage -> transfert RVB -> GLB : COLOR_0 linéaire et source masquée vérifiés.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
