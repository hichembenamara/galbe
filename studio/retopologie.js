// La cage, les poids et le détail sont tous exprimés dans le même repos local.
function detailSculpte(base,pos,nom,poids){
  const indices=[],delta=[];
  for(let i=0;i<pos.length;i+=3){
    const x=pos[i]-base.pos[i],y=pos[i+1]-base.pos[i+1],z=pos[i+2]-base.pos[i+2];
    if(x||y||z){indices.push(i/3);delta.push(x,y,z);}
  }
  if(!indices.length)throw Error('Relief nul. Utiliser une cage seule ou un autre niveau de détail.');
  return {nom,poids,indices:Uint32Array.from(indices),delta:Float64Array.from(delta)};
}

function retopologiser(scene,o,e,attribuer,compter,champs){
  champs(e,['action','objet','nom','cible','cage','angle','niveaux','force','ecartMaxMm','perteMax','masquerSource'],e.action);
  if(!o)throw Error('Objet source inconnu.');
  const {cible,angle=60,niveaux=0,force=.5,perteMax=1,masquerSource=true,nom=(o.nom+' · Cage').slice(0,80)}=e;
  const source=o.base,trianglesSource=source.faces.length/3;
  const guide=scene.objets.find(x=>x.id===e.cage);
  if(e.cage!==undefined&&(!guide||guide===o||e.cible!==undefined||e.angle!==undefined))
    throw Error('Cage distincte existante attendue, sans cible ni angle.');
  if(!guide&&(!Number.isInteger(cible)||cible<4||cible>trianglesSource)||!Number.isFinite(angle)||angle<=0||angle>180||
     !Number.isInteger(niveaux)||niveaux<0||niveaux>2||!Number.isFinite(force)||force<=0||force>1||
     !niveaux&&Object.hasOwn(e,'force')||!Number.isFinite(perteMax)||perteMax<0||perteMax>1||
     typeof masquerSource!=='boolean'||typeof nom!=='string'||!nom.trim()||nom.length>80)
    throw Error('Cible, angle, niveaux, force de projection, perte, visibilité ou nom invalides.');
  if(o.pile.length||scene.objets.some(x=>x.generateur?.ids.includes(o.id))||
     scene.actifs?.some(a=>a.liens.some(l=>l.objet===o.id))||o.pilotes)
    throw Error('Appliquer la pile et détacher le graphe, les pilotes ou l’actif avant la réduction.');
  if(o.matieres||source.attributs||source.epingles)
    throw Error('Transfert des matières de face, des attributs et des épingles UV non pris en charge.');
  if(niveaux&&(o.formes?.length===8||o.formes?.some(f=>f.nom==='Détail')))
    throw Error('Réserver un emplacement de forme libre avec le nom Détail.');
  const id=attribuer(scene.objets);
  compter(trianglesSource+(guide?guide.base.faces.length/3:trianglesSource));
  const {pos,faces,bilan}=guide?{pos:guide.base.pos,faces:guide.base.faces,
    bilan:calculerSurface(source,guide.base,'ecart').bilan}:calculerSurface(source,null,'reduire',cible,angle);
  const trianglesCage=faces.length/3,triangles=trianglesCage*4**niveaux;
  if(triangles+trianglesSource>200000)throw Error('La source et sa cage dépassent 200 000 triangles.');
  compter(triangles*(3+(o.formes?.length??0)+(o.squelette?4:0)));
  let base={pos,faces},carte,projection;
  const ecartCage=bilanEcart(bilan,niveaux?undefined:e.ecartMaxMm);
  const correspondances=projectionRattle(base,source);
  if(source.uv){
    const {uv,coutures,ilotsAvant,ilotsApres}=transfererUV(source,base,correspondances);
    base={...base,uv,coutures};
    carte={ilotsAvant,ilotsApres};
  }
  if(niveaux){
    base=appliquerPile(base,[{type:'subdiviser',axe:'x',valeur:niveaux,actif:true}],true);
    projection=calculerSurface(base,source,'projeter',force,0,1);
  }
  const ecart=projection?bilanEcart(projection.bilan,e.ecartMaxMm):ecartCage;
  const {perteMax:perte,...liaison}=transfererPeau(o,projection?projectionRattle(projection,source):correspondances);
  if(perte>perteMax)throw Error('Perte de poids de '+perte+' supérieure au seuil de '+perteMax+'.');
  if(projection)liaison.formes=[...liaison.formes??[],detailSculpte(base,projection.pos,'Détail',1)];
  const piece={...o,...liaison,id,nom,visible:true,base};
  delete piece.prochainElement;
  const objets=scene.objets.map(x=>masquerSource&&x===o?{...o,visible:false}:x);
  objets.push(piece);
  return {objets,actif:id,rapport:{source:o.id,repere:'repos-local',trianglesSource,trianglesCage,
    ...(guide?{cage:guide.id}:{cible,atteint:trianglesCage<=cible}),triangles,niveaux,sommets:base.pos.length/3,ecart,perteMax:perte,
    os:piece.squelette?.os.length??0,formes:piece.formes?.map(f=>f.nom)??[],...carte,
    ...(projection?{force,ecartCage}:{})}};
}
