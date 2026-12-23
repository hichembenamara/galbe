// Les objets masqués restent mesurables, comme dans ecartSurface.
function mesurerContact(scene,req,champs){
  champs(req,['action','entre','temps','margeMm','inclusion','minEcartMm','sansPenetration'],'la mesure de contact');
  const {action,entre,margeMm=0,inclusion=true,minEcartMm,sansPenetration=false}=req;
  if(!Array.isArray(entre)||entre.length!==2||entre[0]===entre[1]||
     !entre.every(id=>Number.isSafeInteger(id)&&scene.objets.some(o=>o.id===id)))
    throw Error('Deux identifiants distincts et existants attendus dans entre.');
  if(!Number.isFinite(margeMm)||margeMm<0||margeMm>1000||
      minEcartMm!==undefined&&(!Number.isFinite(minEcartMm)||minEcartMm<0)||
      typeof inclusion!=='boolean'||typeof sansPenetration!=='boolean')
    throw Error('Marge de 0 à 1 000 mm, écart minimal positif ou nul et options booléennes attendus.');
  if(sansPenetration&&!inclusion)throw Error('Le contrôle sansPenetration exige l’inclusion sur deux solides fermés.');
  const instants=instantsControle(scene,req.temps),cache=new Map();
  const budget=meshes=>{
    let n=0;
    for(const {pos,faces} of meshes)n+=(pos.length+faces.length)/3;
    if(n*instants.length>8_000_000)throw Error('Budget de contact dépassé. Réduire le nombre de poses.');
  };
  budget(scene.objets.map(o=>o.base));
  const poses=instants.map((temps,i)=>{
    const [a,b]=sourcesSurface(scene,entre,temps,cache);
    if(!i)budget(Array.from(cache.values(),o=>o.mesh));
    const r=contactRattle(a,b,margeMm,inclusion);
    if(sansPenetration&&(r.etat==='croisement'||r.etat==='inclusion')||
       minEcartMm!==undefined&&r.distanceMm<minEcartMm)
      throw Error('Contact refusé entre '+a.id+' et '+b.id+' à '+temps+' s — '+r.etat+
        ', écart '+r.distanceMm+' mm, faces '+r.faces.join(' et ')+'.');
    return {temps,...r};
  });
  return {scene,rapport:{action,entre,margeMm,inclusion,poses}};
}
