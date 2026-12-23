function instancierGLB(scene,req){
  const champs=(o,permis)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>permis.includes(k));
  const triplet=(v,ok)=>Array.isArray(v)&&v.length===3&&[0,1,2].every(k=>ok(v[k]));
  const mm=x=>Number.isFinite(x)&&Math.abs(x)<=1e6;
  const quantite=n=>Number.isInteger(n)&&n>=1&&n<=10000;
  if(!champs(req,['action','objet','translations','grille','maxTriangles'])||req.action!=='instancier'||
     !Number.isInteger(req.objet)||req.objet<1||req.objet>1e9)
    throw Error('Requête instancier ou identifiant d’objet invalide.');
  if(Object.hasOwn(req,'grille')===Object.hasOwn(req,'translations'))
    throw Error('Fournir soit une grille, soit des translations.');
  const budget=Object.hasOwn(req,'maxTriangles')?req.maxTriangles:10000000;
  if(!Number.isInteger(budget)||budget<1||budget>50000000)
    throw Error('maxTriangles doit être un entier de 1 à 50 000 000.');

  let translations=req.translations;
  if(Object.hasOwn(req,'grille')){
    const g=req.grille;
    if(!champs(g,['nombre','pas'])||!triplet(g.nombre,quantite)||!triplet(g.pas,mm))
      throw Error('Grille invalide : trois effectifs et trois pas en mm sont attendus.');
    const [nx,ny,nz]=g.nombre;
    if(!quantite(nx*ny*nz))throw Error('La grille dépasse 10 000 instances.');
    translations=[];
    for(let z=0;z<nz;z++)for(let y=0;y<ny;y++)for(let x=0;x<nx;x++)
      translations.push([x*g.pas[0],y*g.pas[1],z*g.pas[2]]);
  }
  if(!Array.isArray(translations)||!quantite(translations.length))
    throw Error('Entre 1 et 10 000 translations sont attendues.');
  for(const d of translations)if(!triplet(d,mm))throw Error('Translation en mm absente ou hors limites.');

  const objet=scene.objets.find(o=>o.id===req.objet);
  if(!objet?.visible||objet.parent!==0)throw Error('Choisir un objet racine visible.');
  if(objet.attache||objet.cles.length||objet.mouvement!==undefined||objet.squelette!==undefined||
     objet.formes!==undefined||objet.pilotes!==undefined)
    throw Error('La source doit être rigide et statique.');
  if(scene.objets.some(o=>o.generateur?.ids.includes(objet.id)))
    throw Error('Détacher la source du graphe avant de l’instancier.');
  verifierScene(scene);
  const objets=[objet],prochainObjet=scene.prochainObjet;
  const elements=evaluerScene({galbeScene:versionScene(objets,prochainObjet),objets,actif:objet.id,prochainObjet});
  const instances=translations.length,trianglesUniques=elements[0].faces.length/3,triangles=instances*trianglesUniques;
  if(triangles>budget)throw Error('Budget de triangles dépassé : '+triangles+' pour '+budget+'.');
  const {mid,size}=bornes(elements[0].pos,true);
  for(const d of translations)if(d.some((v,k)=>Math.abs(mid[k]+v)+size[k]/2>1e6))
    throw Error('Une instance dépasse les bornes du monde en mm.');

  // Les sommets contiennent déjà la pose source. Chaque nœud ne porte que le décalage monde.
  const donnees=exporterGLB(elements,doc=>{
    doc.nodes=translations.map(([x,y,z],i)=>({name:objet.nom+' '+(i+1),mesh:0,translation:[x/1000,z/1000,-y/1000]}));
    doc.scenes[0].nodes=doc.nodes.map((_,i)=>i);
  });
  return {donnees,rapport:{action:'instancier',objet:objet.id,instances,triangles,trianglesUniques,octets:donnees.length}};
}
