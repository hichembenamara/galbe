'use strict';

// Le décodeur fournit le RGB linéaire en ordre Radiance -Y +X. Conserver une copie
// indépendante de sa mémoire de travail, qui peut servir au panorama suivant.
function filtrerHDR(largeur,hauteur,pixels){
  const pi=Math.PI,tour=2*pi;
  const niveaux=[{w:largeur,h:hauteur,rgb:pixels.slice()}];
  let octets=niveaux[0].rgb.byteLength;

  // Chaque nouveau texel intègre ses intersections avec les anciens. En latitude,
  // l'aire sur la sphère est proportionnelle à la différence des cosinus.
  while(niveaux.at(-1).w>1){
    const src=niveaux.at(-1),w=Math.max(1,src.w>>1),h=Math.max(1,src.h>>1);
    const rgb=new Float32Array(3*w*h);
    const bords=Float64Array.from({length:src.h+1},(_,y)=>Math.cos(pi*y/src.h));
    for(let y=0;y<h;y++){
      const nord=Math.cos(pi*y/h),sud=Math.cos(pi*(y+1)/h);
      const ligne=Math.floor(y*src.h/h),fin=Math.ceil((y+1)*src.h/h);
      const poidsY=[];
      for(let j=ligne;j<fin;j++)
        poidsY.push((Math.min(nord,bords[j])-Math.max(sud,bords[j+1]))/(nord-sud));
      for(let x=0;x<w;x++){
        const gauche=x*src.w,droite=(x+1)*src.w;
        let r=0,g=0,b=0;
        for(let i=Math.floor(gauche/w);i<Math.ceil(droite/w);i++){
          const poidsX=(Math.min(droite,(i+1)*w)-Math.max(gauche,i*w))/src.w;
          for(let j=ligne;j<fin;j++){
            const poids=poidsX*poidsY[j-ligne],k=3*(j*src.w+i);
            r+=poids*src.rgb[k];g+=poids*src.rgb[k+1];b+=poids*src.rgb[k+2];
          }
        }
        const k=3*(y*w+x);rgb[k]=r;rgb[k+1]=g;rgb[k+2]=b;
      }
    }
    niveaux.push({w,h,rgb});octets+=rgb.byteLength;
  }

  // Convolution lambertienne : quadrature positive sur des texels de même longitude,
  // pondérée par angle solide et cosinus. La normalisation conserve un ciel uniforme.
  const source=niveaux.find(n=>n.w<=64),directions=new Float64Array(source.w*source.h*4);
  for(let y=0;y<source.h;y++){
    const theta=pi*(y+.5)/source.h,z=Math.cos(theta),r=Math.sin(theta);
    const aire=Math.cos(pi*y/source.h)-Math.cos(pi*(y+1)/source.h);
    for(let x=0;x<source.w;x++){
      const phi=tour*((x+.5)/source.w-.5),k=4*(y*source.w+x);
      directions[k]=r*Math.cos(phi);directions[k+1]=r*Math.sin(phi);
      directions[k+2]=z;directions[k+3]=aire;
    }
  }
  const ciel={w:32,h:17,rgb:new Float32Array(3*32*17)};
  octets+=ciel.rgb.byteLength;
  for(let y=0;y<ciel.h;y++){
    const theta=pi*y/(ciel.h-1),nz=Math.cos(theta),r=Math.sin(theta);
    for(let x=0;x<ciel.w;x++){
      const phi=tour*((x+.5)/ciel.w-.5),nx=r*Math.cos(phi),ny=r*Math.sin(phi);
      let rouge=0,vert=0,bleu=0,somme=0;
      for(let i=0,k=0;i<directions.length;i+=4,k+=3){
        const cos=nx*directions[i]+ny*directions[i+1]+nz*directions[i+2];
        if(cos<=0)continue;
        const poids=cos*directions[i+3];somme+=poids;
        rouge+=poids*source.rgb[k];vert+=poids*source.rgb[k+1];bleu+=poids*source.rgb[k+2];
      }
      const k=3*(y*ciel.w+x);
      ciel.rgb[k]=rouge/somme;ciel.rgb[k+1]=vert/somme;ciel.rgb[k+2]=bleu/somme;
    }
  }

  function bilineaire(n,u,ligne,out,melange){
    const x=u*n.w-.5,i=Math.floor(x),fx=x-i;
    const i0=(i+n.w)%n.w,i1=(i0+1)%n.w;
    const y=Math.max(0,Math.min(n.h-1,ligne)),j=Math.floor(y),fy=y-j;
    const haut=3*j*n.w,bas=3*Math.min(j+1,n.h-1)*n.w;
    for(let c=0;c<3;c++){
      const a=n.rgb[haut+3*i0+c]*(1-fx)+n.rgb[haut+3*i1+c]*fx;
      const b=n.rgb[bas+3*i0+c]*(1-fx)+n.rgb[bas+3*i1+c]*fx;
      const valeur=a*(1-fy)+b*fy;
      out[c]=melange===1?valeur:out[c]+(valeur-out[c])*melange;
    }
  }
  const dernier=niveaux.length-1,amplitude=2**dernier-1;
  function lire(x,y,z,rugosite,out){
    if(rugosite===1){
      const moyenne=niveaux[dernier].rgb;
      out[0]=moyenne[0];out[1]=moyenne[1];out[2]=moyenne[2];return;
    }
    const u=.5+Math.atan2(y,x)/tour,v=Math.acos(Math.max(-1,Math.min(1,z)))/pi;
    // L'empreinte augmente avec le carré de la rugosité jusqu'au panorama entier.
    const lod=Math.log2(1+amplitude*rugosite*rugosite),i=Math.floor(lod),n=niveaux[i];
    bilineaire(n,u,v*n.h-.5,out,1);
    if(lod>i){
      const suivant=niveaux[i+1];bilineaire(suivant,u,v*suivant.h-.5,out,lod-i);
    }
  }
  function diffus(x,y,z,out){
    const u=.5+Math.atan2(y,x)/tour,v=Math.acos(Math.max(-1,Math.min(1,z)))/pi;
    bilineaire(ciel,u,v*(ciel.h-1),out,1);
  }
  return {lire,diffus,octets};
}
