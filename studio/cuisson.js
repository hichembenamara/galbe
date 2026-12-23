// Les centres de pixels sont exprimés en UV Galbe (+V vers le haut du PNG).
function cuireSurface(scene,e,compter,cache,champs){
  champs(e,['action','objet','source','taille','distanceMaxMm','temps','masquerSource','remplacer','occlusion','margePx'],e.action);
  const {objet,source,taille=128,distanceMaxMm=5,temps=scene.vue?.t??0,masquerSource=true,remplacer=false}=e;
  const {occlusion,margePx=0}=e;
  if(!Number.isInteger(margePx)||margePx<0||margePx>32)throw Error('Cuisson : marge entière de 0 à 32 pixels attendue.');
  if(occlusion!==undefined){
    champs(occlusion,['rayonMm','echantillons','intensite'],'occlusion');
    const {rayonMm,echantillons,intensite=1}=occlusion;
    if(!Number.isFinite(rayonMm)||rayonMm<1e-5||rayonMm>4e6||
       !Number.isInteger(echantillons)||echantillons<4||echantillons>64||
       !Number.isFinite(intensite)||intensite<0||intensite>1)
      throw Error('Occlusion : rayon de 0,00001 à 4 000 000 mm, 4 à 64 échantillons et intensité de 0 à 1.');
  }
  if(e.action!=='cuireSurface'||!Number.isInteger(taille)||taille<8||taille>512||
     !Number.isFinite(distanceMaxMm)||distanceMaxMm<=0||distanceMaxMm>4e6||
     typeof masquerSource!=='boolean'||typeof remplacer!=='boolean')
    throw Error('Cuisson : taille entière de 8 à 512, distance positive jusqu’à 4 000 000 mm et booléens attendus.');
  const [detail,cage]=sourcesSurface(scene,[source,objet],temps,cache);
  const cible=scene.objets.find(o=>o.id===objet);
  if(!cible.base.uv||cible.pile.length||cible.squelette||cible.formes||cible.matieres)
    throw Error('Cuisson : cage UV sans pile, peau, forme ni matières de face attendue.');
  for(let o=cible;o;o=scene.objets.find(p=>p.id===o.parent)){
    const {s}=poseScene(o,temps);
    if(o.pilotes||s[0]!==s[1]||s[0]!==s[2])throw Error('Cuisson : échelle uniforme et hiérarchie de cage sans pilote requises.');
  }
  if(!remplacer&&(cible.texture||cible.carteNormale||cible.damier||cible.couleurActive))
    throw Error('Une carte, un damier ou une couleur active existe sur la cage. Préciser remplacer.');
  if(detail.damier)throw Error('Cuisson : désactiver le damier de diagnostic de la source.');
  const uv=cage.uv;
  if(!uv.every(v=>v>=0&&v<=1))throw Error('Cuisson : atlas de cage compris dans [0,1] attendu.');
  const n=taille*taille,triangles=[];
  compter(5*n+detail.faces.length+cage.faces.length);
  // Le lissage de Galbe et celui du GLB utilisent tous les voisins jusqu’à cette valence.
  const valence=new Uint8Array(cage.pos.length/3);
  for(const sommet of cage.faces)if(++valence[sommet]>64)
    throw Error('Cuisson : plus de 64 faces sur un sommet de la cage, lissage GLB ambigu.');
  const tangentes=tangentesGalbe(cage),tSource=detail.carteNormale&&tangentesGalbe(detail);
  function bord(i,j,u,v){return (uv[j]-uv[i])*(v-uv[i+1])-(uv[j+1]-uv[i+1])*(u-uv[i]);}
  for(let i=0;i<uv.length;i+=6){
    const det=bord(i,i+2,uv[i+4],uv[i+5]);
    if(!det||!tangentes[2*i+3]||!tangentes[2*i+7]||!tangentes[2*i+11])
      throw Error('Cuisson : triangle UV de cage dégénéré.');
    triangles.push({i,det,gauche:Math.min(uv[i],uv[i+2],uv[i+4]),droite:Math.max(uv[i],uv[i+2],uv[i+4]),
      bas:Math.min(uv[i+1],uv[i+3],uv[i+5]),haut:Math.max(uv[i+1],uv[i+3],uv[i+5])});
  }
  // Axes séparateurs en UV continus, y compris pour un recouvrement inférieur au pixel.
  function separes(a,b){
    for(let i=a.i;i<a.i+6;i+=2){
      const j=i===a.i+4?a.i:i+2;
      if([b.i,b.i+2,b.i+4].every(k=>Math.sign(a.det)*bord(i,j,uv[k],uv[k+1])<=0))return true;
    }
    return false;
  }
  const actifs=[],coins=new Int32Array(n).fill(-1),poids=new Float64Array(2*n);
  let couverts=0;
  for(const a of triangles.sort((a,b)=>a.gauche-b.gauche)){
    compter(actifs.length);
    let gardes=0;
    for(const b of actifs){
      if(a.gauche>=b.droite)continue;
      actifs[gardes++]=b;
      if(a.haut>b.bas&&a.bas<b.haut&&!separes(a,b)&&!separes(b,a))throw Error('Cuisson : chevauchement UV de la cage.');
    }
    actifs.length=gardes;actifs.push(a);
    const x0=Math.ceil(taille*a.gauche-.5),x1=Math.floor(taille*a.droite-.5);
    const y0=Math.ceil(taille*a.bas-.5),y1=Math.floor(taille*a.haut-.5);
    compter((1+x1-x0)*(1+y1-y0));
    const i=a.i,sens=Math.sign(a.det);
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const u=(x+.5)/taille,v=(y+.5)/taille;
      const b=bord(i+4,i,u,v),c=bord(i,i+2,u,v);
      if(sens*b<0||sens*c<0||sens*bord(i+2,i+4,u,v)<0)continue;
      const p=(taille-1-y)*taille+x;
      // Sur un bord exactement partagé, le plus petit numéro de face prévaut.
      if(coins[p]>=0&&coins[p]<=i/2)continue;
      if(coins[p]<0)couverts++;
      coins[p]=i/2;poids[2*p]=b/a.det;poids[2*p+1]=c/a.det;
    }
  }
  if(!couverts)throw Error('Cuisson : aucun centre de texel couvert par la cage.');
  if(occlusion){
    if(couverts*occlusion.echantillons>4194304)throw Error('Budget de rayons d’occlusion dépassé.');
    compter(couverts*occlusion.echantillons);
  }
  if(margePx)compter(n+Math.ceil((n-couverts)*(2*margePx+1)/8));
  const origines=new Float64Array(3*couverts),directions=new Float64Array(3*couverts);
  const melange=(tab,i,pas,b,c)=>tab[i]+b*(tab[i+pas]-tab[i])+c*(tab[i+2*pas]-tab[i]);
  function normale(mesh,i,b,c){
    const v=[0,1,2].map(k=>melange(mesh.norm,3*i+k,3,b,c)),l=Math.hypot(...v);
    if(!(l>1e-8))throw Error('Cuisson : normale interpolée nulle.');
    return v.map(x=>x/l);
  }
  for(let p=0,j=0;p<n;p++){
    const i=coins[p];
    if(i<0)continue;
    const b=poids[2*p],c=poids[2*p+1],f=cage.faces;
    directions.set(normale(cage,i,b,c),3*j);
    for(let k=0;k<3;k++){
      const x=cage.pos[3*f[i]+k];
      origines[3*j+k]=x+b*(cage.pos[3*f[i+1]+k]-x)+c*(cage.pos[3*f[i+2]+k]-x);
    }
    j++;
  }
  const pas=occlusion?6:5,impacts=projeterRayonsRattle(detail,origines,directions,distanceMaxMm,occlusion);
  if(!(impacts instanceof Float64Array)||impacts.length!==pas*couverts)throw Error('Cuisson : réponse Rattle invalide.');
  const carte=()=>({largeur:taille,hauteur:taille,pixels:new Uint8Array(3*n)});
  const texture=carte(),carteNormale=carte(),texel=new Float64Array(3);
  let touches=0,rayon=0,distanceMaxMesureeMm=0,minimum=1,somme=0;
  for(let p=0;p<n;p++){
    texture.pixels.set(cible.rgb,3*p);carteNormale.pixels.set([128,128,255],3*p);
    const i=coins[p];
    if(i<0)continue;
    const j=rayon++,k0=pas*j,face=impacts[k0];
    if(face===-1)continue;
    const a=impacts[k0+1],b=impacts[k0+2],c=impacts[k0+3],d=impacts[k0+4];
    const visible=occlusion?impacts[k0+5]:1;
    if(!(visible>=0&&visible<=1))throw Error('Occlusion incohérente.');
    minimum=Math.min(minimum,visible);somme+=visible;
    const gain=1-(occlusion?.intensite??1)*(1-visible);
    if(!Number.isInteger(face)||face<0||3*face>=detail.faces.length||![a,b,c].every(x=>x>=-1e-8&&x<=1+1e-8)||
       Math.abs(a+b+c-1)>1e-8||!(Math.abs(d)<=distanceMaxMm+1e-8))
      throw Error('Cuisson : impact Rattle incohérent.');
    const coin=3*face,matiere=detail.matieres?.[detail.affectation?.[face]-1]??detail;
    const u=detail.uv&&melange(detail.uv,2*coin,2,b,c),v=detail.uv&&melange(detail.uv,2*coin+1,2,b,c);
    const ns=normale(detail,coin,b,c);
    if(matiere.carteNormale)normaleGalbe(matiere.carteNormale,u,v,tSource,coin,a,b,c,...ns,ns);
    const nx=directions[3*j],ny=directions[3*j+1],nz=directions[3*j+2];
    const z=ns[0]*nx+ns[1]*ny+ns[2]*nz;
    if(z<0)throw Error('Cuisson : normale source opposée à la cage, non représentable.');
    const bc=poids[2*p],cc=poids[2*p+1],signe=tangentes[4*i+3];
    let tx=melange(tangentes,4*i,4,bc,cc),ty=melange(tangentes,4*i+1,4,bc,cc),tz=melange(tangentes,4*i+2,4,bc,cc);
    const dot=tx*nx+ty*ny+tz*nz;
    tx-=dot*nx;ty-=dot*ny;tz-=dot*nz;
    const l=Math.hypot(tx,ty,tz);
    if(!(l>1e-8))throw Error('Cuisson : tangente de cage indéterminée.');
    const x=(ns[0]*tx+ns[1]*ty+ns[2]*tz)/l;
    const y=signe*(ns[0]*(ny*tz-nz*ty)+ns[1]*(nz*tx-nx*tz)+ns[2]*(nx*ty-ny*tx))/l;
    carteNormale.pixels.set([x,y,z].map(v=>Math.round(128+127*Math.max(-1,Math.min(1,v)))),3*p);
    if(matiere.texture)echantillonnerTexture(matiere.texture,u,v,texel,true);
    for(let k=0;k<3;k++){
      const teinte=detail.couleurs?couleurCoin(detail.couleurs,3*coin+k,b,c):1;
      const linear=(matiere.texture?texel[k]:albedoTexture[matiere.rgb[k]])*teinte*gain;
      texture.pixels[3*p+k]=Math.round(255*(linear<=.0031308?12.92*linear:1.055*linear**(1/2.4)-.055));
    }
    distanceMaxMesureeMm=Math.max(distanceMaxMesureeMm,Math.abs(d));touches++;
  }
  if(!touches)throw Error('Cuisson : aucun rayon ne touche la source dans la distance maximale.');
  // Plus proche centre couvert dans le disque. En cas d’égalité, premier dans l’ordre du PNG.
  let dilates=0;
  if(margePx){
    const voisins=new Int32Array(n).fill(-1);
    for(let ligne=0;ligne<n;ligne+=taille){
      let gauche=-1,droite=-1;
      for(let p=ligne;p<ligne+taille;p++){
        if(coins[p]>=0)gauche=p;
        voisins[p]=gauche;
      }
      for(let p=ligne+taille-1;p>=ligne;p--){
        if(coins[p]>=0)droite=p;
        if(droite>=0&&(voisins[p]<0||droite-p<p-voisins[p]))voisins[p]=droite;
      }
    }
    for(let p=0;p<n;p++){
      if(coins[p]>=0)continue;
      let elu=-1,meilleur=margePx*margePx+1;
      for(let dy=-margePx;dy<=margePx;dy++){
        const q=p+dy*taille;
        if(q<0||q>=n||voisins[q]<0)continue;
        const d2=dy*dy+(q-voisins[q])**2;
        if(d2<meilleur){elu=voisins[q];meilleur=d2;}
      }
      if(elu<0)continue;
      for(const carte of [texture,carteNormale])carte.pixels.copyWithin(3*p,3*elu,3*elu+3);
      dilates++;
    }
  }
  const piece={...cible,texture,carteNormale,damier:false};
  delete piece.couleurActive;
  const objets=scene.objets.map(o=>o===cible?piece:masquerSource&&o.id===source?{...o,visible:false}:o);
  return {objets,actif:objet,rapport:{objet,source,temps,repere:'monde-mm',taille,distanceMaxMm,
    trianglesSource:detail.faces.length/3,trianglesCage:cage.faces.length/3,texelsCouverts:couverts,
    texelsTouches:touches,texelsManques:couverts-touches,texelsHorsUV:n-couverts,distanceMaxMesureeMm,
    ...margePx?{margePx,texelsDilates:dilates}:{},
    ...occlusion?{occlusion:{...occlusion,intensite:occlusion.intensite??1,rayons:touches*occlusion.echantillons,
      visibiliteMin:minimum,visibiliteMoyenne:somme/touches}}:{}}};
}
