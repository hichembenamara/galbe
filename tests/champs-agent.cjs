// Exercer le bundle livré, avec des distances et des normales calculées indépendamment.
const assert=require('node:assert/strict'), fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const {spawnSync}=require('node:child_process');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-champs-'));
const fichier=nom=>path.join(tmp,nom), lire=nom=>fs.readFileSync(fichier(nom+'.galbescene'));
const lot=(...etapes)=>({action:'construire',etapes});
const sauver=nom=>({action:'exporter',nom:nom+'.galbescene'});
function base(nom){
  const scene=JSON.parse(lire(nom)),b=scene.objets[0].base;
  return scene.bases?scene.bases[b]:b;
}
const grille={action:'fabriquer',recette:'@ grille 9 3 64 32'};
const cube={action:'ajouter',forme:'cube'}, plan={action:'ajouter',forme:'plan'};
const pile=[{type:'subdiviser',axe:'x',valeur:1,actif:true}];
const regler=(objet,options)=>({action:'regler',objet,...options});
const champ=(nom,source,plage,options)=>({action:'champ',objet:1,nom,source,plage,...options});
const axe={type:'plan',centre:[0,0,0],direction:[4,0,0]}, parNom=nom=>({type:'attribut',nom});
const masque=champ('Poids',axe,[32,-32],{selection:{nom:'Zone',seuil:.5},attendu:15});
const proche=(a,b,quoi)=>assert(Math.abs(a-b)<1e-8,quoi+' : '+a+' au lieu de '+b);
const borne=x=>Math.max(0,Math.min(1,x));

function lancer(args,input){
  const r=spawnSync(process.execPath,['moteur.cjs',...args],{cwd:tmp,input,encoding:'utf8',timeout:30000});
  assert.equal(r.status,0,r.error?.message||r.stderr||r.stdout);
  return r.stdout.trim();
}
function cli(entree,sortie,q){
  return JSON.parse(lancer([entree?entree+'.galbescene':'--vide','--sortie',sortie+'.galbescene'],JSON.stringify(q)));
}
function session(entree,ordres){
  const lignes=ordres.map(([revision,requete],id)=>JSON.stringify({id,revision,requete})).join('\n')+'\n';
  const retours=lancer(['--session',entree+'.galbescene','--dossier','.'],lignes).split('\n').map(l=>JSON.parse(l));
  assert.deepEqual(retours.map(r=>r.id),ordres.map((_,i)=>i));
  return retours;
}
function valeurs(b,nom,type='nombre'){
  const c=b.attributs.champs.find(c=>c.nom===nom);
  assert(c,nom); assert.equal(c.mode,'sommets'); assert.equal(c.type,type);
  assert.equal(c.valeurs.length,b.pos.length/3); return c.valeurs;
}
function points(b){
  return Array.from({length:b.pos.length/3},(_,i)=>b.pos.slice(3*i,3*i+3));
}
function serie(a,b,quoi){
  assert.equal(a.length,b.length,quoi);
  a.forEach((v,i)=>proche(v,b[i],quoi+' ['+i+']'));
}
try{
  fs.copyFileSync(process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs'),fichier('moteur.cjs'));
  const cle={t:0,p:[120,20,50],r:[20,50,45],s:[3,2,1]};
  const preparations=[grille,cube,plan,cube,regler(1,{p:[3,0,0],pile,cles:[cle]}),
    regler(2,{p:[9,0,2],s:[.5,.8,.4],cles:[cle],pile:[{type:'reseau',axe:'x',valeur:2,actif:true}]}),
    regler(3,{p:[3,0,3]}),
    {action:'lier',objet:3,os:[{nom:'A',parent:-1,tete:[0,0,0],queue:[10,0,0],rayon:6,cles:[{t:0,r:[80,0,0]}]}]}];
  cli(null,'surfaces',lot(...preparations));
  cli('surfaces','parent',lot(regler(4,{p:[180,-90,26],r:[29,57,79],s:[.5,2,3]}),
    ...[1,2,3].map(i=>regler(i,{parent:4}))));
  cli(null,'relief',lot(plan,{action:'deplacer',objet:1,mode:'sommets',indices:[1],delta:[0,0,48]}));
  cli(null,'grille',lot(grille,plan,regler(1,{pile})));
  const b=base('grille'), sommets=points(b), poids=sommets.map(([x])=>(32-x)/64);
  assert.equal(sommets.length,27); assert(sommets.every(p=>p[2]===0));

  const etapes=[masque,
    champ('Lisse',parNom('Poids'),[0,1],{profil:'lisse',masque:'Poids'}),
    champ('Vague',parNom('Poids'),[0,1],{profil:'onde',cycles:2,masque:'Poids'}),
    champ('Rayon',{type:'point',centre:[0,0,3]},[3,20],{amplitude:-2})];
  const radial=sommets.map(([x,y])=>borne((Math.hypot(x,y,3)-3)/17));
  const bilan=cli('grille','champs',lot(...etapes));
  const resultat=base('champs');
  assert.equal(JSON.parse(lire('champs')).galbeScene,7);
  assert.deepEqual(resultat.faces,b.faces);
  const attendus=[poids,poids.map(t=>t*t*(3-2*t)*t),poids.map(t=>Math.sin(2*Math.PI*t)**2*t),radial];
  etapes.forEach(({nom},i)=>{
    const r=bilan.etapes[i]; assert.equal(r.repere,'local-cible'); assert.equal(r.nom,nom);
    assert.equal(r.sommets,27); proche(r.min,Math.min(...attendus[i]),'min '+nom);
    proche(r.max,Math.max(...attendus[i]),'max '+nom);
    proche(r.deplacementMaxMm,i===3?2:0,'déplacement '+nom);
    serie(valeurs(resultat,nom),attendus[i],nom);
  });
  assert.equal(bilan.etapes[0].selection,15);
  assert.deepEqual(valeurs(resultat,'Zone','selection'),poids.map(t=>Number(t>=.5)));
  points(resultat).forEach((p,i)=>serie(p,[sommets[i][0],sommets[i][1],-2*radial[i]],'amplitude signée'));

  const simuler={...lot(...etapes),action:'simuler',operation:'construire'};
  const retours=session('grille',[[0,simuler],[0,sauver('simule')],[0,lot(...etapes)],[1,sauver('applique')],
    [1,{action:'annuler'}],[2,sauver('annule')],[2,{action:'retablir'}],[3,sauver('retabli')]]);
  for(const r of retours)assert(r.ok,r.erreur);
  assert.deepEqual(retours.map(r=>r.revision),[0,0,1,1,2,2,3,3]);
  assert.deepEqual(retours[0].rapport.etapes,retours[2].rapport.etapes);
  for(const nom of ['simule','annule'])assert.deepEqual(lire(nom),lire('grille'));
  for(const nom of ['applique','retabli'])assert.deepEqual(lire(nom),lire('champs'));

  cli('champs','subdivision',lot({action:'appliquerPile',objet:1}));
  const sub=base('subdivision'), continu=valeurs(sub,'Poids'), zone=valeurs(sub,'Zone','selection');
  assert.equal(sub.faces.length,4*b.faces.length); assert(continu.length>poids.length);
  for(let f=0;f<b.faces.length/3;f++){
    const [a,c,d]=b.faces.slice(3*f,3*f+3);
    const [ac,cd,da]=sub.faces.slice(12*f+9,12*f+12);
    for(const [m,i,j] of [[ac,a,c],[cd,c,d],[da,d,a]]){
      proche(continu[m],(poids[i]+poids[j])/2,'poids au milieu');
      assert.equal(zone[m],Number(poids[i]>=.5&&poids[j]>=.5),'sélection propagée');
    }
  }
  cli('subdivision','pondere',lot({action:'transformerSelection',objet:1,mode:'sommets',tous:true,poids:'Poids',delta:[0,0,5]}));
  points(base('pondere')).forEach((p,i)=>serie(p,[sub.pos[3*i],sub.pos[3*i+1],sub.pos[3*i+2]+5*continu[i]],'transformation pondérée'));

  // Deux boîtes disjointes après réalisation du réseau, et une surface ouverte avec un os animé.
  const surfaces=[champ('Signee',{type:'surface',objet:2,signee:true},[-20,40]),
    champ('Ouverte',{type:'surface',objet:3},[0,40])];
  function distanceBoite(x,y,cx){
    const q=[Math.abs(x-cx)-7.5,Math.abs(y)-12,2-6];
    return Math.hypot(...q.map(t=>Math.max(t,0)))+Math.min(Math.max(...q),0);
  }
  const signees=sommets.map(([x,y])=>Math.min(distanceBoite(x,y,6),distanceBoite(x,y,23.25)));
  assert(signees.some(d=>d<0)&&signees.some(d=>d>0));
  const ouvertes=sommets.map(([x,y])=>Math.hypot(Math.max(Math.abs(x)-15,0),Math.max(Math.abs(y)-15,0),3)/40);
  const matrices=[];
  for(const source of ['surfaces','parent']){
    const sortie=source+'-mesure',r=cli(source,sortie,lot(...surfaces)),mesure=base(sortie);
    serie(valeurs(mesure,'Signee'),signees.map(d=>borne((d+20)/60)),source+' distances signées');
    serie(valeurs(mesure,'Ouverte'),ouvertes,source+' distances ouvertes');
    matrices.push(r.etapes.map(e=>{assert(Array.isArray(e.matrice)&&e.matrice.length);return e.matrice.flat()}));
  }
  matrices[0].forEach((m,i)=>serie(m,matrices[1][i],'matrice relative'));

  // Seule la cible est parentée. Inverse de la rotation de 90° puis des trois échelles.
  const relatif=cli(null,'relatif',lot(grille,plan,cube,
    regler(3,{p:[1,-3,8],r:[0,0,90],s:[2,3,4],cles:[cle]}),
    regler(1,{parent:3}),regler(2,{p:[1,-3,20]}),
    champ('Local',{type:'surface',objet:2},[0,40])));
  serie(relatif.etapes.at(-1).matrice,[0,.5,0,0,-1/3,0,0,0,0,0,.25,3],'repère local au repos');
  serie(valeurs(base('relatif'),'Local'),sommets.map(([x,y])=>
    Math.hypot(Math.max(Math.abs(x)-7.5,0),Math.max(Math.abs(y)-5,0),3)/40),'distances locales');

  // Deux triangles d'aires différentes partagent leur diagonale, le second a une normale verticale.
  const n=1/Math.hypot(1.6,-1.6,2),m=1/Math.hypot(1.6,-1.6,1);
  const normales=[[-1.6*n,1.6*n,2*n],[-1.6*m,1.6*m,m],[-1.6*n,1.6*n,2*n],[0,0,1]];
  const rel=base('relief'),dir={type:'normale',direction:[17,0,0]};
  cli('relief','normales',lot(champ('Normale',dir,[-1,1],{amplitude:2})));
  const deforme=base('normales'),w=normales.map(v=>(v[0]+1)/2);
  serie(valeurs(deforme,'Normale'),w,'produit scalaire signé');
  points(deforme).forEach((p,i)=>serie(p,normales[i].map((x,k)=>rel.pos[3*i+k]+2*x*w[i]),'normale pondérée par aire'));

  const influence={action:'forme',objet:1,nom:'Rive',influence:'Poids',delta:[0,0,2],
    zone:{min:[-36,-20,-6],max:[36,20,6]},fondu:8,poids:.5};
  cli('champs','forme',lot(regler(1,{pile:[]}),influence));
  const pose=JSON.parse(lire('forme')).objets[0].formes[0];
  pose.indices.forEach((v,k)=>{
    const d=Math.min(8,36-Math.abs(resultat.pos[3*v]),20-Math.abs(resultat.pos[3*v+1]),6-Math.abs(resultat.pos[3*v+2]))/8;
    proche(pose.delta[3*k+2],2*poids[v]*d*d*(3-2*d),'influence et fondu');
  });
  const modifier=(options)=>({...champ('Essai',axe,[-1,1]),...options});
  const donnees=[{nom:'Hors',mode:'sommets',type:'nombre',valeur:1.5},
    {nom:'Face',mode:'faces',type:'nombre',valeur:.25},{nom:'Vecteur',mode:'sommets',type:'vecteur',valeur:[1,0,0]}];
  cli('champs','invalides',lot(...donnees.map(a=>({action:'attribuer',objet:1,tous:true,...a}))));
  for(const r of session('invalides',['Absent','Face','Vecteur','Hors','Zone'].map(nom=>[0,lot(regler(1,{pile:[]}),{...influence,influence:nom})]))){
    assert.equal(r.ok,false);assert.equal(r.revision,0);assert.match(r.erreur,/Étape 2.*(Attribut|Influence)/);
  }
  const invalides=[{source:{...axe,option:true}},{source:{type:'point',centre:[0,0,0],direction:[1,0,0]}},
    {source:{type:'point',centre:[0,0,1e6+1]}},{source:{type:'inconnue'}},{source:{...axe,direction:[0,0,0]}},
    {source:{type:'normale',direction:[0,'1',0]}},{source:{type:'surface',objet:1}},{source:{type:'surface',objet:99}},
    {source:{type:'surface',objet:2,signee:true}},{source:{type:'surface',objet:2,signee:1}},
    {source:parNom('Absent')},{source:parNom('Face')},{source:parNom('Vecteur')},
    {plage:[0,0]},{plage:[1e9+1,0]},{profil:'linéaire'},{cycles:1},{profil:'onde',cycles:0},{profil:'onde',cycles:129},
    {profil:'onde',cycles:1.5},{masque:'Absent'},{masque:'Face'},{masque:'Vecteur'},{masque:'Hors'},
    {amplitude:'2'},{amplitude:1e6+1},{attendu:1},{selection:{nom:'Zone2',seuil:.5},attendu:28},
    {selection:{nom:'Zone2',seuil:1.01}},{nom:'Poids'},{selection:{nom:'Zone',seuil:.5}},{remplacer:1},{inconnu:true}];
  const refus=session('invalides',[...invalides.map(q=>[0,lot(regler(1,{p:[2,0,0]}),modifier(q))]),[0,sauver('intact')]]);
  for(const [i,r] of refus.slice(0,-1).entries()){
    assert.equal(r.ok,false,JSON.stringify(invalides[i])); assert.equal(r.revision,0);
    assert.match(r.erreur,/Étape 2/,r.erreur);
  }
  assert(refus.at(-1).ok); assert.deepEqual(lire('intact'),lire('invalides'));
  cli('champs','remplace',lot({...masque,plage:[-32,32],remplacer:true},
    champ('UnCycle',parNom('Poids'),[0,1],{profil:'onde'}),
    champ('CyclesMax',parNom('Poids'),[0,256],{profil:'onde',cycles:128})));
  const remplace=base('remplace'),inverse=poids.map(v=>1-v);
  serie(valeurs(remplace,'Poids'),inverse,'remplacement');
  assert.deepEqual(valeurs(remplace,'Zone','selection'),poids.map(v=>Number(v<=.5)));
  serie(valeurs(remplace,'UnCycle'),inverse.map(t=>Math.sin(Math.PI*t)**2),'onde par défaut');
  serie(valeurs(remplace,'CyclesMax'),inverse.map(t=>Math.sin(Math.PI*t/2)**2),'128 cycles');
  console.log('Champs headless OK, cinq sources, profils, masques, normales, poses, propagation V7, refus et historique.');
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
