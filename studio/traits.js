// Les coordonnées d'écran désignent les bords de pixels. On échantillonne leurs centres.
function tracerTraits(pixels,cam,traits,t,repere,compter){
  const {w,h}=cam;
  if(!Number.isSafeInteger(w)||w<=0||!Number.isSafeInteger(h)||h<=0||
     Object.prototype.toString.call(pixels)!=='[object Uint8ClampedArray]'||pixels.length!==4*w*h||
     !Number.isFinite(t)||t<0||typeof compter!=='function')throw Error('Image, temps ou budget de traits invalide.');
  if(!Array.isArray(traits)||traits.length>32)throw Error('32 traits maximum.');
  const objet=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
  const temps=v=>Number.isFinite(v)&&v>=0;
  const vecteur=(v,n,test)=>Array.isArray(v)&&v.length===n&&Array.from(v).every(test);
  const normalise=v=>Number.isFinite(v)&&v>=0&&v<=1;
  const champs=['points','rgb','largeur','opacite','ferme','debut','fin','revelation'];
  function projeter(point){
    let x,y;
    if(vecteur(point,2,normalise)){
      x=point[0]*w;y=point[1]*h;
    }else{
      if(objet(point)&&Object.keys(point).every(k=>k==='objet'||k==='sommet')&&
         Number.isSafeInteger(point.objet)&&point.objet>0&&Number.isSafeInteger(point.sommet)&&point.sommet>=0){
        if(typeof repere!=='function')throw Error('Repère de sommet indisponible.');
        point=repere(point.objet,point.sommet);
      }
      if(!vecteur(point,3,Number.isFinite))throw Error('Point de trait ou repère de sommet invalide.');
      const projection=cam.projeter(point);
      if(cam.perspective&&projection[2]<=0)return {x:null,y:null,visible:false,dansCadre:false};
      [x,y]=projection;
      if(!Number.isFinite(x)||!Number.isFinite(y))throw Error('Projection du trait hors plage numérique.');
    }
    return {x,y,visible:true,dansCadre:x>=0&&x<=w&&y>=0&&y<=h};
  }
  const rapports=[],dessins=[];
  let total=0,cout=0;
  for(const trait of traits){
    if(!objet(trait)||Object.keys(trait).some(k=>!champs.includes(k)))throw Error('Champ de trait inconnu.');
    const {points,rgb,largeur,opacite=1,ferme=false,debut=0,fin,revelation=0}=trait;
    if(!Array.isArray(points)||!points.length||(total+=points.length)>256)throw Error('Entre 1 et 256 points de traits cumulés attendus.');
    if(!vecteur(rgb,3,v=>Number.isInteger(v)&&v>=0&&v<=255)||!Number.isFinite(largeur)||largeur<=0||
       !normalise(opacite)||typeof ferme!=='boolean'||!temps(debut)||!temps(revelation)||
       (fin!==undefined&&(!temps(fin)||fin<=debut)))throw Error('Couleur, largeur, opacité ou temps de trait invalide.');
    const projetes=Array.from(points,projeter);
    rapports.push({points:projetes});
    if(t<debut||(fin!==undefined&&t>=fin)||opacite===0)continue;
    const fraction=revelation?Math.min(1,(t-debut)/revelation):1;
    if(fraction===0)continue;
    const segments=[];
    let longueur=0;
    const n=points.length,nbSegments=n===1||ferme?n:n-1;
    for(let i=0;i<nbSegments;i++){
      const a=projetes[i],b=projetes[(i+1)%n];
      if(!a.visible||!b.visible)continue;
      const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
      longueur+=d;
      if(!Number.isFinite(longueur))throw Error('Longueur de trait hors plage numérique.');
      segments.push({a,b,d,ux:d?dx/d:0,uy:d?dy/d:0});
    }
    const rayon=largeur/2, portions=[];
    let reste=fraction*longueur,gauche=w,droite=-1,haut=h,bas=-1;
    for(const segment of segments){
      const {a,b,d,ux,uy}=segment;
      const visible=fraction===1?d:Math.min(d,reste);
      if(d>0&&visible===0)break;
      const x=visible===d?b.x:a.x+visible*ux,y=visible===d?b.y:a.y+visible*uy;
      const x0=Math.max(0,Math.floor(Math.min(a.x,x)-rayon)),x1=Math.min(w-1,Math.ceil(Math.max(a.x,x)+rayon));
      const y0=Math.max(0,Math.floor(Math.min(a.y,y)-rayon)),y1=Math.min(h-1,Math.ceil(Math.max(a.y,y)+rayon));
      if(x0<=x1&&y0<=y1){
        portions.push({a,ux,uy,visible,x0,x1,y0,y1});
        cout+=(x1-x0+1)*(y1-y0+1);
        gauche=Math.min(gauche,x0);droite=Math.max(droite,x1);
        haut=Math.min(haut,y0);bas=Math.max(bas,y1);
      }
      reste=Math.max(0,reste-visible);
      if(visible<d)break;
    }
    if(!portions.length)continue;
    cout+=(droite-gauche+1)*(bas-haut+1);
    dessins.push({portions,rayon,opacite,rgb,gauche,droite,haut,bas});
  }
  compter(cout);
  for(const {portions,rayon,opacite,rgb,gauche,droite,haut,bas} of dessins){
    // L'union des couvertures évite une surépaisseur aux jonctions translucides.
    const pas=droite-gauche+1,masque=new Uint8Array(pas*(bas-haut+1));
    for(const {a,ux,uy,visible,x0,x1,y0,y1} of portions){
      for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
        const dx=x+.5-a.x,dy=y+.5-a.y;
        const abscisse=Math.min(visible,Math.max(0,dx*ux+dy*uy));
        const distance=Math.hypot(dx-abscisse*ux,dy-abscisse*uy);
        const couverture=Math.round(255*Math.min(1,Math.max(0,rayon+.5-distance)));
        const i=(y-haut)*pas+x-gauche;
        if(couverture>masque[i])masque[i]=couverture;
      }
    }
    for(let y=haut;y<=bas;y++)for(let x=gauche;x<=droite;x++){
      const alpha=opacite*masque[(y-haut)*pas+x-gauche]/255;
      if(!alpha)continue;
      const i=4*(y*w+x),fond=(1-alpha)*pixels[i+3]/255,somme=alpha+fond;
      for(let c=0;c<3;c++)pixels[i+c]=(alpha*rgb[c]+fond*pixels[i+c])/somme;
      pixels[i+3]=255*somme;
    }
  }
  return rapports;
}
