// Édition par éléments : arêtes et sommets d'une base, déplacés en mm dans le repère local. Sans DOM.

// Arêtes uniques (paires min,max) dans l'ordre du premier coin, et arête de chaque coin vers le suivant.
function topologieElements({faces,pos}){
  const vues=new Map(),aretes=[],coins=new Uint32Array(faces.length);
  for(let i=0;i<faces.length;i++){
    const cle=areteUV(faces,i);
    let n=vues.get(cle);
    if(n===undefined){
      vues.set(cle,n=vues.size);
      const a=faces[i],b=faces[suivantUV(i)];
      aretes.push(Math.min(a,b),Math.max(a,b));
    }
    coins[i]=n;
  }
  return {aretes:new Uint32Array(aretes),coins,nombre:pos.length/3};
}

// Un voisin par coin orienté. Une arête de bord vaut -1, une jonction ambiguë -2.
function voisinageAretes({faces,pos},topo){
  const plat=new Uint8Array(topo.aretes.length/2),premier=new Int32Array(plat.length).fill(-1);
  const oppose=new Int32Array(faces.length).fill(-1),normales=new Float64Array(faces.length);
  for(let i=0;i<faces.length;i+=3){
    const a=3*faces[i],b=3*faces[i+1],c=3*faces[i+2];
    const u=pos[b]-pos[a],v=pos[b+1]-pos[a+1],w=pos[b+2]-pos[a+2];
    const p=pos[c]-pos[a],q=pos[c+1]-pos[a+1],r=pos[c+2]-pos[a+2];
    const x=v*r-w*q,y=w*p-u*r,z=u*q-v*p,l=Math.hypot(x,y,z);
    if(!l)throw Error('Triangle aplati.');
    normales[i]=x/l;normales[i+1]=y/l;normales[i+2]=z/l;
    for(let k=i;k<i+3;k++){
      const e=topo.coins[k],j=premier[e];
      if(j<0){premier[e]=k;continue}
      if(oppose[j]!==-1||faces[j]===faces[k]){
        if(oppose[j]>=0)oppose[oppose[j]]=-2;
        oppose[k]=oppose[j]=-2;plat[e]=0;continue;
      }
      oppose[k]=j;oppose[j]=k;
      const h=j-j%3;
      plat[e]=Math.hypot(normales[h]-x/l,normales[h+1]-y/l,normales[h+2]-z/l)<1e-7;
    }
  }
  return {oppose,plat,normales,premier};
}

function sommetsElements({aretes,nombre},mode,selection){
  if(mode!=='aretes'&&mode!=='sommets')throw Error('Mode d’éléments inconnu.');
  const n=mode==='aretes'?aretes.length/2:nombre;
  if(!Array.isArray(selection)||!selection.every(i=>Number.isInteger(i)&&i>=0&&i<n))
    throw Error('Élément inconnu.');
  const ids=new Set();
  for(const i of selection){
    if(mode==='sommets')ids.add(i);
    else ids.add(aretes[2*i]).add(aretes[2*i+1]);
  }
  return [...ids];
}

function verifierSommetsElements(sommets,n){
  if(!Array.isArray(sommets))throw Error('Sommet inconnu.');
  for(const i of sommets)if(!Number.isInteger(i)||i<0||i>=n)throw Error('Sommet inconnu.');
}

function verifierTriangleElements(pos,a,b,c){
  a*=3;b*=3;c*=3;
  const u=[pos[b]-pos[a],pos[b+1]-pos[a+1],pos[b+2]-pos[a+2]],v=[pos[c]-pos[a],pos[c+1]-pos[a+1],pos[c+2]-pos[a+2]];
  const aire=Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]);
  // Seuil relatif : sinus de l'angle au premier coin, indépendant de la taille du triangle.
  if(!(aire>1e-9*Math.hypot(...u)*Math.hypot(...v)))throw Error('Triangle aplati.');
}

function translaterPositions(avant,choisis,delta){
  if(!Array.isArray(delta)||delta.length!==3||!delta.every(Number.isFinite))throw Error('Déplacement invalide.');
  const pos=Float64Array.from(avant);
  for(const i of choisis)for(let k=0;k<3;k++)
    if(!(Math.abs(pos[3*i+k]+=delta[k])<=1e6))throw Error('Sommet trop éloigné.');
  return pos;
}

function translaterElements(base,sommets,delta){
  verifierSommetsElements(sommets,base.pos.length/3);
  const f=base.faces,choisis=new Set(sommets),pos=translaterPositions(base.pos,choisis,delta);
  for(let i=0;i<f.length;i+=3){
    if(!choisis.has(f[i])&&!choisis.has(f[i+1])&&!choisis.has(f[i+2]))continue;
    verifierTriangleElements(pos,f[i],f[i+1],f[i+2]);
  }
  return {...base,pos};
}

function representantsSoudure(pos,ids,distance,indices){
  const grille=new Map();
  let change=false;
  const cellules=x=>{
    const c=Math.floor(x/(2*distance));
    // Quand le quotient déborde, l'écart entre deux coordonnées représentables dépasse le seuil.
    return Number.isFinite(c)?[c,c-1,c+1]:[x+'!'];
  };
  for(const i of ids){
    const x=pos[3*i],y=pos[3*i+1],z=pos[3*i+2];
    let rep=i;
    if(distance===0){
      const cle=[x,y,z].join(',');
      if(grille.has(cle))rep=grille.get(cle);
      else grille.set(cle,i);
    }else{
      // Seuls les représentants entrent dans la grille, donc chacun y est séparé des autres par le seuil.
      const a=cellules(x),b=cellules(y),c=cellules(z);
      for(const ca of a)for(const cb of b)for(const cc of c){
        const caseGrille=grille.get([ca,cb,cc].join(','));
        if(!caseGrille)continue;
        for(const j of caseGrille)if(j<rep){
          const dx=x-pos[3*j],dy=y-pos[3*j+1],dz=z-pos[3*j+2];
          const proche=distance<2**-1022?Math.hypot(dx/distance,dy/distance,dz/distance)<=1:Math.hypot(dx,dy,dz)<=distance;
          if(proche)rep=j;
        }
      }
      if(rep===i){
        const cle=[a[0],b[0],c[0]].join(',');
        if(!grille.has(cle))grille.set(cle,[]);
        grille.get(cle).push(i);
      }
    }
    indices[i]=rep;
    if(rep!==i)change=true;
  }
  return change;
}

function souderElements(base,sommets,soudure,distance){
  if(soudure!=='centre'&&soudure!=='distance')throw Error('Mode de soudure inconnu.');
  if(soudure==='centre'?distance!==undefined:!Number.isFinite(distance)||distance<0||distance>1e6)
    throw Error('Distance de soudure invalide.');
  const {pos,faces,uv,coutures}=base,n=pos.length/3;
  verifierSommetsElements(sommets,n);
  const ids=[...new Set(sommets)].sort((a,b)=>a-b);
  if(ids.length<2)throw Error('Choisir au moins deux sommets distincts.');

  const indices=Uint32Array.from({length:n},(_,i)=>i),centre=soudure==='centre'?ids[0]:-1;
  let positions=pos;
  if(centre>=0){
    positions=Float64Array.from(pos);
    for(let k=0;k<3;k++)positions[3*centre+k]=ids.reduce((s,i)=>s+pos[3*i+k],0)/ids.length;
    for(const i of ids)indices[i]=centre;
  }else if(!representantsSoudure(pos,ids,distance,indices))throw Error('Aucun sommet à souder à cette distance.');

  const remap=faces.map(i=>indices[i]),triangles=new Set(),coins=[],marques=new Set(),affectees=new Set();
  const attaches=new Uint8Array(n),gardes=new Uint8Array(n);
  for(let i=0;i<faces.length;i+=3){
    const a=remap[i],b=remap[i+1],c=remap[i+2],supprime=a===b||b===c||c===a;
    for(let j=i;j<i+3;j++){
      attaches[faces[j]]=1;
      const k=suivantUV(j),v=remap[j],w=remap[k];
      if(v===w)continue;
      const cle=areteUV(remap,j);
      if(coutures?.[j])marques.add(cle);
      if(supprime||v!==faces[j]||w!==faces[k]||v===centre||w===centre)affectees.add(cle);
    }
    if(supprime)continue;
    const cle=[a,b,c].sort((x,y)=>x-y).join(',');
    if(triangles.has(cle))throw Error('Triangles en double.');
    triangles.add(cle);
    verifierTriangleElements(positions,a,b,c);
    gardes[a]=gardes[b]=gardes[c]=1;
    coins.push(i,i+1,i+2);
  }
  if(!coins.length)throw Error('La soudure viderait le maillage.');

  const sens=new Map();
  for(const i of coins){
    const cle=areteUV(remap,i);
    if(!affectees.has(cle))continue;
    const direction=remap[i]<remap[suivantUV(i)]?1:-1;
    if(!sens.has(cle))sens.set(cle,direction);
    else if(sens.get(cle)===-direction)sens.set(cle,0);
    else throw Error('Arête non-manifold ou mal orientée.');
  }

  const compactes=[];
  for(let i=0;i<n;i++)if(gardes[i]||(!attaches[i]&&indices[i]===i)){
    indices[i]=compactes.length/3;
    compactes.push(positions[3*i],positions[3*i+1],positions[3*i+2]);
  }
  const resultat={pos:Float64Array.from(compactes),faces:Uint32Array.from(coins,i=>indices[remap[i]])};
  if(uv){
    resultat.uv=new Float32Array(2*coins.length);
    for(let j=0;j<coins.length;j++){
      resultat.uv[2*j]=uv[2*coins[j]];
      resultat.uv[2*j+1]=uv[2*coins[j]+1];
    }
    resultat.coutures=Uint8Array.from(coins,i=>+marques.has(areteUV(remap,i)));
  }
  return resultat;
}

function repereElements(scene,t,cache){
  const ids=new Map(scene.objets.map(o=>[o.id,o]));
  const attaches=cache??(scene.objets.some(o=>o.attache)?new Map():null);
  if(attaches&&!cache)evaluerScene(scene,t,0,attaches);
  const poses=!attaches&&scene.objets.some(o=>o.pilotes!==undefined)?compilerPilotes(scene.objets)(t):null;
  if(!ids.has(scene.actif))throw Error('Aucun objet actif.');
  // Origine puis les trois axes locaux, posés en monde comme dans evaluerScene.
  let m={pos:new Float64Array([0,0,0,1,0,0,0,1,0,0,0,1]),norm:new Float32Array(0)},niveaux=0;
  for(let o=ids.get(scene.actif);o;o=ids.get(o.parent)){
    if(++niveaux>17)throw Error('Parenté cyclique.');
    const tr=attaches?.get(o.id).pose??poses?.get(o.id)??poseScene(o,t);
    m=transformer({...m,mid:[0,0,0]},{scale:1,rot:tr.r.map(v=>v*Math.PI/180),pos:tr.p},tr.s);
  }
  return m.pos;
}

function axesElements(scene,t){
  const p=repereElements(scene,t);
  return [3,6,9].map(k=>[0,1,2].map(j=>p[k+j]-p[j]));
}

// Glissement écran (pixels internes de la caméra, y vers le bas) vers un déplacement local de scene.actif.
function deltaElements(scene,t,cam,dx,dy,axe,M=axesElements(scene,t)){
  if(![t,dx,dy].every(Number.isFinite)||!(cam?.unit>0))throw Error('Glissement ou caméra invalide.');
  if(!['','x','y','z'].includes(axe))throw Error('Axe inconnu.');
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const vect=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  let local=[0,0,0];
  if(axe){
    const k='xyz'.indexOf(axe),e=[cam.unit*dot(cam.droite,M[k]),-cam.unit*dot(cam.haut,M[k])];
    const n2=e[0]*e[0]+e[1]*e[1],plein=cam.unit*Math.hypot(...M[k]);
    // Sous 1 % de sa longueur à l'écran, l'axe amplifierait le glissement plus de cent fois.
    if(!(n2>1e-4*plein*plein))throw Error('Axe vu de bout : tourner la vue pour le déplacer.');
    local[k]=(dx*e[0]+dy*e[1])/n2;
  }else{
    const w=[0,1,2].map(j=>(dx*cam.droite[j]-dy*cam.haut[j])/cam.unit),det=dot(M[0],vect(M[1],M[2]));
    if(!(Math.abs(det)>1e-12*M.reduce((p,c)=>p*Math.hypot(...c),1)))throw Error('Matrice singulière : déplacement impossible.');
    local=[dot(w,vect(M[1],M[2]))/det,dot(w,vect(M[2],M[0]))/det,dot(w,vect(M[0],M[1]))/det];
  }
  if(!local.every(Number.isFinite))throw Error('Déplacement non fini.');
  return local;
}
