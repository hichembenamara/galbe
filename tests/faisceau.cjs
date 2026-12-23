const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');

const racine = path.join(__dirname, '..');
const agent = path.resolve(process.env.GALBE_AGENT || path.join(racine, 'dist/galbe-agent.cjs'));
const exemple = JSON.parse(fs.readFileSync(path.join(racine, 'examples/Faisceau.json')));
const graphe = exemple.etapes[0];
const gaine = graphe.noeuds.find(n => n.id === 'gaine');
const colliers = graphe.noeuds.find(n => n.id === 'colliers');
const trajet = exemple.etapes.find(e => e.action === 'trajectoire');
const lecteur = {TextDecoder};
vm.runInNewContext(fs.readFileSync(path.join(racine, 'studio/conteneur-glb.js'), 'utf8'), lecteur);
const distance = (a,b) => Math.hypot(...a.map((x,i) => x-b[i]));
const direction = v => v.map(x => x/Math.hypot(...v));
const proche = (a,b,epsilon) => assert(Math.abs(a-b) < epsilon, `${a} ≠ ${b} (tolérance ${epsilon})`);
const gltf = ([x,y,z]) => [x,z,-y];
const mm = p => p.map(v => v*1000);

// Polyligne de référence indépendante du noyau, pour l'abscisse curviligne et la tangente.
function reference(points) {
  const d = [0], p = [points[0]], pas = 4096;
  for (let k=0; k+3<points.length; k+=3) {
    for (let i=1; i<=pas; i++) {
      const t=i/pas, u=1-t, poids=[u**3,3*t*u*u,3*t*t*u,t**3];
      const v=[0,1,2].map(j => poids.reduce((s,w,n) => s+w*points[k+n][j],0));
      d.push(d.at(-1)+distance(v,p.at(-1)));
      p.push(v);
    }
  }
  const longueur = d.at(-1);
  function pose(fraction) {
    const s = longueur*fraction;
    let a=0, b=d.length-1;
    while (b-a>1) {
      const m=Math.floor((a+b)/2);
      if (d[m]<s) a=m;
      else b=m;
    }
    const u=(s-d[a])/(d[b]-d[a]), delta=p[b].map((v,i) => v-p[a][i]);
    return {p:p[a].map((v,i) => v+u*delta[i]),z:direction(delta)};
  }
  return {longueur,pose};
}

function verifierUV({faces,uv,coutures},pas,taille) {
  assert.equal(uv.length,2*faces.length);
  assert.equal(coutures.length,faces.length);
  assert(uv.every(x => x>=0 && x<=1));
  const aretes = new Map(), voisins = Array.from({length:faces.length/3},() => []);
  const point = i => uv.slice(2*i,2*i+2);
  let coupes=0;
  for (let i=0; i<faces.length; i++) {
    const coin=i%3, j=i-coin+(coin+1)%3, cle=[Math.min(faces[i],faces[j]),Math.max(faces[i],faces[j])].join('/');
    if (!coin) {
      const [a,b,c]=[i,i+1,i+2].map(point);
      assert((b[0]-a[0])*(c[1]-a[1])>(b[1]-a[1])*(c[0]-a[0]),'Triangle UV retourné ou nul');
    }
    if (!aretes.has(cle)) {aretes.set(cle,[i,j]); continue;}
    const [k,l]=aretes.get(cle);
    assert.deepEqual([faces[i],faces[j]],[faces[l],faces[k]]);
    const coupe=distance(point(i),point(l))>1e-7 || distance(point(j),point(k))>1e-7;
    assert.equal(coutures[i],Number(coupe)); assert.equal(coutures[k],Number(coupe));
    if (coupe) coupes++;
    else {
      const t=Math.floor(i/3), u=Math.floor(k/3);
      voisins[t].push(u); voisins[u].push(t);
    }
    aretes.delete(cle);
  }
  assert.equal(aretes.size,0,'Gaine ouverte');
  assert.equal(coupes,2*taille+pas);
  const vus=new Set(), ilots=[];
  for (let t=0; t<voisins.length; t++) {
    if (vus.has(t)) continue;
    const pile=[t], avant=vus.size;
    while (pile.length) {
      const u=pile.pop();
      if (!vus.has(u)) {vus.add(u); pile.push(...voisins[u]);}
    }
    ilots.push(vus.size-avant);
  }
  assert.deepEqual(ilots.sort((a,b)=>a-b), [taille-2,taille-2,2*taille*pas]);
}

// Dans glTF, +Z de Galbe devient +Y. Rotation d'un vecteur unitaire par le quaternion du nœud.
function axeCollier([x,y,z,w]) {
  proche(Math.hypot(x,y,z,w),1,1e-6);
  return [2*(x*y-z*w),1-2*(x*x+z*z),2*(y*z+x*w)];
}

function verifierGLB(octets,scene,nombre,rail,animation) {
  const {doc,acces} = lecteur.lireConteneurGLB(octets);
  const anneaux=doc.nodes.filter(n => n.name==='Collier');
  assert.equal(anneaux.length,nombre);
  assert.equal(new Set(anneaux.map(n => n.mesh)).size,1);
  assert.equal(doc.meshes.length,scene.bases.length);
  const debut=colliers.debut??0, fin=colliers.fin??1;
  for (const [i,n] of anneaux.entries()) {
    assert(doc.meshes[n.mesh]);
    const pose=rail.pose(debut+(fin-debut)*i/(nombre-1));
    proche(distance(mm(n.translation),gltf(pose.p)),0,.0001);
    proche(distance(axeCollier(n.rotation),gltf(pose.z)),0,.001);
  }

  const o=scene.objets.find(o => o.nom===(gaine.nom??gaine.id)), base=scene.bases[o.base];
  const n=doc.nodes.find(n => n.name===o.nom);
  const [pr]=doc.meshes[n.mesh].primitives;
  const pos=acces(pr.attributes.POSITION,'VEC3',[5126]), uv=acces(pr.attributes.TEXCOORD_0,'VEC2',[5126]);
  const indices=acces(pr.indices,'SCALAR',[5121,5123,5125]);
  assert.equal(indices.length,base.faces.length);
  for (const [i,s] of indices.entries()) {
    const j=base.faces[i]*3;
    const attendu=gltf(base.pos.slice(j,j+3));
    proche(distance(mm(pos.slice(3*s,3*s+3)),attendu),0,.00002);
    proche(uv[2*s],base.uv[2*i],1e-7);
    proche(1-uv[2*s+1],base.uv[2*i+1],1e-7);
  }

  const temoin=scene.objets.find(o => o.id===trajet.objet), noeud=doc.nodes.findIndex(n => n.name===temoin.nom);
  const [anim]=doc.animations;
  const canal=anim.channels.find(c => c.target.node===noeud && c.target.path==='translation');
  const {input,output}=anim.samplers[canal.sampler];
  const temps=acces(input,'SCALAR',[5126]), positions=acces(output,'VEC3',[5126]);
  assert.equal(positions.length,3*temps.length);
  const attendu=Math.ceil((trajet.duree??2)*(trajet.cadence??30))+1;
  assert.equal(temoin.cles.length,attendu);
  for (const [i,cle] of temoin.cles.entries()) {
    const debut=trajet.debut??0, fin=trajet.fin??1;
    const p=animation.pose(debut+(fin-debut)*i/(attendu-1)).p;
    proche(distance(cle.p,p),0,.0001);
    const j=temps.findIndex(t => Math.abs(t-cle.t)<1e-6);
    assert(j>=0, 'Clé de trajectoire absente du GLB');
    proche(distance(mm(positions.slice(3*j,3*j+3)),gltf(p)),0,.0001);
  }
}

function echantillons(n,nombre) {
  const {points,axe,torsion,debut,fin}=n;
  const angle = torsion === '$torsion' ? (graphe.valeurs?.torsion ?? graphe.parametres.torsion.defaut) : torsion;
  return {action:'echantillonnerRail',points,axe,torsion:angle,debut,fin,nombre};
}

function verifierRail(n,nombre,controle,reference,mesure) {
  const {debut=0,fin=1}=n;
  proche(controle.longueurMm,reference.longueur,.0001);
  proche(controle.pasMm,(fin-debut)*reference.longueur/(nombre-1),.0001);
  if (!mesure) return;
  assert.equal(mesure.reperes.length,nombre);
  proche(mesure.longueurMm,controle.longueurMm,1e-8);
  proche(mesure.pasMm,controle.pasMm,1e-8);
  for (const [i,{p,x,y,z}] of mesure.reperes.entries()) {
    const pose=reference.pose(debut+(fin-debut)*i/(nombre-1));
    proche(distance(p,pose.p),0,.0001);
    proche(distance(z,pose.z),0,.001);
    for (const v of [x,y,z]) proche(Math.hypot(...v),1,1e-8);
    const produit=x.map((_,j)=>x[(j+1)%3]*y[(j+2)%3]-x[(j+2)%3]*y[(j+1)%3]);
    proche(distance(produit,z),0,1e-8);
  }
}

const lire = nom => fs.readFileSync(path.join(tmp,nom));
function session(enveloppes,source) {
  const sortie=execFileSync(process.execPath,[agent,'--session',...(source?[source]:[]),'--dossier','.'],{
    cwd:tmp,encoding:'utf8',timeout:120000,maxBuffer:8*1024*1024,
    input:enveloppes.map(([revision,requete,controles],id)=>JSON.stringify({id,revision,requete,controles})).join('\n')+'\n'
  });
  const reponses=sortie.trim().split('\n').map(l=>JSON.parse(l));
  assert.deepEqual(reponses.map(r=>r.id),enveloppes.map((_,i)=>i));
  return reponses;
}
function etats(reponses,attendu) {
  reponses.forEach(({ok,revision,erreur},i)=>assert.deepEqual([ok,revision],attendu[i],erreur));
}
const exporter=nom=>({action:'exporter',nom});
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-faisceau-'));
try {
  assert.equal(graphe.action,'graphe');
  assert.equal(gaine.type,'balayer');
  assert.equal(colliers.type,'repartir');
  assert.equal(colliers.nombre,'$colliers');
  assert.deepEqual(graphe.parametres.colliers,{type:'entier',min:5,max:13,defaut:9});
  assert.deepEqual(colliers.points,gaine.points);
  const rail=reference(gaine.points), animation=reference(trajet.points);
  const pas=gaine.pas??64, taille=gaine.profil.length;
  const rayons=gaine.profil.map(p=>Math.hypot(...p));
  const largeurs=[0,1].map(d=>Math.max(...gaine.profil.map(p=>p[d]))-Math.min(...gaine.profil.map(p=>p[d])));
  assert(Math.max(...rayons)-Math.min(...rayons)>.01 || Math.abs(largeurs[0]-largeurs[1])>.01,'Gaine circulaire');

  const [lecture,echantillon,essai,cree,sauve]=session([
    [,echantillons(colliers,9)], [,echantillons(gaine,pas+1)],
    [0,{...exemple,action:'simuler',operation:'construire'}], [0,exemple], [1,exporter('initial.galbescene')]
  ]);
  etats([lecture,echantillon,essai,cree,sauve],[[true,0],[true,0],[true,0],[true,1],[true,1]]);
  const produit=cree.rapport.etapes[0], railMesure=(r,n)=>r.rails.find(x=>x.id===n.id);
  assert.deepEqual(essai.rapport.etapes,cree.rapport.etapes);
  verifierRail(colliers,9,railMesure(produit,colliers),rail,lecture.rapport);
  verifierRail(gaine,pas+1,railMesure(produit,gaine),rail,echantillon.rapport);

  const initial=JSON.parse(lire('initial.galbescene'));
  const objetGaine=initial.objets.find(o=>o.nom===(gaine.nom??gaine.id));
  const base=initial.bases[objetGaine.base], total=(pas+1)*taille;
  assert.equal(base.pos.length,3*total);
  assert.equal(base.faces.length,3*(2*total-4));
  verifierUV(base,pas,taille);
  const [e0,e1]=gaine.echelles??[1,1];
  for (const [i,r] of echantillon.rapport.reperes.entries()) {
    const e=e0+(e1-e0)*i/pas;
    for (const [j,[x,y]] of gaine.profil.entries()) {
      const k=3*(i*taille+j), p=r.p.map((v,d)=>v+e*(x*r.x[d]+y*r.y[d]));
      proche(distance(base.pos.slice(k,k+3),p),0,1e-8);
    }
  }

  const porteur=initial.objets.find(o=>o.generateur).id;
  const regen=n=>({action:'regenerer',objet:porteur,valeurs:{colliers:n}});
  const construire=(...etapes)=>({action:'construire',etapes});
  const invalide={...graphe,noeuds:graphe.noeuds.map(n=>n===gaine?{...n,profil:[[0,0],[1,1],[1,0],[0,1]]}:n)};
  const refus=session([
    [,{...echantillons(colliers,9),fin:0}], [,echantillons(colliers,257)],
    [0,construire(regen(14))], [0,construire(regen(5),invalide)],
    [0,construire(regen(5)),[{action:'mesurer',maxTriangles:1}]],
    [0,exporter('intact.galbescene')], [0,{action:'etat'}]
  ],'initial.galbescene');
  etats(refus,[[false,0],[false,0],[false,0],[false,0],[false,0],[true,0],[true,0]]);
  [/intervalle/,/repères/,/domaine/,/Étape 2 .*contour/,/triangles/].forEach((motif,i) =>
    assert.match(refus[i].erreur,motif));
  assert.equal(refus.at(-1).rapport.annuler,false);
  assert.deepEqual(lire('intact.galbescene'),lire('initial.galbescene'));

  const ids=s=>s.objets.filter(o=>o.nom==='Collier').map(o=>o.id);
  assert.equal(ids(initial).length,9);
  let precedent=initial;
  let revision=0;
  const ordres=[];
  for (const n of [5,9,13]) ordres.push(
    [revision++,construire(regen(n))],
    [revision,exporter('f'+n+'.galbescene')], [revision,exporter('f'+n+'.glb')]
  );
  const reponses=session(ordres,'initial.galbescene');
  for (const [i,n] of [5,9,13].entries()) {
    const lot=reponses.slice(3*i,3*i+3);
    etats(lot,Array(3).fill([true,i+1]));
    const r=lot[0].rapport.etapes[0], mesure=railMesure(r,colliers);
    assert.equal(mesure.nombre,n);
    verifierRail(colliers,n,mesure,rail);
    const scene=JSON.parse(lire('f'+n+'.galbescene'));
    assert.equal(ids(scene).length,n);
    const commun=Math.min(n,ids(precedent).length);
    assert.deepEqual(ids(scene).slice(0,commun),ids(precedent).slice(0,commun));
    const anneaux=scene.objets.filter(o=>o.nom==='Collier');
    assert.equal(new Set(anneaux.map(o=>o.base)).size,1);
    assert(scene.bases[anneaux[0].base]);
    assert.deepEqual(scene.bases[scene.objets.find(o=>o.id===objetGaine.id).base],base);
    verifierGLB(lire('f'+n+'.glb'),scene,n,rail,animation);
    precedent=scene;
  }
  console.log(`Faisceau : rail de ${rail.longueur.toFixed(5)} mm, ${total} sommets de gaine, trois îlots UV, 5/9/13 colliers et animation vérifiés dans les exports.`);
} finally {
  fs.rmSync(tmp,{recursive:true,force:true});
}
