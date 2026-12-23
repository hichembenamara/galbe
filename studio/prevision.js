// Prévision sur les références du graphe, avant toute création de maillage.
function prevoirGraphe(noeuds,sortie,places){
  const refus=message=>{throw Error('Graphe invalide — '+message)};
  const entier=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
  if(!Array.isArray(noeuds)||!entier(noeuds.length,1,64))refus('entre 1 et 64 nœuds attendus.');
  if(!entier(places,0,64))refus('nombre de places invalide.');

  const index=new Map(),entrees=new Map();
  for(const noeud of noeuds){
    const id=noeud?.id;
    if(typeof id!=='string'||!id.trim())refus('identifiant de nœud attendu.');
    if(index.has(id))refus('identifiant dupliqué « '+id+' ».');
    index.set(id,noeud);
    const {type,entree,nombre}=noeud;
    const repetition=type==='radial'||type==='lineaire'||type==='repartir';
    if(repetition?!entier(nombre,type==='repartir'?2:1,64):nombre!==undefined)refus('nombre de copies invalide pour « '+id+' ».');
    if(type==='assembler'){
      if(entree!==undefined||!Array.isArray(noeud.entrees)||!entier(noeud.entrees.length,1,64))
        refus('entre 1 et 64 entrées attendues pour « '+id+' ».');
      entrees.set(id,noeud.entrees);
    }else{
      if(noeud.entrees!==undefined)refus('liste d’entrées inattendue pour « '+id+' ».');
      if(repetition||type==='transformer')entrees.set(id,[entree]);
      else if(type==='primitive'||type==='recette'||type==='balayer'){
        if(entree!==undefined)refus('entrée inattendue pour la source « '+id+' ».');
        entrees.set(id,[]);
      }else refus('type inconnu pour « '+id+' ».');
    }
  }

  const ordre=[],visites=new Set(),chemin=new Set();
  function visiter(id){
    if(visites.has(id))return;
    if(typeof id!=='string'||!index.has(id))refus('référence inconnue'+(typeof id==='string'?' « '+id+' »':'')+'.');
    if(chemin.has(id)){
      const trace=[...chemin];
      refus('cycle '+[...trace.slice(trace.indexOf(id)),id].join(' → ')+'.');
    }
    chemin.add(id);
    for(const entree of entrees.get(id))visiter(entree);
    chemin.delete(id);
    visites.add(id);
    ordre.push(index.get(id));
  }
  visiter(sortie);
  if(ordre.length!==noeuds.length){
    const inutilises=noeuds.filter(noeud=>!visites.has(noeud.id));
    for(const {id} of inutilises)visiter(id);
    refus('nœud inutilisé « '+inutilises[0].id+' ».');
  }

  // Tous les consommateurs d’un nœud ont contribué au moment où on le visite.
  const copies=new Map([[sortie,1]]),multiplicites=new Map();
  let instances=0,sommets=0,triangles=0;
  for(let i=ordre.length-1;i>=0;i--){
    const {id,type,nombre,forme,segments=32,profil,pas=64}=ordre[i],n=copies.get(id);
    if(type==='primitive'||type==='recette'||type==='balayer'){
      instances+=n;
      if(instances>places)refus('limite d’objets dépassée ('+places+' places).');
      multiplicites.set(id,n);
      if(type==='balayer'){
        if(!entier(pas,1,4096)||!Array.isArray(profil)||!entier(profil.length,3,256))refus('profil ou pas invalide pour « '+id+' ».');
        const v=(pas+1)*profil.length;
        sommets+=n*v;triangles+=n*(2*v-4);
      }else if(type==='primitive'){
        if(!entier(segments,6,128))refus('entre 6 et 128 segments attendus pour « '+id+' ».');
        const anneaux=Math.floor(segments/2);
        let v,t;
        switch(forme){
          case 'cube': v=8;t=12;break;
          case 'plan': v=4;t=2;break;
          case 'sphere': v=2+(anneaux-1)*segments;t=2*(v-2);break;
          case 'tore': v=anneaux*segments;t=2*v;break;
          case 'cylindre': v=2*segments+2;t=4*segments;break;
          case 'cone': v=segments+2;t=2*segments;break;
          case 'disque': v=segments+1;t=segments;break;
          default: refus('primitive inconnue pour « '+id+' ».');
        }
        sommets+=n*v;triangles+=n*t;
      }
      if(triangles>200000||sommets>300000)refus('limite de 200 000 triangles ou 300 000 sommets dépassée.');
    }else for(const entree of entrees.get(id)){
      const total=(copies.get(entree)||0)+n*(nombre??1);
      if(total>places)refus('limite d’objets dépassée ('+places+' places).');
      copies.set(entree,total);
    }
  }
  return {ordre,instances,multiplicites,sommets,triangles};
}
