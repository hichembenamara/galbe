'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process'),{inflateSync}=require('node:zlib');

const dossier=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-masques-'));
const fichier=nom=>path.join(dossier,nom);
function cli(outil,args,requete){
  const script=path.join(__dirname,'../dist','galbe-'+outil+'.cjs');
  const r=spawnSync(process.execPath,[script,...args],{cwd:dossier,encoding:'utf8',input:JSON.stringify(requete),timeout:20000});
  assert.ifError(r.error);
  assert.equal(r.status,0,r.stdout+r.stderr);
  const resultat=JSON.parse(r.stdout);
  assert.equal(resultat.ok,true,r.stdout);
  return resultat;
}

const largeur=160,hauteur=120,capteur=36;
// Mire inclinée sur y=x/2. Le bord gauche est plus proche que le droit.
const sommets=[[-20,-10,-13],[24,12,-13],[24,12,17],[-20,-10,17]];
const soleil={nom:'Jour',type:'soleil',position:[5,-100,4],cible:[5,0,4],rgb:[255,255,255],intensite:1000};
const environnement={rgb:[0,0,0],intensite:0,sol:false};
const matieres=['Rouge','Bleu'].map((nom,i)=>({action:'matiere',objet:1,faces:[i],
  matiere:{nom,rgb:i?[0,0,255]:[255,0,0],rough:1,metal:0}}));

function lirePixels(nom){
  const p=fs.readFileSync(fichier(nom)),idat=[];
  assert.deepEqual([p.readUInt32BE(16),p.readUInt32BE(20),p[24],p[25]],[largeur,hauteur,8,6]);
  for(let i=8;i<p.length;){
    const n=p.readUInt32BE(i);
    if(p.toString('ascii',i+4,i+8)==='IDAT')idat.push(p.subarray(i+8,i+8+n));
    i+=12+n;
  }
  const pixels=inflateSync(Buffer.concat(idat)),pas=1+largeur*4;
  assert.equal(pixels.length,pas*hauteur);
  for(let y=0;y<hauteur;y++)assert.equal(pixels[y*pas],0,'filtre PNG du moteur');
  return (x,y)=>{
    const i=y*pas+1+4*x,[r,g,b,a]=pixels.subarray(i,i+4);
    assert.equal(a,255);
    if(Math.max(r,g,b)<5)return 'fond';
    if(r>g+40&&r>b+40)return 'Rouge';
    if(b>r+40&&b>g+40)return 'Bleu';
    return 'indéterminé';
  };
}

function projectionGLB(nom){
  const b=fs.readFileSync(fichier(nom));
  const gltf=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)));
  const noeud=gltf.nodes.find(n=>n.camera!==undefined),m=noeud.matrix;
  const {aspectRatio,yfov}=gltf.cameras[noeud.camera].perspective;
  assert.equal(aspectRatio,largeur/hauteur);
  const f=hauteur/(2*Math.tan(yfov/2));
  return ([x,y,z])=>{
    const d=[x/1000,z/1000,-y/1000].map((v,i)=>v-m[12+i]);
    const [u,v,w]=[0,4,8].map(j=>d.reduce((s,n,i)=>s+n*m[j+i],0));
    return [largeur/2-f*u/w,hauteur/2+f*v/w];
  };
}

try{
  fs.writeFileSync(fichier('mire.obj'),sommets.map(p=>'v '+p.join(' ')).concat('f 1 2 3','f 1 3 4','').join('\n'));
  const bilans=[];
  for(const [focale,roulis] of [[24,0],[44,90]]){
    const camera={nom:'Caméra',position:[5,-100,4],cible:[5,0,4],capteur,focale,roulis};
    const scene=focale+'.galbescene',glb=focale+'.glb',png=focale+'.png';
    cli('agent',['mire.obj','--sortie',scene],{action:'construire',etapes:[...matieres,
      {action:'plateau',plateau:{camera,lumieres:[soleil],environnement}}]});
    const mesure=cli('agent',[scene],{action:'mesurerCadrage',largeur,points:sommets});
    cli('agent',[scene,'--sortie',glb]);
    const rendu=cli('rendu',[scene,'--sortie',png,'--largeur',String(largeur),'--echantillons','4']);
    assert.deepEqual([rendu.vue,rendu.triangles],['camera',2]);
    const f=largeur*focale/capteur,projGLB=projectionGLB(glb),pixel=lirePixels(png);
    const coins=sommets.map(([x,y,z],i)=>{
      const u=(x-5)*f/(y+100),v=(z-4)*f/(y+100);
      const ecran=[largeur/2+(roulis?v:u),hauteur/2+(roulis?u:-v)];
      for(const p of [mesure.points[i].ecran,projGLB(sommets[i])])
        assert(Math.hypot(p[0]-ecran[0],p[1]-ecran[1])<1e-6,'repère '+i+', focale '+focale);
      return ecran;
    });
    const traits=[[0,1],[1,2],[2,3],[3,0],[0,2]].map(([i,j])=>{
      const [x,y]=coins[i],dx=coins[j][0]-x,dy=coins[j][1]-y;
      return (u,v)=>Math.abs((u-x)*dy-(v-y)*dx)/Math.hypot(dx,dy);
    });
    const comptes={fond:0,Rouge:0,Bleu:0};
    for(let y=0;y<hauteur;y++)for(let x=0;x<largeur;x++){
      const u=x+.5,v=y+.5;
      if(traits.some(distance=>distance(u,v)<=Math.SQRT1_2))continue; // Le pixel peut chevaucher une arête.
      const sx=(u-largeur/2)/f,sy=(v-hauteur/2)/f;
      const dx=roulis?sy:sx,dz=roulis?sx:-sy;
      // Rayon (5,-100,4) + t (dx,1,dz) coupant le plan y=x/2.
      const t=102.5/(1-dx/2),X=5+t*dx,Z=4+t*dz;
      let attendu='fond';
      if(X>=-20&&X<=24&&Z>=-13&&Z<=17)
        attendu=(Z+13)/30<(X+20)/44?'Rouge':'Bleu';
      assert.equal(pixel(x,y),attendu,`pixel (${x},${y}), focale ${focale}`);
      comptes[attendu]++;
    }
    assert(Object.values(comptes).every(n=>n>300),'couverture de chaque masque');
    bilans.push({focale,roulis,...comptes});
  }
  console.log('Masques PNG, rayons, cadrage et caméra glTF concordants',bilans);
}finally{fs.rmSync(dossier,{recursive:true,force:true})}
