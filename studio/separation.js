// Les deux objets gardent les identifiants locaux de leurs éléments, y compris au bord commun.
function separerFaces(o,faces){
  const source=o.base,total=source.faces.length/3;
  if(!Array.isArray(faces)||!faces.length)throw Error('Choisir au moins une face à séparer.');
  if(faces.length>total)throw Error('Trop de faces dans la sélection.');
  const selection=new Set(faces);
  if(selection.size!==faces.length)throw Error('Face répétée dans la sélection.');
  for(const t of selection)if(!Number.isInteger(t)||t<0||t>=total)throw Error('Indice de face hors limites.');
  if(selection.size===total)throw Error('La séparation doit laisser au moins une face.');

  const gardees=[],choisies=[],utilises=new Uint8Array(source.pos.length/3);
  for(let t=0;t<total;t++){
    (selection.has(t)?choisies:gardees).push(t);
    for(let i=3*t;i<3*t+3;i++)utilises[source.faces[i]]=1;
  }
  if(utilises.includes(0))throw Error('La séparation ferait perdre un sommet sans face.');
  if(o.matieres!==undefined||o.affectation!==undefined)verifierMatieres(o,false,true);

  function partie(conserver,retirer){
    const {selection,correspondance,...base}=editerFaces(source,retirer,'supprimer');
    if(source.attributs)base.attributs=propagerAttributs(source,base,correspondance);
    if(source.epingles){
      const epingles=Uint8Array.from({length:base.faces.length},(_,i)=>
        source.epingles[3*conserver[Math.floor(i/3)]+i%3]);
      if(epingles.includes(1))base.epingles=epingles;
    }

    const objet={...o,base};
    if(o.matieres){
      const affectation=Uint8Array.from(conserver,t=>o.affectation[t]);
      const utilises=new Set(affectation),rang=[0],matieres=[];
      o.matieres.forEach((m,i)=>{if(utilises.has(i+1))rang[i+1]=matieres.push(m)});
      if(matieres.length){
        objet.matieres=matieres;
        objet.affectation=affectation.map(i=>rang[i]);
      }else{
        delete objet.matieres;
        delete objet.affectation;
      }
    }
    return objet;
  }

  const reste=partie(gardees,choisies),extrait=partie(choisies,gardees);
  const sommetsPartages=(reste.base.pos.length+extrait.base.pos.length-source.pos.length)/3;
  return {reste,extrait,rapport:{faces:choisies.length,restantes:gardees.length,sommetsPartages}};
}
