// Les deux squelettes expriment les rotations de liaison dans les axes de leur objet.
function appliquerPrise(o,prise,options={},sourceAnimee){
  const exiger=(ok,texte)=>{if(!ok)throw Error('Transfert de pose — '+texte+'.')};
  const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
  const borner=(v,min,max)=>Math.max(min,Math.min(max,v));
  verifierPrise(prise);
  exiger(options&&typeof options==='object'&&!Array.isArray(options),'options invalides');
  const {debut=0,remplacer=false,attendu,maxMm,maxDeg,contacts}=options;
  exiger(Number.isFinite(debut)&&debut>=0&&debut+prise.duree<=10,'intervalle hors de 0 à 10 s');
  exiger(typeof remplacer==='boolean','remplacer doit être booléen');
  exiger([maxMm,maxDeg].every(x=>x===undefined||Number.isFinite(x)&&x>=0),'seuil invalide');
  const rig=o?.squelette;
  exiger(rig,'squelette cible absent');
  verifierSquelette(o,false,true);
  exiger(rig.os.length===prise.os.length,'nombre d’os incompatible');
  exiger(attendu===undefined||attendu===rig.os.length,'nombre d’os différent de celui attendu');
  exiger(!rig.ik.length&&!rig.os.some(b=>b.copier),'retirer les contraintes IK ou de copie sur la cible');
  if(o.mouvement!==undefined){
    verifierMouvement(o);
    const canalOs=p=>p.canal.startsWith('os.');
    exiger(!o.mouvement.actions.some(a=>a.pistes.some(canalOs))&&!o.mouvement.pilotes.some(canalOs),
      'le mixage de la cible pilote des os');
  }
  exiger(remplacer||!rig.os.some(b=>b.cles.length),'des clés existent déjà sur les os');
  const indices=new Map(prise.os.map((b,i)=>[b.nom,i]));
  const source=rig.os.map(b=>{
    const i=indices.get(b.nom);
    exiger(i!==undefined,'os absent de la prise '+b.nom);
    exiger(prise.os[prise.os[i].parent]?.nom===rig.os[b.parent]?.nom,'filiation incompatible pour '+b.nom);
    return i;
  });
  const noms=contacts===undefined?rig.os.map(b=>b.nom):contacts;
  exiger(Array.isArray(noms)&&noms.length>0&&noms.length<=rig.os.length&&new Set(noms).size===noms.length&&
    Array.from(noms).every(n=>indices.has(n)),'contacts inconnus, vides ou répétés');
  const suivis=new Set(noms);
  let reposMm=0,saturations=0;
  const os=rig.os.map((b,i)=>{
    const original=prise.os[source[i]],l=b.limites,cles=original.cles;
    reposMm=Math.max(reposMm,distance(b.tete,original.tete),distance(b.queue,original.queue));
    if(!l)return {...b,cles:cles.map(({t,r})=>({t:debut+t,r:r.slice()}))};
    const autre=([x,y,z])=>[x+180,180-y,z+180];
    const branches=[cles.map(c=>c.r),cles.map(c=>autre(c.r))];
    // Un décalage constant sur toute la piste conserve aussi les tours entre les clés.
    for(const branche of branches){
      const tours=[0,1,2].map(j=>{
        const valeurs=branche.map(r=>r[j]);
        const bas=Math.ceil((l.min[j]-Math.min(...valeurs))/360),haut=Math.floor((l.max[j]-Math.max(...valeurs))/360);
        return bas<=haut?borner(0,bas,haut):null;
      });
      if(tours.every(v=>v!==null))return {...b,cles:cles.map(({t},k)=>({t:debut+t,r:branche[k].map((v,j)=>v+360*tours[j])}))};
    }
    let precedent;
    return {...b,cles:cles.map(({t,r},k)=>{
      const reference=precedent??r;
      function ajuster(brut){
        const equivalent=brut.map((v,j)=>{
          const min=l.min[j],max=l.max[j],bas=Math.ceil((min-v)/360),haut=Math.floor((max-v)/360);
          if(bas<=haut)return v+360*borner(Math.round((reference[j]-v)/360),bas,haut);
          return min-(v+360*haut)<=v+360*bas-max?v+360*haut:v+360*bas;
        });
        const fixe=equivalent.map((v,j)=>borner(v,l.min[j],l.max[j]));
        return {fixe,perte:distance(equivalent,fixe),saut:distance(reference,fixe)};
      }
      const candidats=branches.map(branche=>ajuster(branche[k]));
      // Au pôle, x − signe(y)·z est l’unique contrainte sur les deux autres axes.
      if(Number.isInteger((r[1]-90)/180)){
        const signe=Math.sin(r[1]*Math.PI/180)>0?1:-1,d=r[0]-signe*r[2];
        const z0=signe*l.min[2],z1=signe*l.max[2],bas=Math.ceil((l.min[0]-Math.max(z0,z1)-d)/360);
        const haut=Math.floor((l.max[0]-Math.min(z0,z1)-d)/360);
        for(let tour=bas;tour<=haut;tour++){
          const delta=d+360*tour,x=borner((reference[0]+delta+signe*reference[2])/2,
            Math.max(l.min[0],delta+Math.min(z0,z1)),Math.min(l.max[0],delta+Math.max(z0,z1)));
          candidats.push(ajuster([x,r[1],signe*(x-delta)]));
        }
      }
      candidats.sort((a,b)=>a.perte-b.perte||a.saut-b.saut);
      const meilleur=candidats[0];
      if(meilleur.perte>0)saturations++;
      precedent=meilleur.fixe;
      return {t:debut+t,r:precedent};
    })};
  });
  const objet={...o,squelette:{...rig,os}};
  verifierOs(objet.squelette);
  let controles=0,ecartMm=0,angleDeg=0,pireContact=null;
  function mesurer(t){
    const cible=poseOs(objet,debut+t).poses;
    const ref=sourceAnimee?poseOs(sourceAnimee,(options.temps??0)+t).poses:evaluerOs(prise,t).poses;
    controles++;
    for(const [i,b] of os.entries()){
      const a=ref[source[i]],p=cible[i];
      if(suivis.has(b.nom)){
        const mm=distance(p.queue,a.queue);
        if(!pireContact||mm>ecartMm){ecartMm=mm;pireContact={nom:b.nom,t:debut+t,ecartMm:mm}}
      }
      // Les quaternions q et −q portent la même orientation. La corde reste précise près de zéro.
      const moins=distance(a.monde,p.monde),plus=Math.hypot(...a.monde.map((v,j)=>v+p.monde[j]));
      angleDeg=Math.max(angleDeg,4*Math.atan2(Math.min(plus,moins),Math.max(plus,moins))*180/Math.PI);
    }
  }
  const cles=prise.os[0].cles;
  for(const [k,{t}] of cles.entries()){
    if(k)mesurer((cles[k-1].t+t)/2);
    mesurer(t);
  }
  exiger(maxMm===undefined||ecartMm<=maxMm,'écart de contact '+ecartMm+' mm supérieur au seuil');
  exiger(maxDeg===undefined||angleDeg<=maxDeg,'écart angulaire '+angleDeg+' degrés supérieur au seuil');
  return {objet,rapport:{nom:prise.nom,os:os.length,controles,ecartMm,angleDeg,reposMm,pireContact,saturations}};
}
