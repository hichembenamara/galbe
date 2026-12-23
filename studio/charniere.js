// Cuisson d’un pivot fixe dans le repère du parent. L’angle zéro désigne la pose statique.
function charniereScene(scene,etape,compter,champs){
  const exiger=(ok,message)=>{if(!ok)throw Error('Charnière — '+message+'.')};
  const borne=(x,min,max)=>Number.isFinite(x)&&x>=min&&x<=max;
  const vecteur=(v,n,min,max)=>Array.isArray(v)&&v.length===n&&Array.from(v).every(x=>borne(x,min,max));
  champs(etape,['action','objet','axe','pivot','limites','angles','toleranceMm','remplacer','arret'],'la charnière');
  const {objet,axe,pivot,limites,angles,toleranceMm=.05,remplacer=false}=etape;
  const o=scene.objets.find(x=>x.id===objet),rad=Math.PI/180;
  exiger(o,'objet introuvable');
  exiger(['x','y','z'].includes(axe)&&vecteur(pivot,3,-1e6,1e6),'axe ou pivot invalide');
  exiger(vecteur(limites,2,-36000,36000)&&limites[0]<=limites[1],'butées invalides');
  exiger(Number.isFinite(toleranceMm)&&toleranceMm>0&&typeof remplacer==='boolean','tolérance ou remplacement invalide');
  exiger(remplacer||!o.cles.length,'des clés existent déjà, préciser remplacer');
  exiger(!o.mouvement&&!o.pilotes&&!scene.objets.some(x=>x.generateur?.ids.includes(objet))&&
    !scene.actifs?.some(a=>a.liens.some(l=>l.objet===objet)),'détacher les pilotes, le mixage, le graphe ou l’actif');
  exiger(Array.isArray(angles)&&angles.length>=2&&angles.length<=301,'de 2 à 301 angles attendus');
  for(const [i,c] of angles.entries()){
    champs(c,['t','angle'],'une clé angulaire');
    exiger(borne(c.t,0,10)&&(!i||c.t>angles[i-1].t)&&borne(c.angle,-36000,36000),'temps ou angle invalide');
  }
  const index='xyz'.indexOf(axe),j=(index+1)%3,k=(index+2)%3;
  function tourner(v,i,angle){
    const j=(i+1)%3,k=(i+2)%3,c=Math.cos(angle*rad),s=Math.sin(angle*rad),w=[...v];
    w[j]=c*v[j]-s*v[k];w[k]=s*v[j]+c*v[k];return w;
  }
  const repos=o.p.map((x,i)=>x-pivot[i]);
  // Bras du pivot dans le repère tourné de la pièce, après son échelle locale.
  let ancre=repos.map(x=>-x);
  for(const i of [2,1,0])ancre=tourner(ancre,i,-o.r[i]);
  const bras=Math.hypot(...ancre);
  const [x,y,z]=o.r.map(v=>v*rad/2);
  const cx=Math.cos(x),cy=Math.cos(y),cz=Math.cos(z),sx=Math.sin(x),sy=Math.sin(y),sz=Math.sin(z);
  const base=[sx*cy*cz-cx*sy*sz,cx*sy*cz+sx*cy*sz,cx*cy*sz-sx*sy*cz,cx*cy*cz+sx*sy*sz];
  function cle(t,a,precedent){
    const c=Math.cos(a*rad/2),s=Math.sin(a*rad/2),q=base.map(v=>v*c);
    q[index]+=s*base[3];q[j]-=s*base[k];q[k]+=s*base[j];q[3]-=s*base[index];
    const p=tourner(repos,index,a).map((v,i)=>v+pivot[i]);
    const r=anglesQuaternion(q,precedent);
    exiger(vecteur(p,3,-1e6,1e6)&&vecteur(r,3,-36000,36000),'pose hors limites');
    return {t,p,r,s:[...o.s]};
  }
  // Chercher les deux bords accessibles depuis la pose initiale. Un angle déjà
  // exploré est sûr quel que soit le sens de parcours d’une commande ultérieure.
  const bornes=[...limites],borner=a=>Math.max(bornes[0],Math.min(bornes[1],a));
  let contact,rayonMonde=0,rayonLocalMonde=0;
  if(etape.arret!==undefined){
    champs(etape.arret,['obstacle','margeMm','precisionMm','maxMesures'],'l’arrêt de charnière');
    const {obstacle,margeMm=.1,precisionMm=.02,maxMesures=512}=etape.arret;
    const ids=new Map(scene.objets.map(x=>[x.id,x])),but=ids.get(obstacle);
    exiger(but&&but!==o,'obstacle distinct existant attendu');
    exiger(borne(margeMm,0,1000)&&borne(precisionMm,.0001,1)&&Number.isInteger(maxMesures)&&
      borne(maxMesures,1,4096),'marge, précision ou budget de mesures invalide');
    exiger(!o.formes&&!o.squelette&&!but.formes&&!but.squelette,'deux surfaces rigides attendues');
    for(const depart of [but,ids.get(o.parent)])for(let h=depart;h;h=ids.get(h.parent)){
      exiger(h!==o&&!h.cles.length&&!h.mouvement&&!h.pilotes,'obstacle et repères parents statiques attendus');
    }
    const cache=new Map(),initial=borner(angles[0].angle);
    const butees=[];
    contact={obstacle,margeMm,precisionMm,mesures:0,butees};
    let cout=scene.objets.reduce((n,x)=>n+(x.base.pos.length+x.base.faces.length)/3,0);
    function mesurer(angle){
      exiger(++contact.mesures<=maxMesures,'budget de mesures de contact dépassé');
      compter(cout);
      const pose=cle(angles[0].t,angle,o.r),mobile={...o,p:pose.p,r:pose.r,cles:[]};
      const [a,b]=sourcesSurface({...scene,objets:scene.objets.map(x=>x===o?mobile:x)},[objet,obstacle],angles[0].t,cache);
      if(contact.mesures===1){
        cout=Math.max(cout,Array.from(cache.values()).reduce((n,x)=>n+(x.mesh.pos.length+x.mesh.faces.length)/3,0));
        compter(cout);
      }
      return contactRattle(a,b,margeMm,true);
    }
    const depart=mesurer(initial);
    exiger(depart.etat==='separe'&&depart.distanceMm>margeMm+precisionMm,
      'pose initiale en contact, incluse ou dans la bande de précision');
    let echelle=1;
    for(let h=ids.get(o.parent);h;h=ids.get(h.parent))echelle*=Math.max(...h.s);
    const pos=cache.get(objet).mesh.pos;
    for(let n=0;n<pos.length;n+=3){
      const v=o.s.map((s,i)=>s*pos[n+i]);
      rayonLocalMonde=Math.max(rayonLocalMonde,Math.hypot(...v)*echelle);
      let w=v;
      for(let i=0;i<3;i++)w=tourner(w,i,o.r[i]);
      rayonMonde=Math.max(rayonMonde,Math.hypot(w[j]+repos[j],w[k]+repos[k])*echelle);
    }
    // La distance entre les solides varie d’au plus rayonMonde·|Δangle| (radians).
    // Cette avance conserve la demi-précision pour la cuisson, même sur un tour entier.
    const demandes=angles.map(c=>borner(c.angle));
    for(const [bord,cible] of [Math.min(...demandes),Math.max(...demandes)].entries()){
      const sens=bord?1:-1;
      let a=initial,r=depart;
      while(a!==cible){
        const pas=(r.distanceMm-margeMm-precisionMm/2)/(rayonMonde*rad);
        const b=pas>=Math.abs(cible-a)?cible:a+sens*pas;
        exiger(Number.isFinite(b)&&b!==a,'précision angulaire insuffisante');
        a=b;r=mesurer(a);
        exiger(r.etat==='separe'&&r.distanceMm>=margeMm+precisionMm/2-1e-8,'mesure de contact incohérente');
        if(r.distanceMm<=margeMm+precisionMm){
          bornes[bord]=a;butees.push({sens,angle:a,distanceMm:r.distanceMm,faces:r.faces});break;
        }
      }
    }
  }
  let precedent=borner(angles[0].angle),deriveMaxMm=0;
  const cles=[cle(angles[0].t,precedent,o.r)];
  function ajouter(t,angle){
    compter(1);
    const a=cles.at(-1),delta=angle-precedent;
    exiger(cles.length<301&&Math.fround(t)>Math.fround(a.t),'budget de 301 clés ou précision temporelle dépassé');
    const diviser=()=>{
      const u=(a.t+t)/2,v=(precedent+angle)/2;
      exiger(u>a.t&&u<t,'précision temporelle insuffisante');
      ajouter(u,v);ajouter(t,angle);
    };
    if(Math.abs(delta)>10)return diviser();
    const b=cle(t,angle,a.r);
    const arc=b.r.reduce((n,x,i)=>n+Math.abs(x-a.r[i])*rad,0);
    // Pour une interpolation des angles d’Euler, ||(R·ancre)″|| ≤ bras·arc².
    // La flèche sous la corde est donc bornée pour toute la progression lissée de Galbe.
    if(arc>10*rad+1e-12||bras*arc*arc/8>toleranceMm)return diviser();
    // L’arc idéal et la pose cuite ont la même corde. Pour chaque sommet,
    // borner leurs flèches par max|x″|/8. Deux flèches supplémentaires couvrent
    // les rotations SLERP du GLB entre ses échantillons (hors arrondi float32).
    if(contact&&(rayonMonde*(delta*rad)**2+3*rayonLocalMonde*arc**2)/8>contact.precisionMm/4)return diviser();
    for(const u of [.25,.5,.75]){
      const f=u*u*(3-2*u);
      let v=ancre;
      for(let i=0;i<3;i++)v=tourner(v,i,a.r[i]+(b.r[i]-a.r[i])*f);
      const derive=Math.hypot(...v.map((x,i)=>x+a.p[i]+(b.p[i]-a.p[i])*f-pivot[i]));
      exiger(derive<=toleranceMm,'précision spatiale insuffisante');
      deriveMaxMm=Math.max(deriveMaxMm,derive);
    }
    // L’export GLB subdivise encore chaque intervalle en temps float32.
    const n=Math.max(4,Math.ceil((t-a.t)*30));
    let dernier=Math.fround(a.t);
    for(let i=1;i<=n;i++){
      const suivant=Math.fround(i===n?t:a.t+(t-a.t)*i/n);
      exiger(suivant>dernier,'clés trop rapprochées pour le GLB');dernier=suivant;
    }
    cles.push(b);precedent=angle;
  }
  for(let i=1;i<angles.length;i++){
    const a=angles[i-1],b=angles[i];
    const seuils=b.angle>a.angle?bornes:[...bornes].reverse();
    for(const seuil of new Set(seuils))if(seuil>Math.min(a.angle,b.angle)&&seuil<Math.max(a.angle,b.angle)){
      ajouter(a.t+(b.t-a.t)*(seuil-a.angle)/(b.angle-a.angle),seuil);
    }
    ajouter(b.t,borner(b.angle));
  }
  return {objets:scene.objets.map(x=>x===o?{...o,cles}:x),actif:objet,rapport:{
    repere:'parent',axe,pivot:[...pivot],limites:[...limites],cles:cles.length,duree:angles.at(-1).t-angles[0].t,
    anglesEcretes:angles.filter(c=>c.angle<limites[0]||c.angle>limites[1]).length,toleranceMm,deriveMaxMm,...contact&&{arret:contact}}};
}
