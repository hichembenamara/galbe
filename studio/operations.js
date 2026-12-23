// Édition de faces sur le maillage partagé, en mm. Rien n'est muté : positions, faces et
// sélection sont rendues neuves. Le voisinage suit les indices de sommets partagés.
function editerFaces(mesh, selection, operation, valeur) {
  // instanceof échoue d'un contexte à l'autre, l'étiquette non.
  const type=x=>Object.prototype.toString.call(x).slice(8,-1);
  if(!mesh || type(mesh.pos)!=='Float64Array' || type(mesh.faces)!=='Uint32Array')
    throw Error('Maillage attendu : pos en Float64Array et faces en Uint32Array.');
  const V=mesh.pos.length/3, T=mesh.faces.length/3;
  if(!Number.isInteger(V) || !Number.isInteger(T)) throw Error('Les positions et les indices de faces vont par trois.');
  const trop=(t,v)=>{ if(t>200000 || v>300000) throw Error('Maillage trop lourd : 200000 triangles et 300000 sommets au plus.'); };
  trop(T,V);
  if(!Array.isArray(selection)) throw Error('La sélection doit être un tableau d’indices de triangles.');
  if(!['etendre','reduire','liees','coplanaires','extruder','supprimer','inverser'].includes(operation))
    throw Error('Opération inconnue.');
  let pos=mesh.pos.slice(), faces=mesh.faces.slice();
  let uv=mesh.uv?.slice(), coutures=mesh.coutures?.slice();
  const transfert=mesh.attributs!==undefined && ['extruder','supprimer','inverser'].includes(operation);
  const indices=n=>{
    const sources=new Int32Array(n);
    for(let i=0;i<n;i++) sources[i]=i;
    return sources;
  };
  let sommets, coins;
  for(let i=0;i<pos.length;i++) if(!Number.isFinite(pos[i])) throw Error('Une position n’est pas un nombre fini.');
  for(let i=0;i<faces.length;i++) if(faces[i]>=V) throw Error('Une face désigne un sommet absent.');
  let choisi=new Uint8Array(T), nombre=0;
  for(const t of selection){
    if(!Number.isInteger(t) || t<0 || t>=T) throw Error('La sélection désigne un triangle absent.');
    nombre+=!choisi[t]; choisi[t]=1;
  }
  // Produit vectoriel des deux côtés de la face t : sa normale, de longueur double de son aire.
  const croix=t=>{
    const a=3*faces[3*t], b=3*faces[3*t+1], c=3*faces[3*t+2];
    const x=pos[b]-pos[a], y=pos[b+1]-pos[a+1], z=pos[b+2]-pos[a+2];
    const u=pos[c]-pos[a], v=pos[c+1]-pos[a+1], w=pos[c+2]-pos[a+2];
    return [y*w-z*v, z*u-x*w, x*v-y*u];
  };

  if(operation==='etendre' || operation==='reduire'){
    // Une couronne : les faces qui touchent la sélection par un sommet. Réduire est l'opération duale.
    const etat=operation==='etendre' ? 1 : 0, touche=new Uint8Array(V);
    for(let i=0;i<faces.length;i++) if(choisi[i/3|0]===etat) touche[faces[i]]=1;
    for(let t=0;t<T;t++) if(touche[faces[3*t]] || touche[faces[3*t+1]] || touche[faces[3*t+2]]) choisi[t]=etat;
  }

  if(operation==='liees'){
    const chef=new Int32Array(V);
    for(let v=0;v<V;v++) chef[v]=v;
    const racine=v=>{ while(chef[v]!==v) v=chef[v]=chef[chef[v]]; return v; };
    for(let i=0;i<faces.length;i+=3){
      const a=racine(faces[i]);
      chef[racine(faces[i+1])]=a; chef[racine(faces[i+2])]=a;
    }
    const pris=new Uint8Array(V);
    for(let t=0;t<T;t++) if(choisi[t]) pris[racine(faces[3*t])]=1;
    for(let t=0;t<T;t++) if(pris[racine(faces[3*t])]) choisi[t]=1;
  }

  if(operation==='coplanaires'){
    if(typeof valeur!=='number' || !(valeur>=0 && valeur<=90)) throw Error('La tolérance va de 0 à 90 degrés.');
    // NaN pour une face sans aire : aucune comparaison ne la retient.
    const n=new Float64Array(3*T);
    for(let t=0;t<T;t++){
      const c=croix(t), len=Math.hypot(c[0],c[1],c[2]);
      for(let k=0;k<3;k++) n[3*t+k]=len>0 ? c[k]/len : NaN;
    }
    // Anneau des demi-arêtes de chaque arête, quel que soit le nombre de faces qui s'y rejoignent.
    const tete=new Map(), suiv=new Int32Array(3*T);
    for(let h=0;h<3*T;h++){
      const a=faces[h], b=faces[h-h%3+(h+1)%3], cle=a<b ? a*V+b : b*V+a, premier=tete.get(cle);
      if(premier===undefined){ tete.set(cle,h); suiv[h]=h; }
      else { suiv[h]=suiv[premier]; suiv[premier]=h; }
    }
    // Chaque graine s'étend par les arêtes tant que la normale reste proche de la sienne :
    // comparer de proche en proche ferait le tour d'un cylindre.
    const seuil=Math.cos(valeur*Math.PI/180)-1e-9, graine=choisi.slice(), vu=new Int32Array(T).fill(-1), pile=[];
    // shortcut: 5e7 pas au plus, à remplacer par une propagation groupée si de grandes sélections courbes échouent.
    let budget=5e7;
    for(let g=0;g<T;g++){
      if(!graine[g]) continue;
      const gx=n[3*g], gy=n[3*g+1], gz=n[3*g+2], d=vu[g];
      if(gx!==gx) continue;
      // Déjà atteinte par une graine de même normale : sa région est la même.
      if(d>=0 && n[3*d]*gx+n[3*d+1]*gy+n[3*d+2]*gz>=1-1e-12) continue;
      vu[g]=g; pile.push(g);
      while(pile.length){
        const t=pile.pop();
        for(let k=0;k<3;k++) for(let h=suiv[3*t+k];h!==3*t+k;h=suiv[h]){
          if(!budget--) throw Error('Sélection trop vaste pour cette tolérance : réduisez l’une ou l’autre.');
          const u=h/3|0;
          if(vu[u]===g || !(n[3*u]*gx+n[3*u+1]*gy+n[3*u+2]*gz>=seuil)) continue;
          vu[u]=g; choisi[u]=1; pile.push(u);
        }
      }
    }
  }

  if(operation==='extruder'){
    if(typeof valeur!=='number' || !(Math.abs(valeur)<=1e6)) throw Error('La distance d’extrusion est un nombre de mm, de −1e6 à 1e6.');
    if(valeur && nombre){
      let sx=0, sy=0, sz=0, aire=0;
      const compte=new Map();
      for(let t=0;t<T;t++){
        if(!choisi[t]) continue;
        const c=croix(t);
        sx+=c[0]; sy+=c[1]; sz+=c[2]; aire+=Math.hypot(c[0],c[1],c[2]);
        for(let k=0;k<3;k++){
          const cle=faces[3*t+k]*V+faces[3*t+(k+1)%3];
          compte.set(cle,(compte.get(cle)||0)+1);
        }
      }
      const len=Math.hypot(sx,sy,sz);
      if(!(len>1e-9*aire)) throw Error('Normale moyenne nulle : la région se referme sur elle-même ou n’a pas d’aire.');
      // Bord : arête orientée de la région sans son opposée dans la région.
      const bords=[];
      for(const [cle,c] of compte){
        const a=Math.floor(cle/V), b=cle%V;
        for(let m=c-(compte.get(b*V+a)||0);m>0;m--) bords.push(a,b);
      }
      // Un sommet reste en place s'il sert encore au reste du maillage ou à un mur ; la région en reçoit un double.
      const fixe=new Uint8Array(V), neuf=new Int32Array(V).fill(-1);
      for(let i=0;i<faces.length;i++) if(!choisi[i/3|0]) fixe[faces[i]]=1;
      for(const v of bords) fixe[v]=1;
      let total=V;
      for(let i=0;i<faces.length;i++) if(choisi[i/3|0] && neuf[faces[i]]<0) neuf[faces[i]]=fixe[faces[i]] ? total++ : faces[i];
      trop(T+bords.length,total);
      const d=[valeur*sx/len, valeur*sy/len, valeur*sz/len];
      const points=new Float64Array(3*total), sortie=new Uint32Array(3*T+3*bords.length);
      points.set(pos); sortie.set(faces);
      if(transfert){
        sommets=indices(total);
        coins=indices(sortie.length).fill(-1,faces.length);
      }
      if(uv){
        const u=new Float32Array(2*sortie.length), s=new Uint8Array(sortie.length);
        u.set(uv); s.set(coutures); uv=u; coutures=s;
      }
      for(let v=0;v<V;v++) if(neuf[v]>=0){
        if(transfert) sommets[neuf[v]]=v;
        for(let k=0;k<3;k++) points[3*neuf[v]+k]=pos[3*v+k]+d[k];
      }
      for(let i=0;i<faces.length;i++) if(choisi[i/3|0]) sortie[i]=neuf[faces[i]];
      // Murs appendus en fin de tableau : les indices de la sélection ne bougent pas.
      for(let i=0,o=3*T;i<bords.length;i+=2,o+=6){
        const a=bords[i], b=bords[i+1];
        sortie.set([a,b,neuf[b], a,neuf[b],neuf[a]],o);
        if(uv){
          // Chaque mur forme une île carrée, dont les deux triangles partagent la diagonale.
          uv.set([0,0,1,0,1,1, 0,0,1,1,0,1],2*o);
          coutures.set([1,1,0, 0,1,1],o);
        }
      }
      if(uv && bords.length){
        const cle=h=>{
          const a=sortie[h], b=sortie[h-h%3+(h+1)%3];
          return Math.min(a,b)*total+Math.max(a,b);
        };
        const marques=new Set();
        for(let h=3*T;h<sortie.length;h++) if(coutures[h]) marques.add(cle(h));
        for(let h=0;h<3*T;h++) if(marques.has(cle(h))) coutures[h]=1;
      }
      pos=points; faces=sortie;
    }
  }

  if(operation==='supprimer' && nombre){
    if(nombre===T) throw Error('Impossible de supprimer toutes les faces.');
    const neuf=new Int32Array(V).fill(-1), sortie=new Uint32Array(3*(T-nombre));
    for(let i=0;i<faces.length;i++) if(!choisi[i/3|0]) neuf[faces[i]]=0;
    let total=0;
    for(let v=0;v<V;v++) if(!neuf[v]) neuf[v]=total++;
    const points=new Float64Array(3*total);
    if(transfert){ sommets=new Int32Array(total); coins=new Int32Array(sortie.length); }
    for(let v=0;v<V;v++) if(neuf[v]>=0){
      if(transfert) sommets[neuf[v]]=v;
      for(let k=0;k<3;k++) points[3*neuf[v]+k]=pos[3*v+k];
    }
    for(let i=0,o=0;i<faces.length;i++) if(!choisi[i/3|0]){
      sortie[o]=neuf[faces[i]];
      if(transfert) coins[o]=i;
      if(uv){ uv[2*o]=uv[2*i]; uv[2*o+1]=uv[2*i+1]; coutures[o]=coutures[i]; }
      o++;
    }
    if(uv){ uv=uv.slice(0,2*sortie.length); coutures=coutures.slice(0,sortie.length); }
    pos=points; faces=sortie; choisi=new Uint8Array(0);
  }

  if(operation==='inverser'){
    if(transfert) coins=indices(faces.length);
    for(let t=0;t<T;t++) if(choisi[t]){
      const i=3*t;
      [faces[i+1],faces[i+2]]=[faces[i+2],faces[i+1]];
      if(transfert){ coins[i+1]=i+2; coins[i+2]=i+1; }
      if(uv){
        for(let j=2*i+2;j<=2*i+3;j++) [uv[j],uv[j+2]]=[uv[j+2],uv[j]];
        [coutures[i],coutures[i+2]]=[coutures[i+2],coutures[i]];
      }
    }
  }

  const reste=[];
  for(let t=0;t<choisi.length;t++) if(choisi[t]) reste.push(t);
  const resultat=uv ? {pos, faces, selection:reste, uv, coutures} : {pos, faces, selection:reste};
  if(transfert) resultat.correspondance={sommets:sommets??indices(V),coins:coins??indices(faces.length)};
  return resultat;
}
