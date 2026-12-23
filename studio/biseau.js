// Les diagonales d'une même surface restent dans le secteur de leur face.
function biseauterAretes(base,indices,largeur,segments=1){
  const {pos,faces:f,uv,coutures}=base;
  const refus=raison=>{throw Error('Biseau impossible — '+raison)};
  if(!Number.isFinite(largeur)||largeur<=0||largeur>1e6)refus('décalage positif en mm attendu.');
  if(!Number.isInteger(segments)||segments<1||segments>8)refus('de 1 à 8 segments attendus.');
  if(!Array.isArray(indices)||!indices.length)refus('choisir au moins une arête.');
  const topo=topologieElements(base),{coins,aretes}=topo;
  const choix=[...new Set(indices)];
  if(choix.some(e=>!Number.isInteger(e)||e<0||2*e>=aretes.length))refus('indice d’arête inconnu.');
  choix.sort((a,b)=>a-b);
  if(f.length+6*segments*choix.length>600000)refus('limite de 200 000 triangles.');
  const {oppose,plat,normales,premier}=voisinageAretes(base,topo);
  const actif=new Uint8Array(plat.length),incidents=new Map();
  for(const e of choix){
    if(oppose[premier[e]]<0)refus('l’arête '+e+' doit relier deux faces bien orientées.');
    if(plat[e])refus('arête '+e+' plane ou diagonale de triangulation.');
    actif[e]=1;
    for(const v of [aretes[2*e],aretes[2*e+1]])incidents.set(v,[]);
  }
  for(let i=0;i<f.length;i++)incidents.get(f[i])?.push(i);
  const positions=Array.from(pos),faces=[],carte=[],marques=new Set(),rails=new Set();
  const remplace=[],arcs=[],caps=[];
  const suivre=base.attributs&&!base.epingles;
  const parentsSommets=suivre?Array.from({length:pos.length/3},(_,i)=>i):null;
  const parentsCoins=suivre?[]:null,parentsAretes=suivre?new Map():null;
  const point=(p,i)=>[p[3*i],p[3*i+1],p[3*i+2]];
  const sub=(a,b)=>a.map((x,k)=>x-b[k]),ajout=(a,b,t=1)=>a.map((x,k)=>x+t*b[k]);
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const croix=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const unite=a=>{const l=Math.hypot(...a);return a.map(x=>x/l)};
  const cle=(a,b)=>Math.min(a,b)*300000+Math.max(a,b);
  const prec=i=>suivantUV(suivantUV(i));
  const normal=i=>point(normales,Math.floor(i/3));
  const trop=()=>refus('décalage trop grand ou raccords qui se croisent.');
  function ajouter(p,source){
    if(positions.length>=900000)refus('limite de 300 000 sommets.');
    if(!p.every(x=>Math.abs(x)<=1e6))refus('point hors limites.');
    positions.push(...p);
    parentsSommets?.push(source);
    return positions.length/3-1;
  }
  function triangle(a,b,c,A,B,C,i=-1,j=-1,k=-1){
    if(faces.length>=600000)refus('limite de 200 000 triangles.');
    verifierTriangleElements(positions,a,b,c);
    faces.push(a,b,c);
    parentsCoins?.push(i,j,k);
    if(uv)carte.push(...A,...B,...C);
  }

  for(const [v,liste] of incidents){
    // Tour ordonné du sommet, en partant du bord si la surface est ouverte.
    if(liste.some(i=>oppose[i]===-2||oppose[prec(i)]===-2))refus('sommet non-manifold ou faces mal orientées.');
    const bord=liste.find(i=>oppose[i]===-1),debut=bord??liste.find(i=>actif[coins[i]]);
    const secteurs=[];
    let i=debut,n=0;
    do{
      if(++n>liste.length)refus('éventail incohérent.');
      if(!plat[coins[i]])secteurs.push({i,choisi:actif[coins[i]],coins:[]});
      secteurs.at(-1).coins.push(i);i=oppose[prec(i)];
    }while(i>=0&&i!==debut);
    if(n!==liste.length)refus('sommet partagé par plusieurs éventails.');
    const nb=secteurs.reduce((s,r)=>s+r.choisi,0);
    const ouvert=bord!==undefined;
    if(secteurs.length!==(ouvert?2:3)&&!(nb===2&&secteurs.length===2&&!ouvert))
      refus('jonction complexe au sommet '+v+'. Choisir un coin à trois arêtes ou une chaîne continue.');
    const origine=point(pos,v),dir=j=>unite(sub(point(pos,j),origine));
    let libre=true;
    function sommet(p){
      if(!libre)return ajouter(p,v);
      libre=false;
      for(let k=0;k<3;k++)positions[3*v+k]=p[k];
      return v;
    }
    const suivant=r=>secteurs[(r+1)%secteurs.length];
    const precedent=r=>secteurs[(r+secteurs.length-1)%secteurs.length];
    let terminaison,commun;
    for(const [k,s] of secteurs.entries()){
      const a=dir(f[suivantUV(s.i)]),b=dir(f[prec(s.coins.at(-1))]);
      const gauche=s.choisi,droite=suivant(k).choisi;
      if(!gauche&&!droite){terminaison=s;continue}
      const travers=croix(normal(s.i),a),sin=dot(travers,b),cos=dot(a,b);
      if(sin<1e-8&&!(gauche&&droite&&cos<0&&Math.abs(sin)<1e-8))
        refus('angle plat ou rentrant dans le contour au sommet '+v+'.');
      let p;
      if(gauche&&droite){
        p=ajout(origine,travers,largeur);
        if(sin>=1e-8)p=ajout(p,a,largeur*(1+cos)/sin);
      }else p=ajout(origine,gauche?b:a,largeur/sin);
      if(nb===2&&!(gauche&&droite)){
        if(commun===undefined)commun=sommet(p);
        else if(Math.hypot(...sub(point(positions,commun),p))>1e-7*largeur)
          refus('décalages incompatibles à la jonction '+v+'.');
        s.point=commun;
      }else s.point=sommet(p);
      for(const j of s.coins)remplace[j]=[s.point];
    }
    let partage;
    const tour=[];
    for(const [k,s] of secteurs.entries())if(s.choisi){
      const a=s.point,b=precedent(k).point;
      if(partage){arcs[s.i]=partage.slice().reverse();continue}
      const A=point(positions,a),B=point(positions,b),axe=dir(f[suivantUV(s.i)]);
      // Arc rationnel tangent aux deux faces. Un angle droit donne un quart de cercle.
      const milieu=ajout(A,sub(B,A),.5);
      const centre=nb===3?ajout(origine,axe,dot(axe,sub(milieu,origine))):origine;
      const poids=Math.sqrt(Math.max(0,(1+dot(normal(s.i),normal(oppose[s.i])))/2));
      if(poids<1e-7)refus('faces repliées sur elles-mêmes.');
      const arc=[a];
      for(let j=1;j<segments;j++){
        const t=j/segments,p=(1-t)**2,q=2*t*(1-t)*poids,r=t*t;
        arc.push(ajouter(A.map((x,k)=>(p*x+q*centre[k]+r*B[k])/(p+q+r)),v));
      }
      arc.push(b);arcs[s.i]=arc;
      if(nb===2)partage=arc;
      if(nb===3)tour.push(...arc.slice(1).reverse());
      if(terminaison){
        // Les diagonales de la face d'extrémité se terminent sur le même arc que la bande.
        const fin=terminaison.coins;
        for(let j=0;j<fin.length;j++){
          const a=Math.round(segments*j/fin.length),b=Math.round(segments*(j+1)/fin.length);
          remplace[fin[j]]=arc.slice(a,b+1).reverse();
        }
      }
    }
    if(tour.length)caps.push({tour,origine,v,points:secteurs.map(s=>s.point)});
  }
  const premierPoint=i=>remplace[i]?.[0]??f[i],dernierPoint=i=>remplace[i]?.at(-1)??f[i];
  const texture=(i,id)=>{
    if(!uv)return;
    const u=uv[2*i],v=uv[2*i+1];
    if(!remplace[i])return [u,v];
    const j=suivantUV(i),k=prec(i),p=point(pos,f[i]);
    const a=sub(point(pos,f[j]),p),b=sub(point(pos,f[k]),p),c=sub(point(positions,id),p);
    const n=croix(a,b),d=dot(n,n),s=dot(croix(c,b),n)/d,t=dot(croix(a,c),n)/d;
    return [u+s*(uv[2*j]-u)+t*(uv[2*k]-u),v+s*(uv[2*j+1]-v)+t*(uv[2*k+1]-v)];
  };
  // Raccorder le contour de chaque ancien triangle aux rails, sans retourner ses côtés.
  for(let i=0;i<f.length;i+=3){
    if(!remplace[i]&&!remplace[i+1]&&!remplace[i+2]){
      faces.push(f[i],f[i+1],f[i+2]);
      if(suivre){
        parentsCoins.push(i,i+1,i+2);
        for(let k=i;k<i+3;k++)parentsAretes.set(areteUV(f,k),coins[k]);
      }
      if(uv)for(let k=i;k<i+3;k++){
        carte.push(uv[2*k],uv[2*k+1]);
        if(coutures[k])marques.add(areteUV(f,k));
      }
      continue;
    }
    const poly=[],N=normal(i);
    for(let k=i;k<i+3;k++){
      const j=suivantUV(k),a=dernierPoint(k),b=premierPoint(j);
      if(dot(sub(point(positions,b),point(positions,a)),sub(point(pos,f[j]),point(pos,f[k])))<=0)trop();
      parentsAretes?.set(cle(a,b),coins[k]);
      if(coutures?.[k])marques.add(cle(a,b));
      for(const id of remplace[k]||[f[k]])poly.push({id,coin:k,p:point(positions,id),uv:texture(k,id)});
    }
    const cote=(a,b,c)=>dot(N,croix(sub(b.p,a.p),sub(c.p,a.p)));
    while(poly.length>2){
      const j=poly.findIndex((b,k)=>{
        const a=poly[(k+poly.length-1)%poly.length],c=poly[(k+1)%poly.length];
        return cote(a,b,c)>0&&!poly.some(p=>p!==a&&p!==b&&p!==c&&cote(a,b,p)>=0&&cote(b,c,p)>=0&&cote(c,a,p)>=0);
      });
      if(j<0)trop();
      const a=poly[(j+poly.length-1)%poly.length],b=poly[j],c=poly[(j+1)%poly.length];
      triangle(a.id,b.id,c.id,a.uv,b.uv,c.uv,a.coin,b.coin,c.coin);
      poly.splice(j,1);
    }
  }
  for(const e of choix){
    const i=premier[e],j=oppose[i],A=arcs[i],B=arcs[j].slice().reverse();
    const l=texture(i,A[0]),r=texture(suivantUV(i),B[0]);
    const a=texture(suivantUV(j),A.at(-1)),b=texture(j,B.at(-1));
    const distinct=uv&&[i,suivantUV(i)].some((k,q)=>{
      const h=q?j:suivantUV(j);
      return uv[2*k]!==uv[2*h]||uv[2*k+1]!==uv[2*h+1];
    });
    const melange=(x,y,k)=>uv&&x.map((v,q)=>v+(y[q]-v)*k/segments);
    // Une bande entre îlots séparés a sa propre carte, sans interpolation entre îlots.
    const ua=k=>distinct?[0,k/segments]:melange(l,a,k);
    const ub=k=>distinct?[1,k/segments]:melange(r,b,k);
    for(let k=0;k<=segments;k++){
      rails.add(cle(A[k],B[k]));
      parentsAretes?.set(cle(A[k],B[k]),e);
      if(!k)continue;
      triangle(B[k-1],A[k-1],A[k],ub(k-1),ua(k-1),ua(k));
      triangle(B[k-1],A[k],B[k],ub(k-1),ua(k),ub(k));
    }
  }
  for(const {tour,origine,v,points} of caps){
    if(segments===1){triangle(...tour,[0,0],[1,0],[0,1]);continue}
    const milieu=points.reduce((p,i)=>ajout(p,sub(point(positions,i),origine),1/3),origine);
    const c=ajouter(ajout(origine,sub(milieu,origine),(3-Math.sqrt(3))/2),v);
    const coord=i=>[.5+.5*Math.cos(i*2*Math.PI/tour.length),.5+.5*Math.sin(i*2*Math.PI/tour.length)];
    for(let i=0;i<tour.length;i++)triangle(c,tour[i],tour[(i+1)%tour.length],[.5,.5],coord(i),coord((i+1)%tour.length));
  }
  if(faces.length>600000)refus('limite de 200 000 triangles.');
  const resultat={pos:Float64Array.from(positions),faces:Uint32Array.from(faces)};
  if(uv){
    if(!carte.every(x=>Math.abs(x)<=1024))refus('carte UV hors limites.');
    resultat.uv=Float32Array.from(carte);
    resultat.coutures=Uint8Array.from(faces,(_,i)=>+marques.has(areteUV(faces,i)));
    verifierCoutures(resultat);
  }
  const t=topologieElements(resultat),selection=[];
  const voisins=voisinageAretes(resultat,t);
  if(voisins.oppose.includes(-2)||(!oppose.includes(-1)&&voisins.oppose.includes(-1)))
    refus('raccord ouvert ou non-manifold.');
  for(let i=0;i<t.aretes.length;i+=2)if(rails.has(cle(t.aretes[i],t.aretes[i+1])))selection.push(i/2);
  if(!suivre)return {base:resultat,selection};
  const aretesBiseau=Int32Array.from({length:t.aretes.length/2},(_,i)=>
    parentsAretes.get(cle(t.aretes[2*i],t.aretes[2*i+1]))??-1);
  return {base:resultat,selection,correspondance:{
    sommets:Int32Array.from(parentsSommets),coins:Int32Array.from(parentsCoins),aretesBiseau
  }};
}
