// Compare les diagnostics de l’agent aux identifiants lus dans la passe du traceur.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const agent=process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs');
const exemples=path.resolve(__dirname,'../examples');
const dossier=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-inspection-'));
const lire=nom=>fs.readFileSync(path.join(dossier,nom));
function session(source,lignes){
  const cmd=source?['--session',source]:['--session'];
  const s=execFileSync(process.execPath,[agent,...cmd,'--dossier','.'],{cwd:dossier,timeout:120000,
    input:lignes.map(l=>JSON.stringify(l)).join('\n')+'\n',encoding:'utf8'});
  const reponses=s.trim().split('\n').map(l=>JSON.parse(l));
  assert.deepEqual(reponses.map(r=>r.id),lignes.map(l=>l.id));
  for(const r of reponses)assert.equal(r.ok,true,r.id+' '+r.erreur);
  return Object.fromEntries(reponses.map(r=>[r.id,r]));
}
function passe(nom,pose,cible){
  const p=lire(nom+'.galbepasses'),w=240,h=180;
  assert.equal(p.toString('ascii',0,8),'GALBEPAS');
  const version=p.readUInt32LE(8),taille=p.readUInt32LE(12);
  assert.equal(version,1);
  const meta=JSON.parse(p.toString('utf8',16,16+taille));
  assert.deepEqual([meta.largeur,meta.hauteur,meta.vue,meta.temps],[w,h,'camera',0]);
  const debut=Math.ceil((16+taille)/8)*8+64*w*h;
  let visibles=0,intersection=0,union=0;
  const min=[w,h],max=[-1,-1];
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    let dedans=false;
    for(let i=0;i<cible.length;i++){
      const [a,b]=cible[i],[c,d]=cible[(i+1)%cible.length];
      if((b>y+.5)!==(d>y+.5)&&(x+.5)<(c-a)*(y+.5-b)/(d-b)+a)dedans=!dedans;
    }
    const touche=p.readUInt32LE(debut+4*(y*w+x))===2;
    if(touche)visibles++;
    if(touche&&dedans)intersection++;
    if(touche||dedans)union++;
    if(touche!==dedans){
      min[0]=Math.min(min[0],x);min[1]=Math.min(min[1],y);
      max[0]=Math.max(max[0],x);max[1]=Math.max(max[1],y);
    }
  }
  assert.deepEqual([pose.visibles,pose.intersection,pose.union,pose.iou,pose.ecartPx,pose.bornesEcartPx],
    [visibles,intersection,union,intersection/union,union-intersection,{min,max}]);
}
try{
  const orion=path.join(exemples,'Orion.json');
  execFileSync(process.execPath,[agent,'--requete',orion,'--sortie','Orion.galbescene'],{cwd:dossier});
  const lignes=fs.readFileSync(path.join(exemples,'Inspection.jsonl'),'utf8').trim().split('\n').map(l=>JSON.parse(l));
  const commandes=lignes.find(q=>q.id==='correction').controles;
  for(const ligne of lignes)if(['avant','apres'].includes(ligne.id)){
    ligne.requete.nom=ligne.id+'.galbepasses';ligne.requete.largeur=240;ligne.requete.echantillons=1;
  }
  const r=session('Orion.galbescene',lignes);
  const avant=r.silhouette.rapport.poses[0];
  assert(avant.visibilite<.1&&avant.occultants.some(o=>o.objet===24&&o.pixels>100));
  assert.equal(r.jeu.rapport.poses[0].etat,'croisement');
  assert.equal(r.jeu.rapport.poses[0].distanceMm,0);
  assert.deepEqual([r.essai.revision,r.correction.revision,r.glb.revision],[1,2,2]);
  assert.deepEqual(r.essai.rapport.controles,r.correction.rapport.controles);
  const [vue,jeu,silhouette]=r.correction.rapport.controles;
  assert.equal(vue.poses.length,41);assert.equal(jeu.poses.length,41);
  assert(vue.poses.every(p=>p.visibles>=370&&!p.occultants.some(o=>o.objet>=24)));
  assert(jeu.poses.every(p=>p.etat==='separe'&&p.distanceMm>9));
  const apres=silhouette.poses[0];
  assert(apres.iou>.65&&avant.iou<.15);
  passe('avant',avant,commandes[2].cible);
  passe('apres',apres,commandes[2].cible);
  const ret=session('Inspection.glb',commandes.map((requete,id)=>({id,requete})));
  const erreur=Math.max(...jeu.poses.map((p,i)=>Math.abs(p.distanceMm-ret[1].rapport.poses[i].distanceMm)));
  // Les pistes GLB sont compactées à 0,01° par axe à la lecture. Ici on exige moins de 5 µm de dérive.
  assert(erreur<.005,erreur);
  assert(Math.abs(ret[2].rapport.poses[0].iou-apres.iou)<.001);
  const pixels=Math.max(...vue.poses.map((p,i)=>Math.abs(p.visibles-ret[0].rapport.poses[i].visibles)));
  assert(pixels<=2,pixels);
  console.log('Inspection sur 41 poses, pixels',avant.visibles,apres.visibles,'IoU',avant.iou,apres.iou,
    'jeu minimum',Math.min(...jeu.poses.map(p=>p.distanceMm)),'mm, écarts GLB',erreur,'mm et',pixels,'px.');
}finally{fs.rmSync(dossier,{recursive:true,force:true})}
