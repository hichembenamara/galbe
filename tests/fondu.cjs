'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {monterFilm}=require(path.resolve(process.env.GALBE_RENDU||path.join(__dirname,'../dist/galbe-rendu.cjs')));
const dossier=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-fondu-'));
const fichier=nom=>path.join(dossier,nom);
const largeur=32,fps=24,h=24,n=48000/fps,fond=[0,255,0];
const source='Plateau.galbescene',camera={nom:'Face',position:[0,-100,0],cible:[0,0,0],capteur:36,focale:40,roulis:0};
const scene={galbeScene:11,prochainObjet:2,actif:1,
  bases:[{pos:[-5,0,-5,5,0,-5,0,0,5],faces:[0,1,2]}],
  objets:[{id:1,nom:'Plaque',groupe:'Collection',parent:0,visible:true,p:[0,0,0],r:[0,0,0],
    s:[1,1,1],pile:[],cles:[],base:0,rgb:[40,50,180],metal:0,rough:.65}],
  vue:{az:0,el:.4,zoom:.8,pan:[0,0],mid:[0,0,0],diam:60,t:0,soleil:-90,largeur:512,fond:'transparent'},
  plateau:{camera,lumieres:[],environnement:{rgb:[170,180,210],intensite:.55,sol:false}}};
function wav(){
  const b=Buffer.alloc(44+8*n*2);
  b.write('RIFF',0);b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);
  b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);
  b.writeUInt32LE(48000,24);b.writeUInt32LE(96000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);
  b.write('data',36);b.writeUInt32LE(b.length-44,40);
  for(let i=44;i<b.length;i+=2)b.writeInt16LE(12000,i);
  return b;
}
function ouvrirAVI(nom){
  const b=fs.readFileSync(fichier(nom)),video=[],audio=[];
  let i=b.indexOf('movi')+4;
  function bloc(type){
    assert.equal(b.toString('ascii',i,i+4),type);
    const taille=b.readUInt32LE(i+4),contenu=b.subarray(i+8,i+8+taille);
    i+=8+taille+(taille%2);
    return contenu;
  }
  while(b.toString('ascii',i,i+4)==='00db'){video.push(bloc('00db'));audio.push(bloc('01wb'));}
  assert.equal(b.toString('ascii',i,i+4),'idx1');
  return {video,audio:Buffer.concat(audio)};
}
const traits=(rgb,opacite)=>[.125,.875].map((x,i)=>({points:[[x,.125]],rgb,largeur:4,opacite:i?opacite:1}));
const piste={debut:0,duree:4/fps,gain:1,attaque:0,relache:0,source:'son.wav'};
const sinus={debut:0,duree:4/fps,gain:.25,attaque:0,relache:0,onde:'sinus',frequence:1200};
const a={source,images:4,traits:traits([255,0,0],.5),pistes:[piste]};
const b={source,images:4,croise:2,traits:traits([0,0,255],.25),pistes:[sinus]};
const q={largeur,fps,fond,plans:[a,b],pistes:[{...piste,gain:.125,duree:6/fps,pan:1}]};
const monter=(q,nom)=>monterFilm(q,dossier,nom?fichier(nom):null);
const srgb=v=>Math.round(255*(v<=.0031308?12.92*v:1.055*v**(1/2.4)-.055));
try{
  fs.writeFileSync(fichier(source),JSON.stringify(scene));
  fs.writeFileSync(fichier(piste.source),wav());
  const sim=monter(q),film=monter(q,'Film.avi');
  assert.deepEqual(sim.plans,film.plans);assert.deepEqual(sim.transitions,film.transitions);
  assert.deepEqual(film.transitions,[{image:2,temps:2/fps,planAvant:0,planApres:1,sortie:0,entree:0,type:'fonduCroise',croise:2}]);
  assert.deepEqual(film.plans.map(p=>[p.premiere,p.suivi.length,p.pistes]),[[0,4,1],[2,4,1]]);
  for(const plan of film.plans)for(const image of plan.suivi)assert.equal(image.length,2);
  assert.deepEqual([film.images,film.duree,film.echantillonsAudio],[6,6/fps,6*n]);
  const {video,audio}=ouvrirAVI('Film.avi');
  assert.equal(video.length,6);assert.equal(audio.length,6*n*4);
  function pixel(frame,x,y){
    const j=3*((h-y-1)*largeur+x);
    return [...frame.subarray(j,j+3)].reverse();
  }
  assert.deepEqual(pixel(video[0],4,3),[255,0,0]);assert.deepEqual(pixel(video[5],4,3),[0,0,255]);
  for(const [i,t] of [[2,.25],[3,.75]]){
    assert.deepEqual(pixel(video[i],4,3),[srgb(1-t),0,srgb(t)]);
    const rouge=(1-t)*128/255,bleu=t*64/255;
    assert.deepEqual(pixel(video[i],28,3),[srgb(rouge),srgb(1-rouge-bleu),srgb(bleu)]);
  }
  for(let j=0;j<6*n;j++){
    const t=Math.max(0,Math.min(1,(j-2*n+.5)/(2*n)));
    const onde=8192*Math.sin(2*Math.PI*1200*(j-2*n)/48000);
    const gauche=12000*(1-t)+onde*t;
    for(const c of [0,1]){
      const attendu=Math.round(gauche+1500*c);
      assert(Math.abs(audio.readInt16LE(4*j+2*c)-attendu)<=1,'PCM à '+j+', canal '+c);
    }
  }

  const court={source,images:1,traits:a.traits},autre={...court,traits:b.traits,croise:1};
  monter({...q,plans:[court,autre,{...court,croise:0}],pistes:[]},'Un.avi');
  const un=ouvrirAVI('Un.avi').video;
  assert.equal(un.length,2);assert.deepEqual(pixel(un[0],4,3),[188,0,188]);assert.deepEqual(pixel(un[1],4,3),[255,0,0]);
  const sans={...q,plans:[court,court],pistes:[]},classique=monter(sans,'Coupe.avi');
  assert(!('transitions' in classique));
  monter({...sans,plans:[court,{...court,croise:0,pistes:[]}]},'Zero.avi');
  assert.deepEqual(fs.readFileSync(fichier('Coupe.avi')),fs.readFileSync(fichier('Zero.avi')));

  for(const [plans,erreur] of [
    [[{...court,croise:1}],/croisé/],[[court,{...autre,croise:null}],/croisé/],
    [[court,{...autre,croise:1.5}],/croisé/],[[court,{...autre,croise:-1}],/croisé/],
    [[court,{...autre,croise:2,images:3}],/croisé/],[[a,{...autre,croise:2}],/croisé/],
    [[a,b,{...b,croise:3}],/trois plans/],[[a,{...b,pistes:null}],/32 pistes/],
    [[court,{...court,pistes:[piste]}],/audio/],[[a,{...b,pistes:[{...piste,source:'../son.wav'}]}],/WAV/],
    [[a,{...b,pistes:Array(32).fill(sinus)}],/32 pistes/]
  ]){
    const requete={...q,plans,pistes:[]};
    for(const nom of [null,'Refus.avi'])assert.throws(()=>monter(requete,nom),erreur);
  }
  // 20 images par plan, dont 20 superposées : 20 × 4 × 1024 × 768 passent, deux fois ce coût dépassent le plafond.
  const lourd={source,images:20};
  assert.throws(()=>monter({largeur:1024,fps,echantillons:4,plans:[lourd,{...lourd,croise:20}]}),/120 millions/);
  assert(!fs.readdirSync(dossier).some(n=>n==='Refus.avi'||n.startsWith('.galbe-rendu-')));
  console.log('Fondu croisé vérifié sur les pixels opaques et translucides, les deux canaux PCM, le suivi et les budgets.');
}finally{fs.rmSync(dossier,{recursive:true,force:true});}
