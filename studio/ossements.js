// Repère de l'objet en mm. Les axes locaux au repos sont parallèles à ceux de l'objet.
function evaluerOs(rig,t,anglesPilotes){
  const {os}=rig,identite=[0,0,0,1],zero=[0,0,0],rad=Math.PI/180;
  const plus=(a,b)=>a.map((v,i)=>v+b[i]),moins=(a,b)=>a.map((v,i)=>v-b[i]);
  const fois=(v,k)=>v.map(x=>x*k),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
  const norme=v=>Math.hypot(...v),unite=v=>fois(v,1/norme(v));
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const borne=(v,min,max)=>Math.max(min,Math.min(max,v));
  const inverse=([x,y,z,w])=>[-x,-y,-z,w];
  function produit([x,y,z,w],[a,b,c,d]){
    return [w*a+x*d+y*c-z*b,w*b+y*d+z*a-x*c,w*c+z*d+x*b-y*a,w*d-x*a-y*b-z*c];
  }
  function tourner(q,v){
    const u=fois(cross(q,v),2);
    return plus(v,plus(fois(u,q[3]),cross(q,u)));
  }
  function perpendiculaire(axe,guide){
    const proj=moins(guide,fois(axe,dot(axe,guide)));
    if(norme(proj)>1e-10)return unite(proj);
    const base=[0,0,0];
    base[axe.map(Math.abs).indexOf(Math.min(...axe.map(Math.abs)))]=1;
    return unite(moins(base,fois(axe,dot(axe,base))));
  }
  function aligner(a,b,guide){
    if(norme(a)<1e-12||norme(b)<1e-12)return identite;
    const u=unite(a),v=unite(b),w=1+borne(dot(u,v),-1,1);
    if(w<1e-14)return [...perpendiculaire(u,guide),0];
    return unite([...cross(u,v),w]);
  }
  function melanger(a,b,f){
    let c=dot(a,b);
    if(c<0){b=fois(b,-1);c=-c}
    if(c>0.9995)return unite(plus(fois(a,1-f),fois(b,f)));
    const h=Math.acos(c);
    return plus(fois(a,Math.sin((1-f)*h)/Math.sin(h)),fois(b,Math.sin(f*h)/Math.sin(h)));
  }
  function lire(cles,champ){
    if(!cles.length)return zero;
    let lo=0,hi=cles.length-1;
    if(t<=cles[lo].t)return cles[lo][champ];
    if(t>=cles[hi].t)return cles[hi][champ];
    while(hi-lo>1){const m=(lo+hi)>>1;if(cles[m].t<=t)lo=m;else hi=m}
    const f=(t-cles[lo].t)/(cles[hi].t-cles[lo].t);
    return plus(fois(cles[lo][champ],1-f),fois(cles[hi][champ],f));
  }
  function quaternion(r){
    const [x,y,z]=r.map(v=>v*rad/2);
    return produit([0,0,Math.sin(z),Math.cos(z)],produit([0,Math.sin(y),0,Math.cos(y)],[Math.sin(x),0,0,Math.cos(x)]));
  }
  function contraindre(i,q){
    const l=os[i].limites;
    if(!l)return q;
    const [x,y,z,w]=q,s=borne(2*(w*y-z*x),-1,1);
    let r=[Math.atan2(2*(w*x+y*z),1-2*(x*x+y*y))/rad,Math.asin(s)/rad,Math.atan2(2*(w*z+x*y),1-2*(y*y+z*z))/rad];
    if(Math.abs(s)>1-1e-14){
      const rx=borne(angles[i][0],l.min[0],l.max[0]);
      r=[rx,Math.sign(s)*90,2*Math.atan2(z,w)/rad+Math.sign(s)*rx];
    }
    let meilleur,cout=Infinity;
    for(const candidat of [r,[r[0]+180,180-r[1],r[2]+180]]){
      const brut=candidat.map((v,j)=>{
        const tour=Math.round((borne(angles[i][j],l.min[j],l.max[j])-v)/360);
        const bas=Math.ceil((l.min[j]-v)/360),haut=Math.floor((l.max[j]-v)/360);
        if(bas<=haut)return v+360*borne(tour,bas,haut);
        return v+360*(l.min[j]-(v+360*haut)<v+360*bas-l.max[j]?haut:bas);
      });
      const fixe=brut.map((v,j)=>borne(v,l.min[j],l.max[j])),distance=norme(moins(fixe,brut));
      if(distance<cout){meilleur=fixe;cout=distance}
    }
    return quaternion(meilleur);
  }
  const angles=anglesPilotes??os.map(b=>lire(b.cles,'r')),locaux=angles.map((r,i)=>{
    const l=os[i].limites;
    return quaternion(l?r.map((x,j)=>borne(x,l.min[j],l.max[j])):r);
  }),poses=[];
  function placer(i){
    const b=os[i],p=poses[b.parent];
    const q=b.copier?contraindre(i,melanger(locaux[i],poses[b.copier.os].q,b.copier.force)):locaux[i];
    const monde=p?produit(p.monde,q):q;
    const tete=p?plus(p.tete,tourner(p.monde,moins(b.tete,os[b.parent].tete))):b.tete.slice();
    poses[i]={tete,queue:plus(tete,tourner(monde,moins(b.queue,b.tete))),q,monde};
  }
  os.forEach((_,i)=>placer(i));
  const chaines=rig.ik||[],cibles=chaines.map(k=>lire(k.cibles,'p'));
  for(const n of chaines.map((_,i)=>i).sort((a,b)=>chaines[a].chaine[0]-chaines[b].chaine[0])){
    const {chaine,pole,force}=chaines[n];
    if(!force)continue;
    const cible=cibles[n],base=poses[chaine[0]].tete,delta=moins(cible,base),d=norme(delta);
    const repos=chaine.map(i=>moins(os[i].queue,os[i].tete)),longueurs=repos.map(norme);
    const initial=chaine.map(i=>poses[i].q),axe=d>1e-12?unite(delta):unite(tourner(poses[chaine[0]].monde,repos[0]));
    const cote=perpendiculaire(axe,moins(pole,base)),normal=cross(axe,cote);
    const mini=[0],maxi=[0];
    for(const l of longueurs){
      const a=mini.at(-1),b=maxi.at(-1);
      mini.push(Math.max(0,a-l,l-b));maxi.push(b+l);
    }
    // Décompose le polygone articulé en triangles dans le plan du pôle.
    const m=chaine.length,points=[base],portee=borne(d,mini[m],maxi[m]);
    points[m]=plus(base,fois(axe,portee));
    for(let k=m;k>1;k--){
      const v=moins(points[k],base),h=norme(v),u=h>1e-12?unite(v):axe,l=longueurs[k-1];
      const bas=Math.max(mini[k-1],Math.abs(h-l)),haut=Math.min(maxi[k-1],h+l);
      const longueur=bas+(haut-bas)*borne(h/maxi[k],0,1);
      const x=h>1e-12?borne((h*h+longueur*longueur-l*l)/(2*h),-longueur,longueur):0;
      const y=Math.sqrt(Math.max(0,(longueur-x)*(longueur+x)));
      points[k-1]=plus(base,plus(fois(u,x),fois(cross(normal,u),y)));
    }
    function pivoter(i,rotation){
      const parent=poses[os[i].parent]?.monde||identite;
      locaux[i]=contraindre(i,unite(produit(inverse(parent),produit(rotation,poses[i].monde))));
      placer(i);
    }
    for(let k=0;k<m;k++){
      const i=chaine[k];
      placer(i);
      pivoter(i,aligner(moins(poses[i].queue,poses[i].tete),moins(points[k+1],points[k]),normal));
    }
    if(chaine.some(i=>os[i].limites)){
      const bout=()=>poses[chaine[m-1]].queue;
      for(let passe=0;passe<16;passe++){
        const debut=norme(moins(cible,bout()));
        if(debut<1e-7)break;
        for(let k=m-1;k>=0;k--){
          const i=chaine[k],p=poses[i].tete,avant=locaux[i],ecart=norme(moins(cible,bout()));
          pivoter(i,aligner(moins(bout(),p),moins(cible,p),normal));
          for(let j=k+1;j<m;j++)placer(chaine[j]);
          if(norme(moins(cible,bout()))>ecart){
            locaux[i]=avant;
            for(let j=k;j<m;j++)placer(chaine[j]);
          }
        }
        if(debut-norme(moins(cible,bout()))<1e-8)break;
      }
    }
    if(force<1)chaine.forEach((i,k)=>{locaux[i]=contraindre(i,melanger(initial[k],locaux[i],force))});
    for(let i=chaine[0];i<os.length;i++)placer(i);
  }
  return {poses,erreurs:chaines.map(({chaine},i)=>{
    const cible=cibles[i].slice(),bout=poses[chaine.at(-1)].queue.slice();
    return {cible,bout,ecartMm:norme(moins(cible,bout))};
  })};
}
