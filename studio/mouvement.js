// Courbes et mélange dans le repère local, avant les contraintes d'os. Unités Galbe et secondes.
var {verifierMouvement,evaluerCanaux,instantsMouvement}=(()=>{
  const exiger=(b,msg)=>{if(!b)throw Error('Mouvement invalide — '+msg+'.')};
  const nombre=(x,min,max)=>Number.isFinite(x)&&x>=min&&x<=max;
  const liste=(x,min,max)=>Array.isArray(x)&&x.length>=min&&x.length<=max;
  function champs(o,noms){
    exiger(o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>noms.includes(k)),'champ inconnu ou enregistrement incomplet');
  }
  function option(o,k,min,max){
    exiger(!Object.hasOwn(o,k)||nombre(o[k],min,max),k+' hors limites');
  }
  function canal(o,nom){
    exiger(typeof nom==='string'&&nom.length<=24,'nom de canal');
    const m=/^([prs])\.([xyz])$|^os\.(0|[1-9]\d*)\.([xyz])$|^forme\.(0|[1-9]\d*)$/.exec(nom);
    exiger(m&&m[0]===nom,'canal inconnu '+nom);
    if(m[1])return {champ:m[1],axe:'xyz'.indexOf(m[2])};
    if(m[3]!==undefined){
      exiger(+m[3]<(o.squelette?.os.length??0),'os inconnu '+nom);
      return {champ:'os',os:+m[3],axe:'xyz'.indexOf(m[4])};
    }
    exiger(+m[5]<(o.formes?.length??0),'forme inconnue '+nom);
    return {champ:'formes',axe:+m[5]};
  }
  function preparer(o,verifierCles=true){
    const m=o.mouvement,actions=new Map(),canaux=new Map(),pilotes=[];
    let cles=0,remappees=0,cout=1+(o.squelette?.os.length??0)+(o.formes?.length??0);
    if(m===undefined)return {actions,canaux,pilotes,bandes:[],cout};
    champs(m,['actions','bandes','pilotes']);
    exiger(liste(m.actions,0,32)&&liste(m.bandes,0,64)&&liste(m.pilotes,0,64),'nombre d’actions, de bandes ou de pilotes');
    function referencer(nom){
      if(!canaux.has(nom))canaux.set(nom,canal(o,nom));
      return canaux.get(nom);
    }
    for(const a of m.actions){
      champs(a,['nom','duree','pistes']);
      exiger(typeof a.nom==='string'&&a.nom.trim()&&a.nom.length<=64&&!actions.has(a.nom),'nom d’action absent ou répété');
      exiger(nombre(a.duree,0,10)&&a.duree>0&&liste(a.pistes,1,64),'durée ou pistes de l’action');
      const pistes=new Set();
      for(const p of a.pistes){
        champs(p,['canal','cles']);referencer(p.canal);
        exiger(!pistes.has(p.canal)&&liste(p.cles,1,301),'piste répétée ou nombre de clés');
        pistes.add(p.canal);cles+=p.cles.length;
        exiger(cles<=4096,'plus de 4 096 clés');
        // Le projet valide toutes les clés au chargement ; une lecture ne consulte que ses segments actifs.
        if(!verifierCles)continue;
        let precedent=-1;
        for(const c of p.cles){
          champs(c,['t','v','mode','entree','sortie']);
          exiger(nombre(c.t,0,a.duree)&&Math.fround(c.t)>precedent&&nombre(c.v,-1e6,1e6),'temps ou valeur de clé');
          exiger(!Object.hasOwn(c,'mode')||['constant','lineaire','bezier'].includes(c.mode),'interpolation');
          option(c,'entree',-1e9,1e9);option(c,'sortie',-1e9,1e9);
          precedent=Math.fround(c.t);
        }
      }
      actions.set(a.nom,a);
    }
    for(const b of m.bandes){
      champs(b,['action','debut','duree','repetitions','poids','entree','sortie','mode']);
      const a=actions.get(b.action);
      exiger(a&&nombre(b.debut,0,10)&&nombre(b.duree,0,10)&&b.duree>0&&b.debut+b.duree<=10,'action ou intervalle de bande');
      option(b,'poids',0,1);option(b,'entree',0,b.duree);option(b,'sortie',0,b.duree);
      option(b,'repetitions',1,16);exiger(Number.isInteger(b.repetitions??1),'répétitions entières attendues');
      exiger(!Object.hasOwn(b,'mode')||['remplacer','ajouter'].includes(b.mode),'mode de bande');
      for(const p of a.pistes)remappees+=(b.repetitions??1)*p.cles.length;
      exiger(remappees<=32768,'trop de clés remappées dans les bandes');
      cout++;
    }
    const destinations=new Map(),visites=new Set(),termines=new Set();
    for(const p of m.pilotes){
      champs(p,['source','canal','facteur','decalage','min','max']);
      referencer(p.source);referencer(p.canal);
      for(const k of ['facteur','decalage','min','max'])option(p,k,-1e9,1e9);
      exiger((p.min??-Infinity)<=(p.max??Infinity),'bornes du pilote inversées');
      exiger(!destinations.has(p.canal),'plusieurs pilotes pour '+p.canal);
      destinations.set(p.canal,p);
    }
    function ordonner(p){
      if(termines.has(p))return;
      exiger(!visites.has(p),'cycle de pilotes');visites.add(p);
      if(destinations.has(p.source))ordonner(destinations.get(p.source));
      termines.add(p);pilotes.push(p);
    }
    for(const p of m.pilotes)ordonner(p);
    return {actions,canaux,pilotes,bandes:m.bandes,cout:cout+pilotes.length+canaux.size};
  }
  function verifierMouvement(o){preparer(o)}

  // Les échantillons glTF sont arrondis en float32. À la clé arrondie, conserver son côté droit.
  function comparer(t,cle){
    if(t===Math.fround(t)&&t===Math.fround(cle))return 0;
    const d=t-cle;
    return Math.abs(d)<=4*Number.EPSILON*Math.max(Math.abs(t),Math.abs(cle))?0:d;
  }
  function indiceGauche(cles,comparerCle){
    let lo=-1,hi=cles.length;
    while(hi-lo>1){
      const i=(hi+lo)>>1;
      if(comparerCle(cles[i])>=0)lo=i;else hi=i;
    }
    return lo;
  }
  function anglesBase(os,t){
    const c=os.cles;
    if(!c.length)return [0,0,0];
    const i=indiceGauche(c,k=>t-k.t);
    if(i<0||i===c.length-1)return c[Math.max(0,i)].r.slice();
    const a=c[i],b=c[i+1],u=(t-a.t)/(b.t-a.t);
    return a.r.map((v,j)=>v*(1-u)+b.r[j]*u);
  }
  const lisser=u=>u*u*(3-2*u);
  const borner=(x,min,max)=>Math.max(min,Math.min(x,max));
  function lirePiste(cles,t,tempsCle){
    const i=indiceGauche(cles,k=>comparer(t,tempsCle(k.t)));
    if(i<0)return cles[0].v;
    const a=cles[i],b=cles[i+1];
    if(!b||a.mode==='constant'||!comparer(t,tempsCle(a.t)))return a.v;
    const u=borner((t-tempsCle(a.t))/(tempsCle(b.t)-tempsCle(a.t)),0,1);
    if(a.mode!=='bezier')return (1-u)*a.v+u*b.v;
    const dt=b.t-a.t;
    // Hermite cubique, équivalent aux poignées Bézier d'abscisses 1/3 et 2/3.
    return (1-lisser(u))*a.v+lisser(u)*b.v+dt*u*(1-u)*((1-u)*(a.sortie??0)-u*(b.entree??0));
  }
  const tempsAction=(a,b,tour,t)=>b.debut+b.duree*((tour+t/a.duree)/(b.repetitions??1));
  function evaluer(o,t,plan,compter){
    if(compter)compter(plan.cout);
    exiger(nombre(t,0,10),'temps de lecture');
    const base=poseSansMouvement(o,t);
    const pose={p:base.p.slice(),r:base.r.slice(),s:base.s.slice(),
      os:(o.squelette?.os??[]).map(os=>anglesBase(os,t)),formes:(o.formes??[]).map(f=>f.poids)};
    function tableau(c){return c.champ==='os'?pose.os[c.os]:pose[c.champ]}
    for(const b of plan.bandes){
      const fin=b.debut+b.duree;
      if(comparer(t,b.debut)<0||comparer(t,fin)>0)continue;
      const a=plan.actions.get(b.action),n=b.repetitions??1;
      if(compter)compter(a.pistes.length);
      let tour=borner(Math.floor((t-b.debut)*n/b.duree),0,n-1);
      if(tour<n-1&&comparer(t,tempsAction(a,b,tour+1,0))>=0)tour++;
      if(tour>0&&comparer(t,tempsAction(a,b,tour,0))<0)tour--;
      const tempsCle=v=>tempsAction(a,b,tour,v);
      const fondu=(d,duree)=>duree?lisser(borner(d/duree,0,1)):1;
      const poids=(b.poids??1)*fondu(comparer(t,b.debut),b.entree)*fondu(-comparer(t,fin),b.sortie);
      for(const piste of a.pistes){
        const c=plan.canaux.get(piste.canal),v=tableau(c),x=lirePiste(piste.cles,t,tempsCle);
        v[c.axe]=(b.mode==='ajouter'?1:1-poids)*v[c.axe]+poids*x;
      }
    }
    for(const p of plan.pilotes){
      const s=plan.canaux.get(p.source),c=plan.canaux.get(p.canal);
      const v=tableau(s)[s.axe]*(p.facteur??1)+(p.decalage??0);
      tableau(c)[c.axe]=borner(v,p.min??-Infinity,p.max??Infinity);
    }
    for(const [nom,c] of plan.canaux){
      const x=tableau(c)[c.axe],k=c.champ;
      const valide=k==='p'?nombre(x,-1e6,1e6):k==='s'?nombre(x,.001,1000):
        k==='formes'?nombre(x,0,1):nombre(x,-36000,36000);
      exiger(valide,'valeur mélangée hors limites pour '+nom);
    }
    return pose;
  }
  function evaluerCanaux(o,t){return evaluer(o,t,preparer(o,false))}

  function instantsMouvement(o){
    const plan=preparer(o),temps=new Set([0]),avant=new Set(),apres=new Set();
    function ajouter(t){
      temps.add(Math.fround(t));exiger(temps.size<=4096,'plus de 4 096 instants');
    }
    for(const [i,c] of o.cles.entries()){
      ajouter(c.t);
      if(i){
        const debut=o.cles[i-1].t;
        for(let k=1;k<4;k++)ajouter(debut+(c.t-debut)*k/4);
      }
    }
    for(const m of o.pile??[])if(m.actif)for(const c of m.cles??[])ajouter(c.t);
    for(const os of o.squelette?.os??[])for(const c of os.cles)ajouter(c.t);
    for(const ik of o.squelette?.ik??[])for(const c of ik.cibles)ajouter(c.t);
    for(const b of plan.bandes){
      const a=plan.actions.get(b.action),n=b.repetitions??1,fin=b.debut+b.duree;
      if(!b.entree)avant.add(Math.fround(b.debut));
      if(!b.sortie)apres.add(Math.fround(fin));
      for(const [debut,duree] of [[b.debut,b.entree],[fin-(b.sortie??0),b.sortie]]){
        if(duree)for(let k=0;k<=4;k++)ajouter(debut+duree*k/4);
      }
      for(let j=0;j<n;j++){
        const remap=t=>tempsAction(a,b,j,t);
        ajouter(remap(0));ajouter(remap(a.duree));
        exiger(Math.fround(remap(0))<Math.fround(remap(a.duree)),'répétition trop courte pour le GLB');
        if(j)avant.add(Math.fround(remap(0)));
        for(const p of a.pistes)for(const [i,c] of p.cles.entries()){
          const t=remap(c.t);ajouter(t);
          if(!i)continue;
          const g=p.cles[i-1],debut=remap(g.t);
          exiger(Math.fround(debut)<Math.fround(t),'clés remappées indiscernables');
          if(g.mode==='constant')avant.add(Math.fround(t));
          if(g.mode==='bezier'){
            // Les extrema de la cubique restent visibles, même sur une fraction d'image.
            const dt=c.t-g.t,entrant=(c.entree??0)*dt,sortant=(g.sortie??0)*dt,d=c.v-g.v;
            const A=3*(entrant+sortant-2*d),B=2*(3*d-2*sortant-entrant),C=sortant;
            const racine=Math.sqrt(B*B-4*A*C);
            const q=-(B+(B<0?-racine:racine))/2;
            for(const u of [0.25,0.5,0.75,...(A?[q/A,C/q]:[-C/B])]){
              if(u>0&&u<1)ajouter(debut+(t-debut)*u);
            }
          }
        }
      }
    }
    const fin=Math.max(...temps),f32=new Float32Array(1),bits=new Uint32Array(f32.buffer),sauts=new Set();
    for(const t of avant)if(t>0){f32[0]=t;bits[0]--;ajouter(f32[0]);sauts.add(t)}
    for(const t of apres)if(t<fin){f32[0]=t;bits[0]++;ajouter(f32[0]);sauts.add(f32[0])}
    for(let i=1;i/30<fin;i++)ajouter(i/30);
    let travail=0;
    function compter(cout){
      travail+=cout;exiger(travail<=2000000,'budget de lecture des échantillons dépassé');
    }
    const lecture=t=>evaluer(o,t,plan,compter);
    const arc=(a,b)=>a.reduce((s,v,j)=>s+Math.abs(v-b[j]),0);
    function tourne(a,b){
      return arc(a.r,b.r)>60||a.os.some((r,i)=>arc(r,b.os[i])>60);
    }
    function affiner(a,b,pa,pb){
      if(sauts.has(b))return;
      const m=Math.fround((a+b)/2);
      if(m===a||m===b){exiger(!tourne(pa,pb),'rotation trop rapide pour le GLB');return}
      const pm=lecture(m);
      if(tourne(pa,pb)||tourne(pa,pm)||tourne(pm,pb)){
        ajouter(m);affiner(a,m,pa,pm);affiner(m,b,pm,pb);
      }
    }
    const tries=Array.from(temps).sort((a,b)=>a-b);
    let precedent=lecture(0);
    for(let i=1;i<tries.length;i++){
      const suivant=lecture(tries[i]);affiner(tries[i-1],tries[i],precedent,suivant);precedent=suivant;
    }
    return Array.from(temps).sort((a,b)=>a-b);
  }
  return {verifierMouvement,evaluerCanaux,instantsMouvement};
})();
