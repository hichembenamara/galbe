// Les indices de face restent valables tant que le nombre de triangles et ses trois coins concordent.
var {creerAttache,verifierAttaches,poseAttache}=(()=>{
  const champs=['cible','face','faceCible','coin','coinCible','poids','poidsCible','jeuMm','torsion',
    'duree','fps','toleranceMm','triangle','triangleCible'];
  const axes=[0,1,2],centre=[1/3,1/3,1/3];
  function exiger(v,message){if(!v)throw Error('Attache de face invalide — '+message+'.')}
  function reference(mesh,face){
    const nombre=mesh.faces.length/3;
    exiger(Number.isSafeInteger(face)&&face>=0&&face<nombre,'indice de triangle hors limites');
    return [nombre,...axes.map(k=>mesh.faces[3*face+k])];
  }
  function verifierReference(mesh,face,triangle){
    const attendu=reference(mesh,face);
    exiger(Array.isArray(triangle)&&triangle.length===4&&attendu.every((v,k)=>triangle[k]===v),
      'topologie modifiée, détacher puis choisir à nouveau le triangle');
  }
  function verifierParametres(a){
    exiger(a&&typeof a==='object'&&!Array.isArray(a)&&Object.keys(a).length===champs.length&&champs.every(k=>Object.hasOwn(a,k)),
      'champs manquants ou inconnus');
    exiger(Number.isSafeInteger(a.cible)&&a.cible>0&&a.cible<=1e9,'identifiant de cible');
    exiger([a.coin,a.coinCible].every(k=>Number.isInteger(k)&&k>=0&&k<=2),'coin hors limites');
    for(const p of [a.poids,a.poidsCible])exiger(Array.isArray(p)&&p.length===3&&
      axes.every(i=>Number.isFinite(p[i])&&p[i]>=0&&p[i]<=1)&&Math.abs(p[0]+p[1]+p[2]-1)<=1e-10,'poids barycentriques');
    exiger(Number.isFinite(a.jeuMm)&&Math.abs(a.jeuMm)<=1e6&&Number.isFinite(a.torsion)&&Math.abs(a.torsion)<=36000,
      'jeu ou torsion hors limites');
    exiger(Number.isFinite(a.duree)&&a.duree>0&&a.duree<=10&&Number.isInteger(a.fps)&&a.fps>=1&&a.fps<=30&&
      Number.isFinite(a.toleranceMm)&&a.toleranceMm>=0,'durée, fps ou tolérance hors limites');
  }
  function creerAttache(o,cible,e){
    exiger(cible&&cible.id===e.cible&&o.id!==cible.id,'cible absente ou identique à la source');
    const {face,faceCible,coin=0,coinCible=0,poids=centre,poidsCible=centre,jeuMm=0,torsion=0,duree,fps=30,toleranceMm=.1}=e;
    const a={cible:cible.id,face,faceCible,coin,coinCible,poids,poidsCible,jeuMm,torsion,duree,fps,toleranceMm,
      triangle:reference(o.base,face),triangleCible:reference(cible.base,faceCible)};
    verifierParametres(a);
    return {...a,poids:poids.slice(),poidsCible:poidsCible.slice()};
  }
  function verifierAttaches(scene){
    const ids=new Map(scene.objets.map(o=>[o.id,o]));
    const lies=new Set((scene.actifs??[]).flatMap(a=>a.liens.map(l=>l.objet)));
    const graphe=new Set(scene.objets.flatMap(o=>o.generateur?[o.id,...o.generateur.ids]:[]));
    const entreesPilote=new Set(scene.objets.flatMap(o=>(o.pilotes??[]).map(p=>p.source)));
    for(const o of scene.objets){
      if(!Object.hasOwn(o,'attache'))continue;
      const a=o.attache;
      verifierParametres(a);
      const cible=ids.get(a.cible);
      exiger(cible&&cible!==o,'cible absente ou identique à la source');
      exiger(o.parent===0&&!o.pile.length&&!o.cles.length&&!o.pilotes&&!o.squelette&&!o.mouvement&&!o.formes&&
        !entreesPilote.has(o.id),'la source doit être une racine rigide libre de pile, animation et pilotes');
      exiger(!lies.has(o.id)&&!lies.has(cible.id)&&!graphe.has(o.id)&&!graphe.has(cible.id),
        'détacher le graphe ou l’actif lié');
      exiger(cible.pile.every(m=>!m.actif||['lisser','courber','effiler','torsion'].includes(m.type)),
        'le modificateur du support change sa topologie');
      const visites=new Set();
      for(let x=cible;x;){
        exiger(!Object.hasOwn(x,'attache')&&!visites.has(x.id),'cycle ou support dépendant d’une attache');
        if(!x.parent)break;
        visites.add(x.id);x=ids.get(x.parent);
        exiger(x,'parent du support absent');
      }
      verifierReference(o.base,a.face,a.triangle);
      verifierReference(cible.base,a.faceCible,a.triangleCible);
    }
  }
  function poseAttache(o,support){
    const a=o.attache;
    verifierReference(o.base,a.face,a.triangle);
    verifierReference(support,a.faceCible,a.triangleCible);
    const points=(mesh,triangle)=>triangle.slice(1).map(i=>axes.map(k=>mesh.pos[3*i+k]));
    const source=points(o.base,a.triangle).map(v=>v.map((c,k)=>c*o.s[k]));
    const m=alignerRattle(source,points(support,a.triangleCible),a.poids,a.poidsCible,a.coin,a.coinCible,a.jeuMm,a.torsion);
    const h=Math.hypot(m[0],m[3]);
    const r=[h<1e-12?Math.atan2(-m[5],m[4]):Math.atan2(m[7],m[8]),Math.atan2(-m[6],h),
      h<1e-12?0:Math.atan2(m[3],m[0])].map(v=>v*180/Math.PI);
    return {p:Array.from(m.subarray(9)),r,s:o.s};
  }
  return {creerAttache,verifierAttaches,poseAttache};
})();
