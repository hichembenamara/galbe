'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process'),{inflateSync}=require('node:zlib');

const agent=path.resolve(process.env.GALBE_AGENT||__dirname+'/../dist/galbe-agent.cjs');
const rendu=path.resolve(process.env.GALBE_RENDU||__dirname+'/../dist/galbe-rendu.cjs');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-montage-hdr-'));
const fichier=nom=>path.join(tmp,nom),lire=nom=>fs.readFileSync(fichier(nom));
function cli(script,args,ok=true){
  const r=spawnSync(process.execPath,[script,...args],{cwd:tmp,encoding:'utf8',timeout:60000});
  assert.ifError(r.error);assert.equal(r.status,ok?0:1,r.stderr||r.stdout);
  const bilan=JSON.parse(r.stdout);assert.equal(bilan.ok,ok,r.stdout);
  if(!ok)assert.equal(typeof bilan.erreur,'string');
  return bilan;
}
function png(nom){
  const b=lire(nom),blocs=[];assert.equal(b.toString('hex',0,8),'89504e470d0a1a0a');
  const w=b.readUInt32BE(16),h=b.readUInt32BE(20);assert.deepEqual([w,h,b[24],b[25]],[64,48,8,6]);
  for(let i=8;i<b.length;){const n=b.readUInt32BE(i);if(b.toString('ascii',i+4,i+8)==='IDAT')blocs.push(b.subarray(i+8,i+8+n));i+=n+12;}
  const raw=inflateSync(Buffer.concat(blocs)),rgba=Buffer.alloc(w*h*4);
  for(let y=0;y<h;y++){
    const type=raw[y*(4*w+1)],row=raw.subarray(y*(4*w+1)+1,(y+1)*(4*w+1));assert.equal(type,0);
    for(let i=0;i<row.length;i++)rgba[y*w*4+i]=row[i];
  }
  return rgba;
}
function imageAvi(nom,index){
  const b=lire(nom);assert.equal(b.toString('ascii',0,4),'RIFF');assert.equal(b.toString('ascii',8,12),'AVI ');
  const movi=b.indexOf('movi');assert(movi>=12);assert.equal(b.toString('ascii',movi+4,movi+8),'00db');
  let pos=movi+4;
  for(let i=0;i<index;i++){
    pos+=8+b.readUInt32LE(pos+4);
    assert.equal(b.toString('ascii',pos,pos+4),'01wb');
    pos+=8+b.readUInt32LE(pos+4);
  }
  assert.equal(b.toString('ascii',pos,pos+4),'00db');
  const taille=b.readUInt32LE(pos+4),rgb=b.subarray(pos+8,pos+8+taille),rgba=Buffer.alloc(64*48*4);
  assert.equal(taille,64*48*3);
  for(let y=0;y<48;y++)for(let x=0;x<64;x++){
    const s=3*(y*64+x),d=4*((47-y)*64+x);rgba[d]=rgb[s+2];rgba[d+1]=rgb[s+1];rgba[d+2]=rgb[s];rgba[d+3]=255;
  }
  return rgba;
}

try{
  const exemple=path.resolve(__dirname,'../examples/Prisme.json');
  cli(agent,['--vide','--requete',exemple,'--sortie','Prisme.galbescene']);
  const graph={noeuds:[{id:'src',type:'composee'},{id:'out',type:'exposition',entree:'src',il:-1}],sortie:'out'};
  fs.writeFileSync(fichier('g.json'),JSON.stringify(graph));
  cli(rendu,['Prisme.galbescene','--temps','0','--largeur','64','--vue','camera','--echantillons','1','--lineaire','--sortie','a.galbepasses']);
  cli(rendu,['a.galbepasses','--graphe','g.json','--sortie','img.png']);
  const reference=png('img.png');

  const camera={nom:'fixe',position:[224,-273,139],cible:[22,0,35],focale:75,capteur:36,roulis:10};
  const manifeste={largeur:64,fps:2,echantillons:1,plans:[
    {source:'Prisme.galbescene',images:2,vue:'camera',camera,graphe:graph,sortie:.5},
    {source:'Prisme.galbescene',images:2,vue:'camera',camera:{...camera,position:[180,-245,130]},entree:.5}
  ]};
  fs.writeFileSync(fichier('Film.galbemontage'),JSON.stringify(manifeste));
  const rapport=cli(rendu,['Film.galbemontage','--verifier']);assert.equal(rapport.images,4);assert.equal(rapport.plans.length,2);
  cli(rendu,['Film.galbemontage','--sortie','Film.avi']);
  assert.deepEqual(imageAvi('Film.avi',0),reference,'Graphe du plan avant fondu et traits, même image que la recomposition PNG');

  assert(reference.some((x,i)=>i%4!==3&&x>0));
  for(const i of [1,2])assert(imageAvi('Film.avi',i).every((x,j)=>x===(j%4===3?255:0)),'raccord au noir');
  assert(imageAvi('Film.avi',3).some((x,i)=>i%4!==3&&x>0),'retour du second plan');
  const inutiles=Array.from({length:31},(_,i)=>({id:'extra'+i,type:'lueur',entree:'src',seuil:0,rayon:3,force:1}));
  const grand={...manifeste,largeur:1600,plans:[{...manifeste.plans[0],images:3,graphe:{noeuds:[graph.noeuds[0],...inutiles],sortie:'src'}}]};
  fs.writeFileSync(fichier('Film.galbemontage'),JSON.stringify(grand));
  assert.equal(cli(rendu,['Film.galbemontage','--verifier']).plans[0].noeuds,32);
  for(const invalide of [
    {noeuds:[{id:'src',type:'inconnu'}],sortie:'src'},
    {noeuds:[{id:'out',type:'exposition',entree:'absent',il:-1}],sortie:'out'}
  ]){
    fs.writeFileSync(fichier('Film.galbemontage'),JSON.stringify({...manifeste,plans:[{...manifeste.plans[0],graphe:invalide}]}));
    const avant=fs.readdirSync(tmp).sort();cli(rendu,['Film.galbemontage','--verifier'],false);
    assert.deepEqual(fs.readdirSync(tmp).sort(),avant,'Aucun fichier partiel après refus de --verifier');
    cli(rendu,['Film.galbemontage','--sortie','Refus.avi'],false);
    assert(!fs.existsSync(fichier('Refus.avi')),'Aucun AVI partiel après refus du graphe');
  }
  console.log('Montage HDR : graphe de plan, pixels AVI/PNG, transition et refus atomiques vérifiés.');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
