'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process'),{inflateSync}=require('node:zlib');

const rendu=path.resolve(process.env.GALBE_RENDU||path.join(__dirname,'../dist/galbe-rendu.cjs'));
const agent=path.resolve(process.env.GALBE_AGENT||path.join(__dirname,'../dist/galbe-agent.cjs'));
const dossier=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-multipasse-'));
const fichier=nom=>path.join(dossier,nom);
const lire=nom=>fs.readFileSync(fichier(nom));

// La plaque inclinée avance vers la caméra sur sa moitié gauche. Le premier objet est masqué.
const objet={nom:'Plaque',groupe:'Collection',parent:0,p:[0,0,0],r:[0,0,0],s:[1,1,1],
  rgb:[80,160,50],metal:0,rough:.6,pile:[],cles:[],base:0};
const scene={galbeScene:11,prochainObjet:10,actif:9,
  objets:[{...objet,id:1,visible:false},{...objet,id:9,visible:true,
    matieres:[{nom:'Cuivre',rgb:[180,70,30],metal:.3,rough:.4}],affectation:[0,1]}],
  bases:[{pos:[-24,-12,-15,24,12,-15,24,12,15,-24,-12,15],faces:[0,1,2,0,2,3]}],
  plateau:{camera:{nom:'Caméra',position:[0,-100,0],cible:[0,0,0],capteur:36,focale:40,roulis:0},
    environnement:{rgb:[170,180,210],intensite:.55,sol:false}},
  vue:{az:0,el:.4,zoom:.8,pan:[0,0],mid:[0,0,0],diam:60,t:0,soleil:-90,largeur:512,fond:'transparent'}};

function executer(script,args,input){
  const r=spawnSync(process.execPath,[script,...args],{cwd:dossier,input,encoding:'utf8',timeout:15000});
  assert.ifError(r.error);
  assert.equal(r.stderr,'');
  return r;
}
function image(source,sortie,options=[],ok=true){
  const r=executer(rendu,[source,'--sortie',sortie,...options]);
  assert.equal(r.status,ok?0:1,r.stdout);
  const rapport=JSON.parse(r.stdout);
  assert.equal(rapport.ok,ok,r.stdout);
  if(!ok)assert(rapport.erreur);
  return rapport;
}
function png(nom){
  const p=lire(nom),blocs=[];
  assert.equal(p.toString('hex',0,8),'89504e470d0a1a0a');
  const w=p.readUInt32BE(16),h=p.readUInt32BE(20);
  assert.deepEqual([w,h,...p.subarray(24,29)],[65,49,8,6,0,0,0]);
  for(let i=8;i<p.length;){
    const n=p.readUInt32BE(i);
    assert(i+n+12<=p.length);
    if(p.toString('ascii',i+4,i+8)==='IDAT')blocs.push(p.subarray(i+8,i+8+n));
    i+=n+12;
  }
  const lignes=inflateSync(Buffer.concat(blocs)),pas=1+4*w;
  assert.equal(lignes.length,h*pas);
  for(let y=0;y<h;y++)assert.equal(lignes[y*pas],0);
  return (x,y)=>[...lignes.subarray(y*pas+1+4*x,y*pas+5+4*x)];
}
function session(demandes){
  const input=demandes.map(([revision,requete],id)=>JSON.stringify({id,revision,requete})).join('\n');
  const r=executer(agent,['--session','transparent.galbescene','--dossier','session'],input);
  assert.equal(r.status,0,r.stdout);
  const reponses=r.stdout.trim().split('\n').map(l=>JSON.parse(l));
  assert.equal(reponses.length,demandes.length);
  reponses.forEach((v,id)=>{assert.equal(v.id,id);assert.equal(v.revision,0)});
  return reponses;
}

try{
  const principal='camera-4.galbepasses';
  for(const [vue,fond] of [['camera','transparent'],['planche','studio']]){
    const source=fond+'.galbescene',original=JSON.stringify({...scene,vue:{...scene.vue,fond}});
    fs.writeFileSync(fichier(source),original);
    for(const n of [1,4,12]){
      const nom=vue+'-'+n,options=['--largeur','65','--echantillons',String(n)];
      if(vue==='planche')options.push('--vue',vue); // Sans --vue, priorité à la caméra V11.
      const direct=image(source,nom+'.png',options);
      assert.equal(direct.vue,vue);
      image(source,nom+'.galbepasses',options);
      image(nom+'.galbepasses',nom+'-compose.png');
      assert.deepEqual(lire(nom+'-compose.png'),lire(nom+'.png'),nom+' : recomposition neutre');
    }
    assert.equal(lire(source).toString(),original);
  }
  fs.renameSync(fichier('transparent.galbescene'),fichier('reserve'));
  const passe=(nom,options=[],couche=nom)=>{
    image(principal,nom+'.png',['--passe',couche,...options]);
    return png(nom+'.png');
  };
  const direct=png('camera-4.png'),alpha=passe('alpha'),premier=passe('premier'),fond=passe('fond');
  const profondeur=passe('profondeur',['--proche','80','--loin','120']),normale=passe('normale');
  const masque=passe('objet',['--id','9']),matiere=passe('matiere',['--id','2']);
  const noir=[0,0,0,255],blanc=[255,255,255,255];
  assert.deepEqual(masque(0,0),noir);
  for(const x of [23,41])assert.deepEqual(masque(x,24),blanc,'identifiant d’objet 9');
  assert.deepEqual(matiere(23,24),blanc,'seconde matière sur le triangle supérieur gauche');
  assert.deepEqual(matiere(41,24),noir,'matière par défaut sur le triangle inférieur droit');
  const gris=(x,y)=>{
    const [r,g,b]=profondeur(x,y);
    assert.equal(r,g);assert.equal(g,b);
    return r;
  };
  assert(gris(23,24)-gris(41,24)>50,'le point proche est plus clair que le point éloigné');
  assert(Math.abs(gris(32,24)-128)<=2,'au centre, 100 mm entre les bornes 80 et 120 mm');
  const n=normale(32,24);
  assert(Math.max(...n.slice(0,3))-Math.min(...n.slice(0,3))>60,'normale de la plaque en RVB');
  let bord=0,interieur=0;
  for(let y=0;y<49;y++)for(let x=0;x<65;x++){
    const a=direct(x,y)[3];
    assert.deepEqual(alpha(x,y),[a,a,a,255]);
    assert.equal(premier(x,y)[3],a);
    assert.equal(fond(x,y)[3],0,'fond transparent enregistré');
    if(a>0&&a<255)bord++;
    if(a===255)interieur++;
  }
  assert(bord>5&&interieur>150,'bord sous-pixellique et intérieur de la plaque');
  for(const [nom,options] of [['expose',['--exposition','1']],['balance',['--balance','1,.5,1']],
    ['brume',['--brume','50,80,234,255,255']]]){
    const pixel=passe(nom,options,'composee');
    assert.notDeepEqual(pixel(32,24),direct(32,24),nom+' affecte la plaque');
  }
  const remplace=passe('remplace',['--fond','255,255,255'],'composee');
  assert.deepEqual(remplace(0,0),blanc);
  assert.deepEqual(remplace(32,24),direct(32,24));

  fs.renameSync(fichier('reserve'),fichier('transparent.galbescene'));
  const archive=lire(principal),avant=lire('camera-4.png');
  image('transparent.galbescene',principal,['--largeur','65'],false);
  image(principal,'camera-4.png',[],false);
  assert.deepEqual(lire(principal),archive);assert.deepEqual(lire('camera-4.png'),avant);
  fs.writeFileSync(fichier('tronque.galbepasses'),archive.subarray(0,Math.floor(archive.length/2)));
  image('tronque.galbepasses','refus.png',[],false);
  const altere=Buffer.from(archive);
  altere[Math.floor(altere.length/2)]^=1;
  fs.writeFileSync(fichier('altere.galbepasses'),altere);
  image('altere.galbepasses','refus.png',[],false);
  for(const options of [['--passe','inconnue'],['--passe','normale','--id','9'],['--passe','alpha','--loin','1'],
    ['--passe','objet','--exposition','1'],['--passe','profondeur','--proche','120','--loin','80']]){
    image(principal,'refus.png',options,false);
  }
  assert(!fs.existsSync(fichier('refus.png')));

  fs.mkdirSync(fichier('session'));
  const rendre={action:'rendre',nom:'a.galbepasses',largeur:65,echantillons:4};
  const composer={action:'composer',source:rendre.nom,nom:'b.png',passe:'objet',id:9};
  const reponses=session([[undefined,rendre],[0,rendre],[undefined,composer],[1,composer],[0,composer],
    [0,rendre],[0,composer],[0,{...rendre,nom:'../intrus.galbepasses'}],
    [0,{...composer,source:'../'+principal,nom:'hors.png'}],[0,{...composer,nom:'../intrus.png'}],
    [0,{action:'etat'}]]);
  assert.deepEqual(reponses.map(v=>v.ok),[false,true,false,false,true,false,false,false,false,false,true],
    JSON.stringify(reponses));
  assert.deepEqual(lire('session/b.png'),lire('objet.png'));
  assert.equal(reponses.at(-1).rapport.annuler,false);
  assert.deepEqual(fs.readdirSync(fichier('session')).sort(),['a.galbepasses','b.png']);
  assert(!fs.existsSync(fichier('intrus.galbepasses'))&&!fs.existsSync(fichier('intrus.png')));
  console.log('Multipasse CLI et session OK. Six recompositions identiques, caméra V11, planche impaire, masques, profondeur, couverture et refus vérifiés.');
}finally{fs.rmSync(dossier,{recursive:true,force:true})}
