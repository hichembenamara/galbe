'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'galbe-suivi-'));
const cli = path.resolve(process.env.GALBE_AGENT || path.join(__dirname, '../dist/galbe-agent.cjs'));
const cube = nom => ({action:'ajouter', forme:'cube', nom});

const cle = (t,p,r) => ({t,p,r,s:[1,1,1]});
const etapes = [cube('Cible'),cube('Source'),cube('Support'),
  {action:'regler',objet:1,parent:3,p:[18,-7,4]},
  {action:'regler',objet:3,cles:[cle(0,[3,4,0],[0,0,0]),cle(1,[14,-8,2],[0,0,74])]}];
const suivi = {action:'suivreFace',objet:2,face:0,cible:1,faceCible:2,jeuMm:-.2,
  torsion:17,duree:1,fps:30,toleranceMm:.1};

const plus = (a,b) => a.map((v,i) => v+b[i]);
const moins = (a,b) => a.map((v,i) => v-b[i]);
const fois = (v,k) => v.map(x => x*k);
const croix = ([x,y,z],[u,v,w]) => [y*w-z*v,z*u-x*w,x*v-y*u];
const unite = v => fois(v, 1/Math.hypot(...v));
function proche(a,b,epsilon,message) {
  const ecart = Math.hypot(...moins(a,b));
  assert.ok(ecart <= epsilon, message + ' : écart ' + ecart);
}


function session(requetes) {
  const input = requetes.map(([revision,requete],id) => JSON.stringify({id,revision,requete})).join('\n')+'\n';
  const r = spawnSync(process.execPath,[cli,'--session','--dossier',dir],{cwd:dir,input,encoding:'utf8'});
  if (r.error) throw r.error;
  assert.equal(r.status,0,r.stderr || r.stdout);
  return r.stdout.trim().split('\n').map(l => JSON.parse(l));
}
function relire(sortie) {
  const bytes = fs.readFileSync(sortie);
  assert.equal(bytes.toString('ascii',0,4),'glTF');
  assert.equal(bytes.readUInt32LE(4),2);
  assert.equal(bytes.readUInt32LE(8),bytes.length);
  const end = 20 + bytes.readUInt32LE(12);
  const doc = JSON.parse(bytes.toString('utf8',20,end));
  assert.equal(bytes.readUInt32LE(end+4),0x004e4942);
  function lire(id) {
    const a=doc.accessors[id], view=doc.bufferViews[a.bufferView];
    const [width,method] = {5121:[1,'readUInt8'],5123:[2,'readUInt16LE'],
      5125:[4,'readUInt32LE'],5126:[4,'readFloatLE']}[a.componentType];
    const n = {SCALAR:1,VEC3:3,VEC4:4}[a.type];
    const start = end+8+(view.byteOffset || 0)+(a.byteOffset || 0);
    return Array.from({length:a.count},(_,i) => Array.from({length:n},(_,k) =>
      bytes[method](start+i*(view.byteStride || n*width)+k*width)));
  }

  const pistes = doc.animations[0].channels.map(({target,sampler}) => {
    const piste = doc.animations[0].samplers[sampler];
    assert.equal(piste.interpolation || 'LINEAR','LINEAR');
    const temps = lire(piste.input).flat(), valeurs = lire(piste.output);
    if (doc.nodes[target.node].name === 'Source') {
      assert.equal(temps.length,31);
      temps.forEach((t,i) => proche([t],[i/30],1e-6,'instant de clé source'));
    }
    return {target,temps,valeurs};
  });
  const noms = doc.nodes.map(n => n.name);
  if(noms.includes('Support')){
    assert(doc.nodes[noms.indexOf('Support')].children.includes(noms.indexOf('Cible')));
    for (const nom of ['Source','Support']) for (const propriete of ['translation','rotation'])
      assert(pistes.some(p => p.target.node === noms.indexOf(nom) && p.target.path === propriete));
  }
  function interpoler({temps,valeurs,target},t) {
    const j = temps.findIndex(x => x >= t);
    if (j === -1) return valeurs.at(-1);
    if (j === 0 || temps[j] === t) return valeurs[j];
    const u = (t-temps[j-1])/(temps[j]-temps[j-1]);
    const a = valeurs[j-1];
    let b = valeurs[j];
    if (target.path !== 'rotation') return plus(fois(a,1-u),fois(b,u));
    let produit = a.reduce((s,v,i) => s+v*b[i],0);
    if (produit < 0) { b=fois(b,-1); produit=-produit; }
    if (produit > .9995) return unite(plus(fois(a,1-u),fois(b,u)));
    const angle=Math.acos(produit);
    return fois(plus(fois(a,Math.sin((1-u)*angle)),fois(b,Math.sin(u*angle))),1/Math.sin(angle));
  }
  function monde(node,p,tSec) {
    const pose={...node};
    for (const piste of pistes) if (piste.target.node === doc.nodes.indexOf(node))
      pose[piste.target.path]=interpoler(piste,tSec);
    const q=pose.rotation || [0,0,0,1], scale=pose.scale || [1,1,1];
    const v=p.map((x,i) => x*scale[i]);
    const t=fois(croix(q,v),2);
    const point=plus(pose.translation || [0,0,0],plus(v,plus(fois(t,q[3]),croix(q,t))));
    const parent=doc.nodes.find(n => n.children?.includes(doc.nodes.indexOf(node)));
    return parent ? monde(parent,point,tSec) : fois(point,1000);
  }
  return (nom,tSec) => {
    const node=doc.nodes.find(n => n.name === nom);
    const prim=doc.meshes[node.mesh].primitives[0];
    const points=lire(prim.attributes.POSITION).map(p => monde(node,p,tSec));
    return prim.indices === undefined ? points : lire(prim.indices).map(([i]) => points[i]);
  };
}

function repere(points,face,coin=0,poids=[1/3,1/3,1/3]) {
  const f=points.slice(3*face,3*face+3);
  return {
    ancre:f.reduce((a,p,i) => plus(a,fois(p,poids[i])),[0,0,0]),
    normale:unite(croix(moins(f[1],f[0]),moins(f[2],f[0]))),
    tangente:unite(moins(f[(coin+1)%3],f[coin]))
  };
}

try {
  const construire = params => ({action:'construire',etapes:[...etapes,params]});
  const [refus,creation,exportation] = session([[0,construire({...suivi,toleranceMm:.001,fps:2})],
    [0,construire(suivi)],[1,{action:'exporter',nom:'scene.glb'}]]);
  assert.equal(refus.ok,false);
  assert.match(refus.erreur,/dérive|tolérance/i);
  assert.equal(refus.revision,0);
  assert(creation.ok,creation.erreur);
  assert(exportation.ok,exportation.erreur);
  const rapport=creation.rapport.etapes.at(-1);
  assert.equal(rapport.cles,31);
  assert.equal(rapport.controles,61);
  const points=relire(path.join(dir,'scene.glb'));
  let maximum=0;
  for (let i=0;i<=60;i++) {
    const t=i/60, a=repere(points('Source',t),0), b=repere(points('Cible',t),2);
    const attendu=plus(b.ancre,fois(b.normale,suivi.jeuMm));
    const derive=Math.hypot(...moins(a.ancre,attendu));
    assert(derive <= (i%2 ? suivi.toleranceMm : .001),'dérive à '+t+' s : '+derive+' mm');
    maximum=Math.max(maximum,derive);
    proche(a.normale,fois(b.normale,-1),1e-5,'normale à '+t+' s');
    const angle=suivi.torsion*Math.PI/180;
    proche(a.tangente,plus(fois(b.tangente,Math.cos(angle)),
      fois(croix(b.normale,b.tangente),Math.sin(angle))),1e-5,'torsion à '+t+' s');
  }
  assert(maximum>.001,'la trajectoire doit produire une dérive mesurable aux mi-pas');
  // Le rapport mesure tous les sommets de la source dans le moteur, le GLB fournit ici son ancre.
  assert(rapport.deriveMaxMm > 0 && rapport.deriveMaxMm <= suivi.toleranceMm);
  for (const champ of ['objet','face','cible','faceCible','jeuMm','torsion','duree','fps','toleranceMm'])
    assert.equal(rapport[champ],suivi[champ],champ);
  console.log('Suivi GLB vérifié à 31 clés et 30 mi-pas, dérive maximale '+maximum.toFixed(5)+' mm.');

  const recette=path.resolve(__dirname,'../examples/Palpeur.json');
  for(const [entree,sortie] of [[['--requete',recette],'Palpeur.glb'],[['Palpeur.glb'],'Retour.glb']]){
    const execution=spawnSync(process.execPath,[cli,...entree,'--sortie',sortie],{cwd:dir,encoding:'utf8'});
    assert.equal(execution.status,0,execution.stderr||execution.stdout);
    const lire=relire(path.join(dir,sortie));
    let ecart=0;
    for(let i=0;i<=120;i++){
      const t=i/60;
      const a=repere(lire('Capteur · bride',t),0,2,[1,0,0]);
      const b=repere(lire('Bras · platine',t),23,1,[.425,.5,.075]);
      ecart=Math.max(ecart,Math.hypot(...moins(a.ancre,plus(b.ancre,fois(b.normale,.12)))));
      proche(a.normale,fois(b.normale,-1),1e-5,'normale de la bride à '+t);
      proche(a.tangente,fois(b.tangente,-1),1e-5,'orientation de la bride à '+t);
    }
    assert(ecart<.01&&ecart>.001,'dérive de la bride à la relecture '+ecart);
    console.log(sortie+' — écart maximal à l’ancre sur 121 instants '+ecart.toFixed(5)+' mm.');
  }
} finally {
  fs.rmSync(dir,{recursive:true,force:true});
}
