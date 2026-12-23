// Les pilotes entre objets lisent les canaux locaux après le mixage et avant le parentage.
function compilerPilotes(objets){
  const exiger=(b,msg)=>{if(!b)throw Error('Pilote entre objets invalide — '+msg+'.')};
  const ids=new Map(),participants=new Set(),destinations=new Map();
  const cle=(id,canal)=>id+'/'+canal;
  const canalValide=v=>typeof v==='string'&&v.length===3&&/^[prs]\.[xyz]$/.test(v);
  const champs=['source','entree','canal','facteur','decalage','min','max'];
  const limites={p:[-1e6,1e6],r:[-36000,36000],s:[.001,1000]};
  for(const o of objets){
    exiger(Number.isSafeInteger(o?.id)&&o.id>0&&o.id<=1e9&&!ids.has(o.id),'identifiant d’objet absent ou répété');
    ids.set(o.id,o);
  }
  for(const o of objets){
    if(!Object.hasOwn(o,'pilotes'))continue;
    exiger(Array.isArray(o.pilotes)&&o.pilotes.length>=1&&o.pilotes.length<=9,'un à neuf pilotes par objet');
    for(const p of o.pilotes){
      exiger(p&&typeof p==='object'&&!Array.isArray(p)&&Object.keys(p).every(k=>champs.includes(k))&&
        ['source','entree','canal'].every(k=>Object.hasOwn(p,k)),'champs du pilote');
      exiger(ids.has(p.source)&&p.source!==o.id,'source absente ou identique à la cible');
      exiger(canalValide(p.entree)&&canalValide(p.canal),'canal de transformation inconnu');
      for(const k of ['facteur','decalage','min','max']){
        exiger(!Object.hasOwn(p,k)||Number.isFinite(p[k])&&Math.abs(p[k])<=1e9,k+' hors limites');
      }
      const {facteur=1,decalage=0,min=-Infinity,max=Infinity}=p;
      exiger(min<=max,'bornes inversées');
      const destination=cle(o.id,p.canal);
      exiger(!destinations.has(destination),'plusieurs pilotes pour '+destination);
      exiger(!(o.mouvement?.pilotes??[]).some(local=>local.source===p.canal||local.canal===p.canal),
        'conflit avec un pilote local sur '+destination);
      participants.add(ids.get(p.source));participants.add(o);
      destinations.set(destination,{source:p.source,cible:o.id,entree:p.entree[0],axeEntree:'xyz'.indexOf(p.entree[2]),
        canal:p.canal[0],axe:'xyz'.indexOf(p.canal[2]),amont:cle(p.source,p.entree),facteur,decalage,min,max});
    }
  }
  const ordre=[],enCours=new Set(),termines=new Set();
  function visiter(p){
    if(termines.has(p))return;
    exiger(!enCours.has(p),'cycle entre canaux');
    enCours.add(p);
    if(destinations.has(p.amont))visiter(destinations.get(p.amont));
    enCours.delete(p);termines.add(p);ordre.push(p);
  }
  for(const p of destinations.values())visiter(p);
  return t=>{
    const poses=new Map();
    for(const o of participants){
      const base=poseScene(o,t),pose={p:base.p.slice(),r:base.r.slice(),s:base.s.slice()};
      // Sans mouvement, poseScene peut renvoyer l’objet avec ses définitions de formes.
      if(o.mouvement){pose.os=base.os;pose.formes=base.formes}
      poses.set(o.id,pose);
    }
    for(const p of ordre){
      const entree=poses.get(p.source)[p.entree][p.axeEntree];
      const v=Math.max(p.min,Math.min(p.max,entree*p.facteur+p.decalage));
      const [min,max]=limites[p.canal];
      exiger(Number.isFinite(v)&&v>=min&&v<=max,'valeur hors limites pour '+p.cible+'/'+p.canal);
      poses.get(p.cible)[p.canal][p.axe]=v;
    }
    return poses;
  };
}
