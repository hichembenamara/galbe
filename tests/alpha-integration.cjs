'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process'),{inflateSync}=require('node:zlib');
const rendu=path.resolve(process.env.GALBE_RENDU||path.join(__dirname,'../dist/galbe-rendu.cjs'));
const dossier=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-alpha-'));
const fichier=nom=>path.join(dossier,nom);
const lire=nom=>fs.readFileSync(fichier(nom));
const enregistrer=(nom,scene)=>fs.writeFileSync(fichier(nom),JSON.stringify(scene));
const plaque={groupe:'Collection',parent:0,visible:true,r:[0,0,0],s:[1,1,1],pile:[],cles:[],base:0,
  rgb:[40,50,180],metal:0,rough:.65};
const scene={galbeScene:12,prochainObjet:3,actif:1,
  bases:[{pos:[-24,0,-15,24,0,-15,24,0,15,-24,0,15],faces:[0,1,2,0,2,3]}],
  objets:[{...plaque,id:1,nom:'Avant',p:[0,-4,0],affectation:[1,1],
    matieres:[{nom:'Rouge',rgb:[210,40,30],metal:0,rough:.65,opacite:.5}]},
    {...plaque,id:2,nom:'Arrière',p:[0,4,0],opacite:.5}],
  plateau:{camera:{nom:'Caméra',position:[0,-100,0],cible:[0,0,0],capteur:36,focale:40,roulis:0},
    lumieres:[{type:'soleil',nom:'Soleil',position:[-10,-50,20],cible:[0,0,0],intensite:600,rgb:[255,244,220],angle:12}],
    environnement:{rgb:[170,180,210],intensite:.55,sol:false}},
  vue:{az:0,el:.4,zoom:.8,pan:[0,0],mid:[0,0,0],diam:60,t:0,soleil:-90,largeur:512,fond:'transparent'}};
function image(source,sortie,options=[],erreur){
  const r=spawnSync(process.execPath,[rendu,source,'--sortie',sortie,...options],{cwd:dossier,encoding:'utf8',timeout:20000});
  assert.ifError(r.error);
  assert.equal(r.stderr,'');
  const rapport=JSON.parse(r.stdout);
  assert.equal(r.status,erreur?1:0,r.stdout);
  assert.equal(rapport.ok,!erreur,r.stdout);
  if(erreur){
    assert.match(rapport.erreur,erreur);
    assert(!fs.existsSync(fichier(sortie)));
  }
  return rapport;
}
function pixelsPNG(b){
  assert.equal(b.toString('hex',0,8),'89504e470d0a1a0a');
  const w=b.readUInt32BE(16),h=b.readUInt32BE(20);
  assert.deepEqual([w,h,...b.subarray(24,29)],[65,49,8,6,0,0,0]);
  const blocs=[];
  for(let i=8;i<b.length;){
    const n=b.readUInt32BE(i);
    assert(i+n+12<=b.length);
    if(b.toString('ascii',i+4,i+8)==='IDAT')blocs.push(b.subarray(i+8,i+8+n));
    i+=n+12;
  }
  const lignes=inflateSync(Buffer.concat(blocs)),pas=1+4*w;
  assert.equal(lignes.length,pas*h);
  for(let y=0;y<h;y++)assert.equal(lignes[y*pas],0);
  return (x,y)=>Array.from(lignes.subarray(y*pas+1+4*x,y*pas+5+4*x));
}
try{
  for(const [vue,fond] of [['camera','transparent'],['planche','studio']]){
    const source=vue+'.galbescene';
    enregistrer(source,{...scene,vue:{...scene.vue,fond}});
    for(const n of [1,4,12]){
      const nom=vue+'-'+n,archive=nom+'.galbepasses',options=['--largeur','65','--vue',vue,'--echantillons',String(n)];
      image(source,nom+'.png',options);
      assert.equal(image(source,archive,options).meta.galbeScene,12);
      const b=lire(archive);
      assert.equal(b.toString('ascii',0,8),'GALBEPAS');assert.equal(b.readUInt32LE(8),2);
      image(archive,nom+'-compose.png');
      const direct=lire(nom+'.png');
      assert.deepEqual(lire(nom+'-compose.png'),direct,nom);
      if(vue==='camera'){
        const pixel=pixelsPNG(direct);
        assert.equal(pixel(32,24)[3],191,'deux plaques à 50 %');
        assert.equal(pixel(0,0)[3],0,'extérieur transparent');
      }
    }
  }
  const avant=scene.objets[0];
  enregistrer('invalide.galbescene',{...scene,objets:[{...avant,matieres:[{...avant.matieres[0],opacite:1.01}]},scene.objets[1]]});
  image('invalide.galbescene','refuse.png',[],/matière|opacit/i);
  const plage=['--debut','0','--fin','1','--fps','10','--echantillons','4'];
  // Seule la matière de face est translucide. 1001 × 751 × 4 × 10 dépasse juste les 30 millions.
  enregistrer('budget.galbescene',{...scene,objets:[avant]});
  image('budget.galbescene','refuse.apng',[...plage,'--largeur','1001'],/30 millions/);
  assert.equal(image('budget.galbescene','court.apng',[...plage,'--largeur','32']).images,10);
  console.log('CLI V12 : alpha 0,75, six recompositions PNG identiques, refus sans sortie et budget du film vérifiés.');
}finally{fs.rmSync(dossier,{recursive:true,force:true})}
