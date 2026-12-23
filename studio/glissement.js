// Glissement d'arêtes le long des arêtes voisines des quads reconstruits. Topologie inchangée. Sans DOM.

// Sens : chaque chaîne est orientée par le premier coin de sa plus petite arête ; un facteur positif glisse vers la face
// de ce coin (à gauche de la chaîne), un facteur négatif vers la face opposée.
function railsGlissement(ctx,indices,facteur){
  if(!Array.isArray(indices)||!indices.length)throw Error('Aucune arête à glisser.');
  const {faces,aretes,premier}=ctx;
  for(const i of indices)verifierAreteBoucles(ctx,i);
  const selection=[...new Set(indices)].sort((a,b)=>a-b),autour=new Map();
  for(const e of selection)for(const v of [aretes[2*e],aretes[2*e+1]]){
    const l=autour.get(v)||[];
    l.push(e);autour.set(v,l);
    if(l.length>2)throw Error('Glissement ambigu : la sélection se ramifie au sommet '+v+'.');
  }

  const rails=[],vues=new Set();
  for(const e0 of selection){
    if(vues.has(e0))continue;
    // La sélection est triée : e0 est la plus petite arête de sa chaîne, orientée a→b par son premier coin.
    const c=premier[e0],a=faces[c],b=faces[suivantUV(c)],entree=new Map([[b,e0]]),sortie=new Map([[a,e0]]);
    vues.add(e0);
    for(const [depart,ici,la] of [[b,sortie,entree],[a,entree,sortie]])for(let v=depart,e=e0;;){
      const s=autour.get(v).find(x=>x!==e);
      if(s===undefined||vues.has(s))break;
      vues.add(s);ici.set(v,s);
      v=aretes[2*s]+aretes[2*s+1]-v;la.set(v,s);e=s;
    }
    for(const v of new Set([...sortie.keys(),...entree.keys()])){
      // Du rayon A au rayon B dans le sens de rotation de l'éventail : le côté voulu de la chaîne.
      const [A,B]=facteur>0?[sortie.get(v),entree.get(v)]:[entree.get(v),sortie.get(v)];
      const {rayons,ferme}=eventailBoucles(ctx,v,A??B),n=rayons.length,rang=e=>rayons.findIndex(r=>r.e===e);
      let i=-1,j=-1;
      if(A!==undefined){const s=rang(A);if(rayons[s]?.d===2)i=ferme?(s+1)%n:s+1}
      if(B!==undefined){const s=rang(B);if(rayons[s]?.g===2)j=ferme?(s+n-1)%n:s-1}
      if((A!==undefined&&i<0)||(B!==undefined&&j<0))throw Error('Pas de quad de ce côté au sommet '+v+'.');
      if(A!==undefined&&B!==undefined&&i!==j)throw Error('Glissement ambigu au sommet '+v+' : une seule arête voisine attendue de ce côté.');
      const w=rayons[i<0?j:i].w;
      if(autour.has(w))throw Error('Glissement ambigu : le sommet '+v+' glisserait vers un sommet sélectionné.');
      rails.push([v,w]);
    }
  }
  rails.sort((p,q)=>p[0]-q[0]);
  return {selection,rails};
}

function glisserAretes(base,indices,facteur){
  if(!Number.isFinite(facteur)||facteur===0||Math.abs(facteur)>=1)
    throw Error('Facteur de glissement invalide : strictement entre -1 et 1, zéro exclu.');
  const ctx=quadsBoucles(base),{faces,pos,oppose,normales}=ctx,{uv}=base;
  if(uv&&uv.length!==2*faces.length)throw Error('UV invalides : deux valeurs par coin.');
  const {selection,rails}=railsGlissement(ctx,indices,facteur),t=Math.abs(facteur);
  const points=Float64Array.from(pos),cible=new Map(rails);
  for(const [v,w] of rails)for(let k=0;k<3;k++)points[3*v+k]=pos[3*v+k]+(pos[3*w+k]-pos[3*v+k])*t;
  for(let i=0;i<faces.length;i+=3){
    if(!cible.has(faces[i])&&!cible.has(faces[i+1])&&!cible.has(faces[i+2]))continue;
    verifierTriangleElements(points,faces[i],faces[i+1],faces[i+2]);
    const p=3*faces[i],q=3*faces[i+1],r=3*faces[i+2];
    const u=[0,1,2].map(k=>points[q+k]-points[p+k]),m=[0,1,2].map(k=>points[r+k]-points[p+k]);
    if(!((u[1]*m[2]-u[2]*m[1])*normales[i]+(u[2]*m[0]-u[0]*m[2])*normales[i+1]+(u[0]*m[1]-u[1]*m[0])*normales[i+2]>0))
      throw Error('Glissement refusé : une face se retournerait.');
  }
  const resultat={...base,pos:points};
  if(!uv)return {base:resultat,selection,rails};

  resultat.uv=glisserCarte(base,oppose,cible,t);
  return {base:resultat,selection,rails};
}

function glisserCarte({faces,uv},oppose,cible,t){
  let travail=0;
  // UV par coin : chaque coin suit le rail tel que le voit son îlot, atteint en tournant autour du sommet sans franchir de discontinuité.
  const carte=Float32Array.from(uv),memes=(i,j)=>uv[2*i]===uv[2*j]&&uv[2*i+1]===uv[2*j+1];
  const versRail=(k,w)=>faces[suivantUV(k)]===w?suivantUV(k):faces[avantBoucles(k)]===w?avantBoucles(k):-1;
  const tourner=(k,w,direct)=>{
    for(let c=k,pas=1;pas<=faces.length;pas++){
      if(++travail>16e6)throw Error('Glissement UV trop complexe.');
      let o;
      if(direct){
        o=oppose[avantBoucles(c)];
        if(o<0||!memes(o,c)||!memes(suivantUV(o),avantBoucles(c)))return null;
      }else{
        o=oppose[c];
        if(o<0||!memes(suivantUV(o),c)||!memes(o,suivantUV(c)))return null;
        o=suivantUV(o);
      }
      if(o===k)return null;
      c=o;
      const x=versRail(c,w);
      if(x>=0)return {pas,de:c,vers:x};
    }
    return null;
  };
  for(let k=0;k<faces.length;k++){
    const w=cible.get(faces[k]);
    if(w===undefined)continue;
    let de=k,vers=versRail(k,w);
    if(vers<0){
      const g=tourner(k,w,true),d=tourner(k,w,false),r=g&&d?(d.pas<g.pas?d:g):g||d;
      // shortcut: refus quand la sélection est elle-même une frontière d'îlot UV, extrapoler la carte de la face si ce cas devient utile.
      if(!r)throw Error('UV discontinus le long de la sélection au sommet '+faces[k]+'.');
      de=r.de;vers=r.vers;
    }
    for(let i=0;i<2;i++)carte[2*k+i]=uv[2*k+i]+(uv[2*vers+i]-uv[2*de+i])*t;
  }
  return carte;
}
