// Enveloppes centrées au pivot Galbe. Longueurs en mm, angles d’entrée en degrés.
function rigidesScene(scene,etape,compter=()=>{}){
  const exiger=(ok,message)=>{if(!ok)throw Error('Rigides — '+message)};
  const champs=(o,noms)=>o&&Object.prototype.toString.call(o)==='[object Object]'&&
    Object.keys(o).every(k=>noms.includes(k)&&o[k]!==undefined);
  const nombre=(x,min,max)=>Number.isFinite(x)&&x>=min&&x<=max;
  const vec=(v,min,max)=>Array.isArray(v)&&v.length===3&&Array.from(v).every(x=>nombre(x,min,max));
  const add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i]);
  const mul=(a,k)=>a.map(x=>x*k),dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const croix=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const norme=a=>Math.hypot(...a),borner=(x,min,max)=>Math.max(min,Math.min(x,max));
  const zero=[0,0,0],axes=[[1,0,0],[0,1,0],[0,0,1]],rad=Math.PI/180;
  const liste=(a,min,max)=>Array.isArray(a)&&a.length>=min&&a.length<=max;
  exiger(champs(etape,['action','corps','duree','cadence','gravite','sol','liaisons'])&&etape.action==='rigides','champs de l’étape invalides.');
  const {corps,duree=2,cadence=30,gravite=[0,0,-9810],sol=0,liaisons=[]}=etape;
  exiger(liste(corps,1,16)&&liste(liaisons,0,24),'de 1 à 16 corps et au plus 24 liaisons attendus.');
  exiger(nombre(duree,.001,10)&&Number.isInteger(cadence)&&nombre(cadence,1,60),'durée ou cadence invalide.');
  exiger(vec(gravite,-1e5,1e5)&&(sol===null||nombre(sol,-1e6,1e6)),'gravité ou sol invalide.');
  const intervalles=Math.max(1,Math.ceil(duree*cadence-1e-9));
  exiger(intervalles<=300,'plus de 301 clés.');
  const sousPas=Math.max(1,Math.ceil(240*duree/intervalles-1e-9)),pas=sousPas*intervalles,dt=duree/pas;
  const tours=12,mesures=[],parId=new Map(),pilotes=new Set(scene.objets.flatMap(o=>o.generateur?.ids??[]));
  function quaternion(r){
    const [x,y,z]=r.map(k=>k*rad/2),[cx,cy,cz]=[x,y,z].map(Math.cos),[sx,sy,sz]=[x,y,z].map(Math.sin);
    return [sx*cy*cz-cx*sy*sz,cx*sy*cz+sx*cy*sz,cx*cy*sz-sx*sy*cz,cx*cy*cz+sx*sy*sz];
  }
  function base([x,y,z,w]){
    return [[1-2*(y*y+z*z),2*(x*y+z*w),2*(x*z-y*w)],
      [2*(x*y-z*w),1-2*(x*x+z*z),2*(y*z+x*w)],
      [2*(x*z+y*w),2*(y*z-x*w),1-2*(x*x+y*y)]];
  }
  const monde=(u,v)=>[0,1,2].map(i=>u[0][i]*v[0]+u[1][i]*v[1]+u[2][i]*v[2]);
  const tenseur=(u,diagonale,v)=>monde(u,u.map((axe,i)=>dot(axe,v)*diagonale[i]));
  function tourner(q,w,t){
    const vitesse=norme(w);
    if(!vitesse)return q;
    const a=vitesse*t/2,s=mul(w,Math.sin(a)/vitesse),c=Math.cos(a),v=q.slice(0,3);
    const p=[...add(add(mul(v,c),mul(s,q[3])),croix(s,v)),c*q[3]-dot(s,v)];
    return mul(p,1/norme(p));
  }
  function angles(u,avant){
    const proche=(x,a)=>x+360*Math.round((a-x)/360);
    const y=Math.atan2(-u[0][2],Math.hypot(u[0][0],u[0][1]))/rad;
    if(Math.hypot(u[0][0],u[0][1])<1e-10){
      const x=Math.atan2(-u[2][1],u[1][1])/rad+Math.sign(y)*avant[2];
      return [proche(x,avant[0]),proche(y,avant[1]),avant[2]];
    }
    const x=Math.atan2(u[1][2],u[2][2])/rad,z=Math.atan2(u[0][1],u[0][0])/rad;
    const solutions=[[x,y,z],[x+180,180-y,z+180]].map(v=>v.map((a,i)=>proche(a,avant[i])));
    return norme(sub(solutions[0],avant))<=norme(sub(solutions[1],avant))?solutions[0]:solutions[1];
  }
  const etats=Array.from(corps,c=>{
    exiger(champs(c,['objet','rayon','taille','masse','vitesse','rotation','fixe','rebond','frottement']),'champs du corps invalides.');
    const {objet,rayon,taille,masse=1,vitesse=zero,rotation=zero,fixe=false,rebond=.1,frottement=.5}=c;
    exiger(Number.isSafeInteger(objet)&&objet>0&&!parId.has(objet),'identifiant de corps invalide ou répété.');
    const o=scene.objets.find(o=>o.id===objet);
    exiger(o?.parent===0,'un objet racine existant est requis.');
    exiger(o.cles?.length===0&&!o.generateur&&!pilotes.has(objet)&&!o.mouvement&&!o.squelette,
      'détacher le graphe, le mixage, le squelette et les clés avant simulation.');
    exiger(vec(o.p,-1e6,1e6)&&vec(o.r,-36000,36000)&&vec(o.s,.001,1000),'pose de départ invalide.');
    exiger((rayon===undefined)!==(taille===undefined),'préciser rayon ou taille.');
    exiger(taille===undefined?nombre(rayon,.001,1e6)&&o.s.every(s=>s===o.s[0]):vec(taille,.001,1e6),
      'taille ou rayon invalide, une sphère exige une échelle uniforme.');
    exiger(nombre(masse,.001,1e6)&&vec(vitesse,-1e5,1e5)&&vec(rotation,-36000,36000)&&typeof fixe==='boolean'&&
      nombre(rebond,0,1)&&nombre(frottement,0,1),'masse, vitesse, rotation ou matière de contact invalide.');
    exiger(!fixe||(!norme(vitesse)&&!norme(rotation)),'vitesse non nulle sur un corps fixe.');
    const h=taille?.map((x,i)=>x*o.s[i]/2),r=h?0:rayon*o.s[0];
    const inertie=axes.map((_,i)=>h?masse*(h[(i+1)%3]**2+h[(i+2)%3]**2)/3:.4*masse*r*r);
    const q=quaternion(o.r),u=base(q),w=mul(rotation,rad);
    const a={o,p:[...o.p],q,u,h,r,portee:h?norme(h):r,epaisseur:h?Math.min(...h):r,
      masse,inv:fixe?0:1/masse,inverse:inertie.map(x=>fixe?0:1/x),v:[...vitesse],w,L:tenseur(u,inertie,w),
      rebond,frottement,cles:[],arc:0};
    parId.set(objet,a);
    return a;
  }).sort((a,b)=>a.o.id-b.o.id);
  const lies=new Set(),paire=(a,b)=>Math.min(a,b)+'/'+Math.max(a,b);
  const joints=Array.from(liaisons,l=>{
    exiger(champs(l,['type','a','b','ancreA','ancreB'])&&l.type==='rotule'&&vec(l.ancreA,-1e6,1e6)&&vec(l.ancreB,-1e6,1e6),'rotule ou ancres locales invalides.');
    const a=parId.get(l.a),b=parId.get(l.b),id=paire(l.a,l.b);
    exiger(a&&b&&a!==b&&(a.inv||b.inv)&&!lies.has(id),'paire de la rotule invalide ou répétée.');
    lies.add(id);
    const locale=(a,v)=>v.map((x,i)=>x*a.o.s[i]);
    return {a,b,la:locale(a,l.ancreA),lb:locale(b,l.ancreB)};
  }).sort((j,k)=>j.a.o.id-k.a.o.id||j.b.o.id-k.b.o.id);
  const paires=etats.flatMap((a,i)=>etats.slice(i+1).filter(b=>(a.inv||b.inv)&&!lies.has(paire(a.o.id,b.o.id))).map(b=>[a,b]));
  const mobiles=etats.filter(a=>a.inv);
  // Comptabiliser avant tout parcours temporel, y compris les axes SAT et les itérations des contraintes.
  const cout=pas*(etats.length+(sol===null?0:mobiles.reduce((n,a)=>n+(a.h?4:1)*tours,0))+
    paires.reduce((n,[a,b])=>n+(a.h&&b.h?15+8*tours:1+tours),0)+joints.length*3*tours);
  exiger(cout<=8e6,'budget de simulation dépassé.');
  compter(cout);

  // La normale pointe de B vers A. Les deux bras du contact utilisent le même point monde.
  const contact=(p,n,d)=>({p,n,d});
  function sphereBoite(a,b){
    const d=sub(a.p,b.p),local=b.u.map(u=>dot(d,u)),bord=local.map((x,i)=>borner(x,-b.h[i],b.h[i]));
    const delta=sub(local,bord),dist=norme(delta);
    if(dist>a.r)return [];
    let n,prof;
    if(dist>1e-12){n=monde(b.u,mul(delta,1/dist));prof=a.r-dist}
    else{
      const marge=b.h.map((x,i)=>x-Math.abs(local[i])),i=marge.indexOf(Math.min(...marge));
      n=mul(b.u[i],local[i]<0?-1:1);prof=a.r+marge[i];
    }
    return [contact(add(a.p,mul(n,-a.r+prof/2)),n,prof)];
  }
  function couper(poly,axe,limite,origine){
    const sortie=[];
    for(let i=0;i<poly.length;i++){
      const a=poly[i],b=poly[(i+1)%poly.length],da=dot(sub(a,origine),axe)-limite,db=dot(sub(b,origine),axe)-limite;
      if(da<=0)sortie.push(a);
      if((da<=0)!==(db<=0))sortie.push(add(a,mul(sub(b,a),da/(da-db))));
    }
    return sortie;
  }
  function boites(a,b){
    const delta=sub(a.p,b.p);
    let meilleur=Infinity,n,face,arete;
    function axeSeparateur(u,ref,indice){
      const longueur=norme(u);
      if(longueur<1e-8)return true;
      u=mul(u,1/longueur);
      const rayon=o=>o.h.reduce((s,h,i)=>s+h*Math.abs(dot(u,o.u[i])),0);
      const signe=dot(delta,u),d=rayon(a)+rayon(b)-Math.abs(signe);
      if(d<0)return false;
      if(d<meilleur-1e-9){meilleur=d;n=signe<0?mul(u,-1):u;face=ref;arete=indice}
      return true;
    }
    for(const o of [a,b])for(let i=0;i<3;i++)if(!axeSeparateur(o.u[i],o,i))return [];
    for(let i=0;i<3;i++)for(let j=0;j<3;j++)if(!axeSeparateur(croix(a.u[i],b.u[j]),null,[i,j]))return [];
    if(face){
      const autre=face===a?b:a,vers=face===a?mul(n,-1):n;
      const origine=add(face.p,mul(vers,face.h[arete]));
      const cos=autre.u.map(u=>dot(u,vers)),abs=cos.map(Math.abs),k=abs.indexOf(Math.max(...abs));
      const centre=add(autre.p,mul(autre.u[k],cos[k]>0?-autre.h[k]:autre.h[k]));
      const x=(k+1)%3,y=(k+2)%3;
      let poly=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>add(centre,add(mul(autre.u[x],i*autre.h[x]),mul(autre.u[y],j*autre.h[y]))));
      for(let i=0;i<3;i++)if(i!==arete)for(const s of [-1,1])poly=couper(poly,mul(face.u[i],s),face.h[i],origine);
      return poly.flatMap(p=>{
        const d=dot(sub(origine,p),vers);
        return d>=-1e-9?[contact(add(p,mul(vers,d/2)),n,Math.max(0,d))]:[];
      });
    }
    // Deux arêtes de support. Calculer les points les plus proches sur leurs segments finis.
    function segment(o,i,vers){
      let p=o.p;
      for(let j=0;j<3;j++)if(j!==i)p=add(p,mul(o.u[j],dot(o.u[j],vers)<0?-o.h[j]:o.h[j]));
      return [sub(p,mul(o.u[i],o.h[i])),mul(o.u[i],2*o.h[i])];
    }
    const [p,u]=segment(a,arete[0],mul(n,-1)),[q,v]=segment(b,arete[1],n);
    const w=sub(p,q),uu=dot(u,u),uv=dot(u,v),vv=dot(v,v),uw=dot(u,w),vw=dot(v,w),normal=croix(u,v);
    let t=borner((uv*vw-vv*uw)/dot(normal,normal),0,1),s=borner((uv*t+vw)/vv,0,1);
    t=borner((uv*s-uw)/uu,0,1);
    return [contact(mul(add(add(p,mul(u,t)),add(q,mul(v,s))),.5),n,meilleur)];
  }
  function contacts(a,b){
    if(!b){
      if(sol===null||a.p[2]-a.portee>sol)return [];
      if(!a.h)return [contact([a.p[0],a.p[1],a.p[2]-a.r],axes[2],sol-a.p[2]+a.r)];
      const points=[];
      for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1]){
        const p=add(a.p,monde(a.u,[x*a.h[0],y*a.h[1],z*a.h[2]]));
        if(p[2]<=sol)points.push(contact(p,axes[2],sol-p[2]));
      }
      return points;
    }
    const delta=sub(a.p,b.p),dist=norme(delta);
    if(dist>a.portee+b.portee)return [];
    if(a.h&&b.h)return boites(a,b);
    if(!a.h&&b.h)return sphereBoite(a,b);
    if(a.h)return sphereBoite(b,a).map(c=>({...c,n:mul(c.n,-1)}));
    const n=dist?mul(delta,1/dist):axes[0],d=a.r+b.r-dist;
    return [contact(add(a.p,mul(n,-a.r+d/2)),n,d)];
  }
  function groupes(){
    const liste=[];
    function ajouter(a,b){
      const points=contacts(a,b);
      if(points.length)liste.push({a,b,points});
    }
    if(sol!==null)for(const a of mobiles)ajouter(a,null);
    for(const [a,b] of paires)ajouter(a,b);
    return liste;
  }
  const inverse=(a,v)=>tenseur(a.u,a.inverse,v);
  const vitesse=(a,r)=>a?add(a.v,croix(a.w,r)):zero;
  const relative=(a,b,ra,rb)=>sub(vitesse(a,ra),vitesse(b,rb));
  function appliquer(a,r,j){
    if(!a?.inv||(!j[0]&&!j[1]&&!j[2]))return;
    a.v=add(a.v,mul(j,a.inv));
    a.L=add(a.L,croix(r,j));
    a.w=inverse(a,a.L);
  }
  function impulsion(c,j){
    appliquer(c.a,c.ra,j);
    appliquer(c.b,c.rb,mul(j,-1));
  }
  function denom(a,r,n){
    if(!a?.inv)return 0;
    const levier=croix(r,n);
    return a.inv+dot(levier,inverse(a,levier));
  }
  const masseAxe=(c,n)=>1/(denom(c.a,c.ra,n)+denom(c.b,c.rb,n));
  function ancres({a,b,la,lb}){
    const ra=monde(a.u,la),rb=monde(b.u,lb);
    return {a,b,ra,rb,ecart:sub(add(a.p,ra),add(b.p,rb))};
  }
  function lignes(groupes){
    const lignes=[];
    for(const {a,b,points} of groupes)for(const {p,n} of points){
      const c={a,b,ra:sub(p,a.p),rb:b?sub(p,b.p):zero,n,jn:0,jt:[0,0],mu:b?Math.sqrt(a.frottement*b.frottement):a.frottement};
      const vn=dot(relative(a,b,c.ra,c.rb),n);
      c.cible=vn < -Math.max(1e-7,2*norme(gravite)*dt)?-vn*Math.min(a.rebond,b?.rebond??1):0;
      const u=croix(n,Math.abs(n[0])<.7?axes[0]:axes[1]);
      c.t1=mul(u,1/norme(u));c.t2=croix(n,c.t1);
      c.mn=masseAxe(c,n);c.m1=masseAxe(c,c.t1);c.m2=masseAxe(c,c.t2);
      lignes.push(c);
    }
    return lignes;
  }
  function resoudre(c){
    const v=()=>relative(c.a,c.b,c.ra,c.rb);
    const j=Math.max(0,c.jn+(c.cible-dot(v(),c.n))*c.mn);
    impulsion(c,mul(c.n,j-c.jn));c.jn=j;
    if(!c.mu)return;
    const glisse=v(),t=[c.jt[0]-dot(glisse,c.t1)*c.m1,c.jt[1]-dot(glisse,c.t2)*c.m2];
    const facteur=Math.min(1,c.mu*j/(norme(t)||1)),jt=mul(t,facteur);
    impulsion(c,add(mul(c.t1,jt[0]-c.jt[0]),mul(c.t2,jt[1]-c.jt[1])));c.jt=jt;
  }
  const profondeur=gs=>Math.max(0,...gs.flatMap(g=>g.points.map(p=>p.d)));
  const tolerance=1e-7;
  exiger(profondeur(groupes())<=tolerance,'pénétration au départ entre enveloppes ou dans le sol.');
  exiger(joints.every(j=>norme(ancres(j).ecart)<=tolerance),'les ancres de chaque rotule doivent coïncider au départ.');
  let contactsSol=0,contactsCorps=0;
  function enregistrer(t){
    let energieCinetique=0,energiePotentielle=0;
    for(const a of etats){
      const r=t&&a.inv?angles(a.u,a.cles.at(-1).r):[...a.o.r];
      exiger(vec(a.p,-1e6,1e6)&&vec(r,-36000,36000),'pose hors des limites de la scène.');
      a.cles.push({t,p:[...a.p],r,s:[...a.o.s]});a.arc=0;
      if(a.inv){
        energieCinetique+=(a.masse*dot(a.v,a.v)+dot(a.L,a.w))/2;
        energiePotentielle-=a.masse*dot(gravite,a.p);
      }
    }
    const ecartLiaisons=Math.max(0,...joints.map(j=>norme(ancres(j).ecart)));
    mesures.push({t,energieCinetique,energiePotentielle,penetration:profondeur(groupes()),ecartLiaisons});
  }
  enregistrer(0);
  for(let i=1;i<=pas;i++){
    for(const a of mobiles){
      const d=mul(add(a.v,mul(gravite,dt/2)),dt);
      // shortcut: contacts discrets, employer un balayage continu pour garantir les contacts rasants.
      const milieu=base(tourner(a.q,a.w,dt/2)),w=tenseur(milieu,a.inverse,a.L),arc=norme(w)*dt;
      exiger(norme(d)+arc*a.portee<=a.epaisseur*.5,'mouvement trop rapide pour l’épaisseur en un sous-pas.');
      exiger((a.arc+=arc)<=Math.PI*.75,'rotation trop rapide entre deux clés. Augmenter la cadence.');
      a.p=add(a.p,d);a.v=add(a.v,mul(gravite,dt));
      a.q=tourner(a.q,w,dt);a.u=base(a.q);a.w=inverse(a,a.L);
    }
    const gs=groupes(),cs=lignes(gs),js=joints.map(j=>{
      const c=ancres(j);
      c.m=axes.map(n=>masseAxe(c,n));
      return c;
    });
    for(let tour=0;tour<tours;tour++){
      for(const c of cs)resoudre(c);
      for(const c of js)for(let k=0;k<3;k++){
        const vk=relative(c.a,c.b,c.ra,c.rb)[k];
        impulsion(c,mul(axes[k],(-vk-.25*c.ecart[k]/dt)*c.m[k]));
      }
    }
    // Corriger la pénétration sans ajouter d’énergie cinétique aux contacts au repos.
    for(const {a,b,points} of gs){
      if(b)contactsCorps++;else contactsSol++;
      const plus=points.reduce((p,c)=>c.d>p.d?c:p);
      const correction=mul(plus.n,plus.d/(a.inv+(b?.inv??0)));
      if(a.inv)a.p=add(a.p,mul(correction,a.inv));
      if(b?.inv)b.p=sub(b.p,mul(correction,b.inv));
    }
    if(i%sousPas===0)enregistrer(i===pas?duree:i*duree/pas);
  }
  return {objets:scene.objets.map(o=>parId.has(o.id)?{...o,cles:parId.get(o.id).cles}:o),
    rapport:{corps:etats.map(a=>a.o.id),cles:intervalles+1,pas,contactsSol,contactsCorps,liaisons:joints.length,mesures}};
}
