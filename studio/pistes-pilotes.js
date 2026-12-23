// Cuisson des transformations locales conduites par un autre objet, en secondes float32.
function pistesPilotees(objets){
  const cibles=objets.filter(o=>o.pilotes!==undefined),pistes=new Map();
  if(!cibles.length)return pistes;
  const lireScene=compilerPilotes(objets),ids=new Map(objets.map(o=>[o.id,o]));
  const participants=new Set(cibles);
  for(const o of cibles)for(const p of o.pilotes)participants.add(ids.get(p.source));
  const cout=[...participants].reduce((n,o)=>n+1+o.cles.length+(o.pilotes?.length??0)+
    (o.squelette?.os.length??0)+(o.formes?.length??0)+(o.mouvement?.pilotes.length??0)+
    (o.mouvement?.actions??[]).reduce((s,a)=>s+a.pistes.length,0)+
    (o.mouvement?.bandes??[]).reduce((s,b)=>s+1+o.mouvement.actions.find(a=>a.nom===b.action).pistes.length,0),0);
  let travail=0,fin=0;
  // Un GLB tient la dernière clé du canal pendant toute la durée du clip commun.
  for(const o of objets){
    for(const c of o.cles)fin=Math.max(fin,c.t);
    for(const b of o.mouvement?.bandes??[])fin=Math.max(fin,b.debut+b.duree);
    for(const os of o.squelette?.os??[])for(const c of os.cles)fin=Math.max(fin,c.t);
    for(const ik of o.squelette?.ik??[])for(const c of ik.cibles)fin=Math.max(fin,c.t);
  }
  fin=Math.fround(fin);
  const cache=new Map(),origines=new Map(),f32=new Float32Array(1),bits=new Uint32Array(f32.buffer);
  function lire(t){
    if(cache.has(t))return cache.get(t);
    travail+=cout;
    if(travail>16000000)throw Error('Pistes pilotées — budget de lecture dépassé.');
    const poses=lireScene(t);
    for(const [id,{p,r,s}] of poses)poses.set(id,{p,r,s});
    if(cache.size>=128)cache.delete(cache.keys().next().value);
    cache.set(t,poses);
    return poses;
  }
  function instants(o){
    if(!origines.has(o)){
      const temps=instantsMouvement(o),sauts=new Set();
      for(const b of o.mouvement?.bandes??[]){
        f32[0]=b.debut+b.duree;
        if(!b.sortie&&f32[0]<fin){bits[0]++;temps.push(f32[0]);sauts.add(f32[0])}
        if(!b.entree)sauts.add(Math.fround(b.debut));
        const n=b.repetitions??1,a=o.mouvement.actions.find(a=>a.nom===b.action);
        for(let tour=0;tour<n;tour++){
          const remap=t=>Math.fround(b.debut+b.duree*((tour+t/a.duree)/n));
          if(tour)sauts.add(remap(0));
          for(const piste of a.pistes)for(let i=1;i<piste.cles.length;i++){
            if(piste.cles[i-1].mode==='constant')sauts.add(remap(piste.cles[i].t));
          }
        }
      }
      origines.set(o,{temps,sauts});
    }
    return origines.get(o);
  }
  function raffinerRotation(a,b){
    const x=Math.abs(a[0]-b[0]),y=Math.abs(a[1]-b[1]),z=Math.abs(a[2]-b[2]);
    // Les tours exigent des arcs courts. Les axes combinés courbent aussi le trajet quaternion.
    return x+y+z>60||(x*y+x*z+y*z)*Math.PI/180>.02;
  }
  const requis=new Map([...participants].map(o=>[o,new Set()]));
  function ajouter(ensemble,t){
    ensemble.add(t);
    if(ensemble.size>4096)throw Error('Piste pilotée — plus de 4 096 instants nécessaires.');
  }
  for(const cible of participants){
    const sources=new Set([cible]),relations=new Set(),temps=new Set([0]),sauts=new Set();
    function visiter(p){
      if(relations.has(p))return;
      const source=ids.get(p.source);
      sources.add(source);
      const amont=source.pilotes?.find(r=>r.canal===p.entree);
      if(amont)visiter(amont);
      relations.add(p);
    }
    for(const p of cible.pilotes??[])visiter(p);
    for(const o of sources){
      const base=instants(o);
      for(const t of base.temps)ajouter(temps,t);
      for(const t of base.sauts)sauts.add(t);
    }
    const trier=()=>[...temps].sort((a,b)=>a-b);
    // Chaque seuil franchi reste encadré par deux float32 adjacents, même sur une rampe raide.
    for(const p of relations){
      if(p.min===undefined&&p.max===undefined)continue;
      const axe='xyz'.indexOf(p.entree[2]);
      const entree=t=>lire(t).get(p.source)[p.entree[0]][axe]*(p.facteur??1)+(p.decalage??0);
      // Un fondu peut déplacer le sommet entre deux clés et cacher toute la course derrière la butée.
      const bruts=trier();
      let gauche=bruts[0],vgauche=entree(gauche),pic=gauche,vpic=vgauche;
      for(const d of bruts.slice(1)){
        for(const t of [Math.fround((pic+d)/2),d]){
          if(t<=pic)continue;
          const v=entree(t),sens=Math.sign(vpic-vgauche);
          if(sens*(v-vpic)<0){
            let a=gauche,b=t,sommet=pic,maximum=sens*vpic;
            while(true){
              const u=Math.fround(a+(b-a)/3),w=Math.fround(b-(b-a)/3);
              if(u<=a||w>=b||u>=w)break;
              const yu=sens*entree(u),yw=sens*entree(w);
              if(yu>maximum){maximum=yu;sommet=u}
              if(yw>maximum){maximum=yw;sommet=w}
              if(yu<yw)a=u;else b=w;
            }
            ajouter(temps,sommet);
          }
          gauche=pic;vgauche=vpic;pic=t;vpic=v;
        }
      }
      const tries=trier();
      let vg=entree(0);
      for(let i=1;i<tries.length;i++){
        const d=tries[i],vd=entree(d);
        for(const seuil of [p.min,p.max]){
          if(!(Math.min(vg,vd)<seuil&&seuil<Math.max(vg,vd)))continue;
          let g=tries[i-1],h=d;
          while(true){
            const m=Math.fround((g+h)/2);
            if(m<=g||m>=h)break;
            const v=entree(m);
            if(v===seuil){g=h=m;break}
            if((v<seuil)===(vg<seuil))g=m;else h=m;
          }
          ajouter(temps,g);ajouter(temps,h);
        }
        vg=vd;
      }
    }
    const pose=t=>lire(t).get(cible.id);
    function affiner(g,d,a,b){
      const m=Math.fround((g+d)/2);
      if(m===g||m===d){
        if(!sauts.has(d)&&raffinerRotation(a.r,b.r))throw Error('Rotation pilotée trop rapide pour les temps float32.');
        return;
      }
      let couper=raffinerRotation(a.r,b.r);
      for(const t of [Math.fround((g+m)/2),m,Math.fround((m+d)/2)]){
        if(couper)break;
        const u=(t-g)/(d-g),v=pose(t);
        for(const [k,tolerance] of [['p',.002],['r',.003],['s',.000005]]){
          if(v[k].some((x,i)=>Math.abs(x-(a[k][i]+(b[k][i]-a[k][i])*u))>tolerance)){couper=true;break}
        }
      }
      if(couper){
        ajouter(temps,m);
        const milieu=pose(m);
        affiner(g,m,a,milieu);affiner(m,d,milieu,b);
      }
    }
    const tries=trier();
    for(let i=1;i<tries.length;i++)affiner(tries[i-1],tries[i],pose(tries[i-1]),pose(tries[i]));
    // Une source amplifiée garde les mêmes sommets de segments que ses destinataires.
    for(const o of sources)for(const t of temps)ajouter(requis.get(o),t);
  }
  for(const [o,ensemble] of requis){
    const temps=[...ensemble].sort((a,b)=>a-b);
    pistes.set(o.id,{temps,poses:temps.map(t=>lire(t).get(o.id))});
  }
  return pistes;
}
