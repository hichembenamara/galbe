const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');

const racine = path.join(__dirname, '..');
const modules = ['plateau','rendu','animation','modificateurs','uv','scene','elements','attributs','commande','prevision','graphe'];
const source = modules.map(n => fs.readFileSync(path.join(racine,'studio',n+'.js'),'utf8')).join('\n');
const {lireScene,evaluerScene,poseScene} = vm.runInThisContext(
  '(()=>{'+source+'\nreturn {lireScene,evaluerScene,poseScene}})()');

function sommets(pos) {
  return Array.from({length:pos.length/3}, (_,i) => pos.subarray(3*i,3*i+3));
}

// Encadre la matière du maillage réel entre deux cylindres coaxiaux d'axe X.
function enveloppe({pos,faces}) {
  const points=sommets(pos);
  let interieur=Infinity;
  for (let i=0; i<faces.length; i+=3) {
    const tri=[points[faces[i]],points[faces[i+1]],points[faces[i+2]]];
    const angles=tri.map(([,y,z]) => Math.atan2(z,y));
    const ecarts=angles.map(a => Math.atan2(Math.sin(a-angles[0]),Math.cos(a-angles[0])));
    const milieu=angles[0]+(Math.min(...ecarts)+Math.max(...ecarts))/2;
    // La projection sur cette direction minore le rayon sur toute la face.
    for (const [,y,z] of tri) interieur=Math.min(interieur,y*Math.cos(milieu)+z*Math.sin(milieu));
  }
  assert(interieur>0);
  return {interieur,exterieur:Math.max(...points.map(([,y,z])=>Math.hypot(y,z))),
    bas:Math.min(...points.map(p=>p[0])),haut:Math.max(...points.map(p=>p[0]))};
}

function couper(poly, x, signe) {
  const section=[];
  for (let i=0; i<poly.length; i++) {
    const a=poly[i], b=poly[(i+1)%poly.length];
    const dedans=signe*(a[0]-x)>=0;
    if (dedans) section.push(a);
    if (dedans!==(signe*(b[0]-x)>=0)) {
      const t=(x-a[0])/(b[0]-a[0]);
      section.push([x,a[1]+t*(b[1]-a[1]),a[2]+t*(b[2]-a[2])]);
    }
  }
  return section;
}

const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'jeu-faisceau-'));
try {
  const sortie=path.join(tmp,'Faisceau.galbescene');
  execFileSync(process.execPath,[path.join(racine,'dist/galbe-agent.cjs'),'--requete',
    path.join(racine,'examples/Faisceau.json'),'--sortie',sortie],{cwd:tmp});
  const scene=lireScene(fs.readFileSync(sortie,'utf8'));
  const anneau=scene.objets.find(o=>o.nom==='Témoin');
  assert.equal(anneau.cles.length,91);
  for (const o of scene.objets) {
    assert(o.visible && !o.parent && !o.mouvement && !o.squelette && !o.formes);
    if (o!==anneau) assert.equal(o.cles.length,0);
  }
  assert.equal(anneau.pile.length,0);
  const {bas,haut,interieur,exterieur}=enveloppe(anneau.base);
  const fixes=evaluerScene(scene).filter(o=>o.id!==anneau.id);
  const temps=anneau.cles.flatMap((c,i)=>i?[(anneau.cles[i-1].t+c.t)/2,c.t]:[c.t]);
  let minimum=Infinity, instant, objet;
  for (const t of temps) {
    const {p,r,s}=poseScene(anneau,t);
    assert.deepEqual(s,[1,1,1]);
    assert(r[0]===0 && r[1]===0);
    const cos=Math.cos(r[2]*Math.PI/180), sin=Math.sin(r[2]*Math.PI/180);
    let gaineDedans=false;
    for (const {nom,pos,faces} of fixes) {
      const points=sommets(pos).map(([x,y,z])=>[
        (x-p[0])*cos+(y-p[1])*sin,(y-p[1])*cos-(x-p[0])*sin,z-p[2]]);
      for (let i=0; i<faces.length; i+=3) {
        const a=points[faces[i]],b=points[faces[i+1]],c=points[faces[i+2]];
        if (Math.max(a[0],b[0],c[0])<bas || Math.min(a[0],b[0],c[0])>haut) continue;
        const section=couper(couper([a,b,c],bas,1),haut,-1);
        assert(section.length);
        const grandRayon=Math.max(...section.map(([,y,z])=>Math.hypot(y,z)));
        const distanceAxe=d=>Math.max(0,Math.min(...section.map(q=>q[d])),-Math.max(...section.map(q=>q[d])));
        const petitRayon=Math.hypot(distanceAxe(1),distanceAxe(2));
        const jeu=Math.max(interieur-grandRayon,petitRayon-exterieur);
        assert(jeu>0, `Passage non démontré à ${t} s sur ${nom}, triangle ${i/3}`);
        if (nom==='Gaine' && grandRayon<interieur) gaineDedans=true;
        if (jeu<minimum) {minimum=jeu; instant=t; objet=nom;}
      }
    }
    assert(gaineDedans,'La gaine doit traverser la tranche à chaque pose');
  }
  console.log(`Jeu radial dans la tranche ≥ ${(Math.floor(minimum*100)/100).toFixed(2)} mm sur ${temps.length} poses (minimum de la borne sur ${objet} vers ${instant.toFixed(2)} s).`);
} finally {
  fs.rmSync(tmp,{recursive:true,force:true});
}
