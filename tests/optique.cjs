// Le recul compense le changement de focale. La largeur du produit reste stable,
// mais deux repères de même longueur à l'avant et à l'arrière changent de rapport.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const agent=path.resolve(process.env.GALBE_AGENT||path.join(__dirname,'../dist/galbe-agent.cjs'));
const recette=path.resolve(__dirname,'../examples/Optique.json');
const dossier=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-optique-test-'));
function lancer(...args){
  const rapport=JSON.parse(execFileSync(process.execPath,[agent,...args],{cwd:dossier,encoding:'utf8'}));
  assert.equal(rapport.ok,true);
  return rapport;
}
function requete(nom,q){
  fs.writeFileSync(path.join(dossier,nom),JSON.stringify(q));
  return nom;
}
const segment=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
try{
  const modele=lancer('--requete',recette,'--sortie','studio.galbescene');
  assert.equal(modele.etapes.filter(e=>e.action==='fabriquer').length,24);
  assert(modele.trianglesEvalues>0&&modele.trianglesEvalues<20000);
  assert.equal(modele.triangles,modele.trianglesEvalues);
  assert.deepEqual(modele.etapes.filter(e=>e.action==='matiere').map(e=>e.faces),[12,96]);

  const {plateau}=JSON.parse(fs.readFileSync(path.join(dossier,'studio.galbescene'),'utf8'));
  const {camera}=plateau;
  assert.equal(camera.focale,60);
  assert.equal(camera.capteur,36);
  const focale=32;
  camera.position=camera.cible.map((c,i)=>c+(camera.position[i]-c)*focale/camera.focale);
  camera.focale=focale;
  const recul=requete('recul.json',{action:'construire',etapes:[{action:'plateau',plateau}]});
  lancer('studio.galbescene','--requete',recul,'--sortie','proche.galbescene');

  // Pupille, centre de baïonnette, index vermillon et extrémités de deux règles de 8 mm.
  const points=[[31.887,0,35.481],[-42.582,0,25.016],[33.002,-12.055,60.598],
    [31.887,8,35.481],[-42.582,8,25.016]];
  const mesure=requete('cadre.json',{action:'mesurerCadrage',largeur:640,margePx:36,points});
  function mesurer(scene){
    const r=lancer(scene,'--requete',mesure);
    assert.deepEqual([r.largeur,r.hauteur,r.objets.length],[640,480,24]);
    assert(r.objets.every(o=>o.derriere===0&&o.horsCadre===0));
    assert(r.points.every(p=>p.dansCadre));
    const [avant,arriere,index,av8,ar8]=r.points.map(p=>p.ecran);
    assert(avant[0]>380&&arriere[0]<260&&index[1]<180);
    assert(r.points[0].profondeurMm<r.points[1].profondeurMm);
    for(const [nom,point] of [['Pupille et lentille arrière',avant],['Baïonnette en acier',arriere],
        ['Repères de calage',index]]){
      const {min,max}=r.objets.find(o=>o.nom===nom).bornesPx;
      assert(point.every((v,i)=>v>=min[i]&&v<=max[i]),nom);
    }
    const gauche=Math.min(...r.objets.map(o=>o.bornesPx.min[0]));
    const droite=Math.max(...r.objets.map(o=>o.bornesPx.max[0]));
    return {largeur:droite-gauche,rapport:segment(avant,av8)/segment(arriere,ar8)};
  }
  const studio=mesurer('studio.galbescene'),proche=mesurer('proche.galbescene');
  assert(studio.largeur>400&&studio.largeur<460);
  assert(Math.abs(proche.largeur/studio.largeur-1)<.03);
  assert(studio.rapport>1&&proche.rapport>studio.rapport+.07);
  console.log(`Optique OK — 24 objets, ${modele.triangles} triangles. À 60 et 32 mm, largeurs ${studio.largeur.toFixed(1)} et ${proche.largeur.toFixed(1)} px, rapports avant/arrière ${studio.rapport.toFixed(3)} et ${proche.rapport.toFixed(3)}.`);
}finally{
  fs.rmSync(dossier,{recursive:true,force:true});
}
