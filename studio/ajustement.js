// En local au repos. Les arêtes du cycle sont transmises par paires de sommets.
function ajusterSelection(base,sommets,aretes,selection,cercle,req){
  const {centre,normale,facteur=1,rayon,regulier=true,limiteMm}=req;
  for(const p of [centre,normale])if(p!==undefined&&(!Array.isArray(p)||p.length!==3||!Array.from(p).every(Number.isFinite)))
    throw Error('Centre et normale attendus en XYZ finis.');
  if(rayon!==undefined&&(!Number.isFinite(rayon)||rayon<=0)||typeof regulier!=='boolean')
    throw Error('Rayon strictement positif et espacement régulier booléen attendus.');
  if(limiteMm!==undefined&&(!Number.isFinite(limiteMm)||limiteMm<0))throw Error('Limite de déplacement invalide.');
  if(cercle&&selection.length!==sommets.length)throw Error('Sélectionner un cycle fermé sans branche.');
  const indices=cercle?selection.flatMap(i=>[aretes[2*i],aretes[2*i+1]]):sommets;
  const param=[facteur,rayon??0,+(cercle&&regulier),+(centre!==undefined),...centre??[0,0,0],+(normale!==undefined),...normale??[0,0,0]];
  const {pos,bilan}=ajusterRattle(base,cercle,indices,param);
  const [r,ecartPlanAvantMm,ecartPlanApresMm,ecartRayonAvantMm,ecartRayonApresMm,deplacementMaxMm]=bilan.slice(6);
  if(deplacementMaxMm>limiteMm)throw Error('Déplacement de '+deplacementMaxMm+' mm supérieur à la limite.');
  return {base:{...base,pos},selection,rapport:{facteur,centre:bilan.slice(0,3),normale:bilan.slice(3,6),
    ecartPlanAvantMm,ecartPlanApresMm,deplacementMaxMm,...cercle?{rayon:r,regulier,ecartRayonAvantMm,ecartRayonApresMm}:{}}};
}
