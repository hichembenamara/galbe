// Boucles et anneaux d'arêtes, coupe d'un anneau de quads sur un maillage triangulé. Sans DOM.

// Retrouve les quads : la diagonale d'un triangle est sa seule arête plate, ou la plus longue de ses arêtes plates.
function quadsBoucles(base){
  const {faces,pos}=base;
  if(faces.length/3>200000||pos.length/3>300000)throw Error('Maillage trop lourd : 200000 triangles et 300000 sommets au plus.');
  const topo=topologieElements(base),{oppose,plat,premier,normales}=voisinageAretes(base,topo);
  const choix=new Int32Array(faces.length/3).fill(-1),quad=new Int32Array(choix.length).fill(-1);
  for(let t=0;t<choix.length;t++){
    let meilleur=-1,l=0,second=0;
    for(let c=3*t;c<3*t+3;c++){
      if(oppose[c]<0||!plat[topo.coins[c]])continue;
      const a=3*faces[c],b=3*faces[suivantUV(c)],m=(pos[a]-pos[b])**2+(pos[a+1]-pos[b+1])**2+(pos[a+2]-pos[b+2])**2;
      if(m>l){second=l;l=m;meilleur=c}else if(m>second)second=m;
    }
    // Deux arêtes plates de même longueur (éventail d'un pôle) : pas de diagonale, donc pas de quad.
    if(meilleur>=0&&l>second*(1+1e-9))choix[t]=meilleur;
  }
  for(let t=0;t<choix.length;t++){
    const c=choix[t];
    if(c>=0&&choix[Math.floor(oppose[c]/3)]===oppose[c])quad[t]=c;
  }
  return {...topo,faces,pos,oppose,premier,normales,quad};
}

const avantBoucles=i=>i%3?i-1:i+2;

function verifierAreteBoucles(ctx,indice){
  if(!Number.isInteger(indice)||indice<0||indice>=ctx.aretes.length/2)throw Error('Arête inconnue.');
  const c=ctx.premier[indice];
  if(ctx.oppose[c]===-2)throw Error('Arête non-manifold ou mal orientée.');
  if(ctx.quad[Math.floor(c/3)]===c)throw Error('Arête diagonale d’un quad : choisir un côté.');
  return c;
}

// Du coin c d'un triangle, le coin de l'arête opposée dans son quad, ou -1 si la face n'est pas un quad.
function opposeBoucles({quad,oppose},c){
  const d=quad[Math.floor(c/3)];
  if(d<0)return -1;
  return c===suivantUV(d)?suivantUV(oppose[d]):avantBoucles(oppose[d]);
}

// Étapes [coin d'entrée, coin de sortie] depuis chaque côté de l'arête germe.
function anneauBoucles(ctx,indice){
  const c0=verifierAreteBoucles(ctx,indice),cotes=[],faces=new Set();
  let ferme=false,bute=false,recoupe=false;
  for(let c of [c0,ctx.oppose[c0]]){
    const etapes=[];
    cotes.push(etapes);
    while(c>=0&&!ferme){
      const x=opposeBoucles(ctx,c);
      if(x<0){bute=true;break}
      const t=Math.min(c,x)-Math.min(c,x)%3;
      if(faces.has(t))recoupe=true;
      faces.add(t);etapes.push([c,x]);
      if(ctx.coins[x]===indice)ferme=true;
      else if((c=ctx.oppose[x])===-2)throw Error('Arête non-manifold ou mal orientée.');
      if(etapes.length>ctx.faces.length)throw Error('Anneau incohérent.');
    }
  }
  return {cotes,ferme,bute,recoupe};
}

// Arêtes vraies autour de v dans l'ordre de rotation, avec la nature des faces de part et d'autre : 0 vide, 1 triangle, 2 quad.
function eventailBoucles(ctx,v,e){
  const {faces,oppose,coins,quad}=ctx,max=faces.length/3;
  const voisin=c=>{if(oppose[c]===-2)throw Error('Arête non-manifold ou mal orientée.');return oppose[c]};
  let c=ctx.premier[e],ferme=false;
  if(faces[c]!==v)c=suivantUV(c);
  const depart=c;
  for(let n=0;;n++){
    const o=voisin(c);
    if(o<0)break;
    c=suivantUV(o);
    if(c===depart){ferme=true;break}
    if(n>max)throw Error('Sommet incohérent.');
  }
  const tours=[c];
  for(;;){
    const o=voisin(avantBoucles(c));
    if(o<0||o===tours[0])break;
    if(tours.length>max)throw Error('Sommet incohérent.');
    tours.push(c=o);
  }
  const nature=i=>i<0||i>=tours.length?0:quad[Math.floor(tours[i]/3)]>=0?2:1,k=tours.length,rayons=[];
  for(let i=0;i<k;i++){
    const t=tours[i],o=oppose[t];
    if(quad[Math.floor(t/3)]===t||(o>=0&&quad[Math.floor(o/3)]===o))continue;
    rayons.push({e:coins[t],g:nature(ferme?(i+k-1)%k:i-1),d:nature(i),w:faces[suivantUV(t)]});
  }
  if(!ferme){
    const t=avantBoucles(tours[k-1]);
    rayons.push({e:coins[t],g:nature(k-1),d:0,w:faces[t]});
  }
  return {rayons,ferme};
}

// Arête qui prolonge e au sommet v, ou -1 quand rien n'est évident.
function suiteBoucles(ctx,v,e){
  const {rayons,ferme}=eventailBoucles(ctx,v,e),s=rayons.findIndex(r=>r.e===e),moi=rayons[s],{pos}=ctx;
  let candidats;
  // Sur un bord libre, la nature de la face voisine peut changer en cours de route.
  if(!moi.g||!moi.d)candidats=rayons.filter(r=>r!==moi&&(!r.g||!r.d));
  else if(moi.g!==moi.d)candidats=rayons.filter(r=>r!==moi&&r.g===moi.d&&r.d===moi.g);
  else if(ferme&&rayons.length===4&&rayons.every(r=>r.g===2&&r.d===2))return rayons[(s+2)%4].e;
  else{
    // Ligne droite : une seule arête à moins d'environ un degré du prolongement.
    const dir=w=>[0,1,2].map(i=>pos[3*w+i]-pos[3*v+i]),u=dir(moi.w),lu=Math.hypot(...u);
    candidats=rayons.filter(r=>{
      const d=dir(r.w);
      return r!==moi&&(u[0]*d[0]+u[1]*d[1]+u[2]*d[2])<-.9998*lu*Math.hypot(...d);
    });
  }
  return candidats.length===1?candidats[0].e:-1;
}

function selectionBoucle(base,indice,type){
  if(type!=='boucle'&&type!=='anneau')throw Error('Type de sélection inconnu.');
  const ctx=quadsBoucles(base),vus=new Set([indice]);
  if(type==='anneau'){
    for(const etapes of anneauBoucles(ctx,indice).cotes)for(const [,x] of etapes)vus.add(ctx.coins[x]);
  }else{
    verifierAreteBoucles(ctx,indice);
    for(let v of [ctx.aretes[2*indice],ctx.aretes[2*indice+1]])for(let e=indice;;){
      e=suiteBoucles(ctx,v,e);
      if(e<0||vus.has(e))break;
      vus.add(e);
      v=ctx.aretes[2*e]===v?ctx.aretes[2*e+1]:ctx.aretes[2*e];
    }
  }
  return [...vus].sort((a,b)=>a-b);
}

function couperBoucle(base,indice,nombre=1,position=.5){
  if(!Number.isInteger(nombre)||nombre<1||nombre>8)throw Error('Entre 1 et 8 coupes.');
  if(!Number.isFinite(position)||position<=0||position>=1)throw Error('Position de coupe invalide : strictement entre 0 et 1.');
  if(nombre>1&&position!==.5)throw Error('Plusieurs coupes sont uniformes : la position doit rester 0,5.');
  const ctx=quadsBoucles(base),{faces,pos,coins,aretes,oppose,quad,normales}=ctx,{uv,coutures}=base;
  const {cotes,bute,recoupe}=anneauBoucles(ctx,indice);
  if(bute)throw Error('L’anneau bute sur une face qui n’est pas un quad.');
  if(recoupe)throw Error('L’anneau se recoupe.');
  const etapes=cotes.flat();
  if(!etapes.length)throw Error('Aucun quad à couper.');

  // Chaque arête de l'anneau reçoit ses sommets, comptés depuis son extrémité « origine » propagée de quad en quad.
  const n0=pos.length/3,rangs=new Map([[indice,0]]),origines=new Map([[indice,aretes[2*indice]]]);
  for(const [c,x] of etapes){
    const e=coins[x],o=origines.get(coins[c])===faces[c]?faces[suivantUV(x)]:faces[x];
    if(!origines.has(e)){origines.set(e,o);rangs.set(e,rangs.size)}
    else if(origines.get(e)!==o)throw Error('Anneau retourné sur lui-même.');
  }
  if(faces.length/3+2*nombre*etapes.length>200000||n0+nombre*rangs.size>300000)
    throw Error('Maillage trop lourd : 200000 triangles et 300000 sommets au plus.');
  const fraction=j=>nombre===1?position:(j+1)/(nombre+1);
  const points=new Float64Array(pos.length+3*nombre*rangs.size);
  points.set(pos);
  for(const [e,r] of rangs){
    const o=origines.get(e),f=aretes[2*e]+aretes[2*e+1]-o;
    for(let j=0;j<nombre;j++)for(let k=0;k<3;k++)
      points[3*(n0+r*nombre+j)+k]=pos[3*o+k]+(pos[3*f+k]-pos[3*o+k])*fraction(j);
  }

  const morceaux=new Map(),retires=new Set();
  for(const [c,x] of etapes){
    const d=quad[Math.floor(c/3)],d2=oppose[d],t=Math.min(d,d2)-Math.min(d,d2)%3;
    // Coin de l'arête qui précède k dans le tour du quad : Q→R avant la sortie, S→P avant l'entrée.
    const precedent=k=>suivantUV(k)===d||suivantUV(k)===d2?avantBoucles(k):avantBoucles(oppose[avantBoucles(k)]);
    const cote=precedent(x),retour=precedent(c);
    if(uv){
      // Les UV sont interpolés le long des deux arêtes coupées : une diagonale qui les sépare rendrait le résultat arbitraire.
      const memes=(i,j)=>uv[2*i]===uv[2*j]&&uv[2*i+1]===uv[2*j+1];
      if(coutures?.[d]||coutures?.[d2]||!memes(d,suivantUV(d2))||!memes(suivantUV(d),d2))
        throw Error('UV discontinus sur la diagonale d’un quad.');
    }
    const direct=origines.get(coins[c])===faces[c];
    // i de 0 (P ou S) à nombre+1 (Q ou R) : sommet et paramètre le long de P→Q, identiques le long de S→R.
    const param=i=>i===0?0:i>nombre?1:direct?fraction(i-1):1-fraction(nombre-i);
    const sommet=(e,debut,fin,i)=>i===0?debut:i>nombre?fin:n0+rangs.get(e)*nombre+(direct?i-1:nombre-i);
    const X=i=>sommet(coins[c],faces[c],faces[suivantUV(c)],i),Y=i=>sommet(coins[x],faces[suivantUV(x)],faces[x],i);
    const melange=(a,b,s,k)=>uv[2*a+k]+(uv[2*b+k]-uv[2*a+k])*s;
    const uvX=i=>[melange(c,suivantUV(c),param(i),0),melange(c,suivantUV(c),param(i),1)];
    const uvY=i=>[melange(suivantUV(x),x,param(i),0),melange(suivantUV(x),x,param(i),1)];
    // La diagonale garde son sens : P–R si elle part de P, sinon Q–S.
    const versR=faces[c]===faces[d]||faces[c]===faces[d2];
    const sortie={f:[],uv:[],coutures:[]},nx=normales[t],ny=normales[t+1],nz=normales[t+2];
    const triangle=(coinsT,marques)=>{
      const [a,b,cc]=coinsT.map(p=>p[0]);
      verifierTriangleElements(points,a,b,cc);
      const u=[0,1,2].map(k=>points[3*b+k]-points[3*a+k]),w=[0,1,2].map(k=>points[3*cc+k]-points[3*a+k]);
      if(!((u[1]*w[2]-u[2]*w[1])*nx+(u[2]*w[0]-u[0]*w[2])*ny+(u[0]*w[1]-u[1]*w[0])*nz>0))throw Error('Quad non convexe.');
      sortie.f.push(a,b,cc);
      if(uv)for(const p of coinsT)sortie.uv.push(...p[1]());
      sortie.coutures.push(...marques);
    };
    const m=i=>coutures?.[i]?1:0;
    for(let j=0;j<=nombre;j++){
      const x0=[X(j),()=>uvX(j)],x1=[X(j+1),()=>uvX(j+1)],y0=[Y(j),()=>uvY(j)],y1=[Y(j+1),()=>uvY(j+1)];
      const fin=j===nombre?m(cote):0,debut=j===0?m(retour):0;
      if(versR){triangle([x0,x1,y1],[m(c),fin,0]);triangle([x0,y1,y0],[0,m(x),debut])}
      else{triangle([x0,x1,y0],[m(c),0,debut]);triangle([x1,y1,y0],[fin,m(x),0])}
    }
    morceaux.set(t,sortie);retires.add(Math.max(d,d2)-Math.max(d,d2)%3);
  }

  const f=[],u=[],s=[];
  for(let t=0;t<faces.length;t+=3){
    if(retires.has(t))continue;
    const morceau=morceaux.get(t);
    if(morceau){
      for(const i of morceau.f)f.push(i);
      for(const i of morceau.uv)u.push(i);
      for(const i of morceau.coutures)s.push(i);
    }else for(let i=t;i<t+3;i++){
      f.push(faces[i]);
      if(uv)u.push(uv[2*i],uv[2*i+1]);
      s.push(coutures?.[i]?1:0);
    }
  }
  const resultat={...base,pos:points,faces:Uint32Array.from(f)};
  if(uv)resultat.uv=Float32Array.from(u);
  if(coutures){
    resultat.coutures=Uint8Array.from(s);
    verifierCoutures(resultat);
  }
  // Arête de coupe : deux sommets neufs de même rang de coupe.
  const neuves=topologieElements(resultat).aretes,selection=[];
  for(let e=0;e<neuves.length/2;e++){
    const a=neuves[2*e],b=neuves[2*e+1];
    if(a>=n0&&(a-n0)%nombre===(b-n0)%nombre)selection.push(e);
  }
  return {base:resultat,selection};
}
