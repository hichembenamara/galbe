// Millimètres, secondes et radians. Repère de table avec Z vertical.
// Matrices affines en colonnes, les trois lignes libres portent les attributs d'instance.
const rad=Math.PI/180, {sin,cos,hypot}=Math;
const sat=x=>Math.max(0,Math.min(x,1)), mix=(a,b,u)=>a+(b-a)*u;
function ease(a,b,t){const x=sat((t-a)/(b-a));return x*x*(3-2*x)}
const plus=(a,b)=>a.map((x,i)=>x+b[i]), fois=(a,k)=>a.map(x=>x*k);
const unit=a=>fois(a,1/hypot(...a));
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const axes=(u,v,w,p=[0,0,0])=>[...u,0,...v,0,...w,0,...p,1];
const S=(x,y=x,z=x)=>axes([x,0,0],[0,y,0],[0,0,z]);
const T=(x,y=0,z=0)=>[...S(1).slice(0,12),x,y,z,1];
const X=a=>axes([1,0,0],[0,cos(a),sin(a)],[0,-sin(a),cos(a)]);
const Y=a=>axes([cos(a),0,-sin(a)],[0,1,0],[sin(a),0,cos(a)]);
const Z=a=>axes([cos(a),sin(a),0],[-sin(a),cos(a),0],[0,0,1]);
function M(a,...rest){
  for(const b of rest){
    const c=[];
    for(let i=0;i<16;i+=4)for(let k=0;k<4;k++)
      c.push(a[k]*b[i]+a[k+4]*b[i+1]+a[k+8]*b[i+2]+a[k+12]*b[i+3]);
    a=c;
  }
  return a;
}
const reglages={soleil:0,chaleur:0,expo:0,angle:0,site:0,focale:1,iris:1,point:0,
  course:168,levee:57,eau:77,retard:0,finition:0,cles:[],objet:null};
const bornesFilm={soleil:[-45,45],chaleur:[-1,1],expo:[-2,2],angle:[-55,55],site:[-12,32],
  focale:[.6,1.8],iris:[0,1.8],point:[-100,100],course:[90,210],levee:[25,90],eau:[32,98],
  retard:[-.5,.3],finition:[0,2]};
const optique=['angle','site','focale','iris','point','expo'];
function validerFilm(p){
  if(!p||p.version!==1||!Array.isArray(p.cles)||p.cles.length>128)throw Error('Projet Cinéma invalide');
  function nombre(x,[a,b]){
    if(!Number.isFinite(x)||x<a||x>b)throw Error('Valeur hors limites');
    return x;
  }
  const q={};
  for(const [k,r] of Object.entries(bornesFilm))q[k]=nombre(p[k],r);
  if(!Number.isInteger(q.finition))throw Error('Matière inconnue');
  q.cles=p.cles.map(c=>{
    const f={t:nombre(c.t,[0,32])};
    for(const k of optique)f[k]=nombre(c[k],bornesFilm[k]);
    return f;
  });
  if(q.cles.some((c,i)=>i&&q.cles[i-1].t>=c.t))throw Error('Ordre des clés invalide');
  q.objet=p.objet==null?null:modeleCinema(p.objet);
  return q;
}
function modeleCinema(o){
  if(!Array.isArray(o.pos)||!Array.isArray(o.faces)||o.pos.length>600000||o.faces.length>600000||
     o.pos.length%3||o.faces.length%3||!o.pos.length||!o.faces.length||
     o.pos.some(v=>!Number.isFinite(v)||Math.abs(v)>1e6)||
     o.faces.some(v=>!Number.isInteger(v)||v<0||3*v>=o.pos.length))throw Error('Modèle invalide ou trop dense (200 000 triangles maximum)');
  const {mid,size}=bornes(o.pos,true);
  const k=108/Math.max(...size);
  return {pos:o.pos.map((v,i)=>(v-mid[i%3])*k+(i%3===2?size[2]*k/2:0)),faces:o.faces};
}
function cameraAnimee(p,t){
  if(!p.cles.length)return p;
  const r={...p},b=p.cles.findIndex(c=>c.t>t);
  const x=p.cles[b<0?p.cles.length-1:Math.max(0,b-1)],y=b<0?x:p.cles[b];
  for(const k of optique)r[k]=mix(x[k],y[k],x===y?0:ease(x.t,y.t,t));
  return r;
}
// Tangentes successives au verre élargi de l'épaisseur des coussinets.
function enrouler(x,y,segments,r,sens){
  return segments.map(l=>{
    const a=Math.atan2(y,x)+sens*(Math.PI/2+Math.acos(sat(r/hypot(x,y))));
    x+=l*cos(a);y+=l*sin(a);
    return a;
  });
}
const chaines=[[30,37,29,22,8.8],[10,39,30,23,9],[-10,36,28,21,8.6],[-29,33,23,18,7.6]];
function mouvement(t,p){
  const avance=ease(2,10.45,t)-.075*ease(10.45,11.02,t)+.075*ease(11.02,12.28,t);
  const levee=ease(14,15.9,t)-ease(17.4,19.5,t);
  const depot=ease(14.55,19.05,t);
  const gx=p.course*depot,gz=levee*p.levee;
  const prise=(retard=0)=>ease(11.95,13.50,t-retard-p.retard)-ease(19.95,21.32,t-retard);
  const recul=ease(21.3,23.36,t), lien=ease(23.48,27,t), passage=ease(22.7,24.5,t);
  const souffle=(ease(27,27.54,t)-.67*ease(27.54,29,t))*1.65;
  const u=gx-souffle-180*(1-avance)-154*recul+128*lien;
  const v=49+(1-avance)*12-131*passage;
  const h=gz+63+7*(1-avance)+19*passage+souffle*.48+2.6*sin(3*t)*(1-avance);
  // Réponse amortie de la surface libre aux deux changements de vitesse.
  const onde=(a,f)=>t<a?0:f*sin((t-a)*16)*Math.exp(-1.9*(t-a));
  const incl=onde(14,.05)+onde(14.55,-.11)+onde(16.8,.046)+onde(19.05,.10)+onde(19.5,-.06);
  return {gx,gz,prise,u,v,h,incl,lien,passage,avance,souffle};
}
function sequence(t,p=reglages){
  const {gx,gz,prise,u,v,h,incl,lien,passage,avance,souffle}=mouvement(t,p);
  const lots={};
  function objet(n,m,mat,flex=0,allume=0){
    m[3]=mat;m[7]=flex;m[11]=allume;
    (lots[n]??=[]).push(...m);
  }
  if(p.objet){
    const a=2*Math.PI*t/32;
    objet('modele',Z(a),[0,15,3][p.finition]);
    decor(objet);
    const cam=cadrer(t,p,0,0);
    return {lots,cam,verre:[5000,0,0,0],incl:0};
  }
  const disque=(m,r,d,mat)=>objet('axe',M(m,S(r/10,r/10,d/9)),mat);
  const cercle=(m,r,mat)=>objet('jonc',M(m,S(r/20)),mat);
  const lumiere=(phase)=>.12+.85*Math.pow(Math.max(0,cos(t*6.2-phase)),6)*(ease(3,5,t)-ease(12,14,t))+.63*prise()+.75*lien;
  const coque=[0,15,16][p.finition];
  const base=(x,y,z,a=0)=>M(T(x,y,z),Z(a),axes([0,0,-1],[1,0,0],[0,-1,0]));
  const poignet=base(u-76,v,h);
  const tube=X(-Math.PI/2);
  objet('bras',M(poignet,T(0,-242),S(.91,1,.82)),10);
  objet('manchette',M(poignet,T(0,-48),S(.95,1,.83)),coque);
  for(const [y,r,d,c] of [[-71,34,6,1],[-67,34,1.8,3],[-25,33,6,1],[-21,32,1,3],[-13,26,15,2],[-9,27,3,4],[-3,24,7,1]]){
    objet('axe',M(poignet,T(0,y),tube,S(r/10,r*.084,d/9)),c,0,lumiere(0));
  }
  for(let j=0;j<12;j++){
    const m=M(poignet,T(0,-47),S(.95,1,.83),Y(j*Math.PI/6),T(0,0,35));
    if(j%3===0){
      disque(m,9,3,1); cercle(M(m,T(0,0,1.6)),7,3);
      objet('axe',M(m,T(0,0,1.8),S(.52,.52,.1)),4,0,lumiere(-1));
    }else objet('pulpe',M(m,S(.21,1.3,.15)),3);
  }
  objet('pont',poignet,2);
  objet('paume',M(poignet,T(0,40)),1);
  for(const side of [0,Math.PI]){
    const b=M(poignet,T(0,40),Y(side));
    objet('plaque',M(b,T(0,0,10)),coque);
    for(const x of [-27,27])objet('vis',M(b,T(x,22,15),S(.62)),2);
    const m=M(b,T(0,-1,13));
    disque(m,18,4,1);cercle(M(m,T(0,0,2)),16.5,3);
    disque(M(m,T(0,0,2)),12.5,2,2);
    objet('jonc',M(m,T(0,0,3.2),S(.54)),4,0,lumiere(1));
    disque(M(m,T(0,0,3)),8.5,1.8,1);
    for(let j=0;j<5;j++)objet('pulpe',M(m,T(2.2*(j-2),0,4),S(.084,.11+.27*lumiere(j),.04)),4,0,lumiere(j));
  }
  function doigt(x,y,z,ls,w,angles,n){
    for(let j=0;j<ls.length;j++){
      const l=ls[j],a=angles[j],m=M(base(x,y,z,a),Y(n===4?Math.PI:0));
      const hinge=M(m,Y(Math.PI/2));
      disque(hinge,w*.89,w*1.94,1);
      for(const k of [-1,1]){
        const face=M(hinge,T(0,0,k*w*.98));
        disque(face,w*.74,w*.16,2);
        cercle(M(face,T(0,0,k*.08*w)),w*.59,3);
        disque(M(face,T(0,0,k*.08*w)),w*.39,.7,1);
        objet('vis',M(face,T(0,0,k*.11*w),S(w*.05)),2);
      }
      const b=M(m,T(0,l*.5));
      objet('phalange',M(b,S(w/9,(l-3)/33,w/9)),1);
      objet('coque',M(b,T(0,0,-w*.5),S(w/8.5,(l-4)/26,w/10)),coque);
      for(const side of [-1,1]){
        const flank=M(b,T(side*w*.87,0,-w*.09),Y(side*Math.PI/2));
        objet('pulpe',M(flank,S(.76,(l-10)/24,.23)),coque);
        objet('pulpe',M(flank,T(0,0,.78),S(.09,(l-14)/24,.067)),j?3:4,0,lumiere(2+n*.32));
      }
      // Ligne de commande gravée dans le patin, visible côté paume.
      const flash=Math.exp(-((t-5.3-j*.37-n*.18)**2)*7)+Math.exp(-((t-26.1-j*.37-n*.1)**2)*18);
      objet('pulpe',M(b,T(0,0,w*.63),S(w/8.7,(l-6)/24,w/9)),6,0,.04+.18*(prise(-n*.09)+lien)+1.4*flash);
      if(j===ls.length-1)objet('rotule',M(m,T(0,l-3),S(w*.087,.58,w*.089)),coque);
      x+=l*cos(a);y+=l*sin(a);
    }
    return [x,y,z];
  }
  let index;
  chaines.forEach(([z,a,b,c,w],i)=>{
    const ls=[a,b,c],f=prise(-i*.093);
    const angles=enrouler(0,49,ls,33.075+w*.96,-1).map((q,j)=>{
      const twitch=sin(5.1*t-i*.45)*.045*(ease(4,6,t)-ease(8,10,t));
      const repos=(1-avance)*(-.09*(j+1)-i*.035+twitch);
      const fin=i===0?-.04*j:-(.092*i+.213)*(j+1);
      return mix(mix(repos,fin,passage),q,f);
    });
    const pointe=doigt(u,v,h+z,ls,w,angles,i);
    if(!i)index=pointe;
  });
  const f=prise(.035), pouce=[37,27],a0=-Math.PI*.5+.24*f;
  const dx=-60+37*cos(a0),dy=30+37*sin(a0);
  const ang=enrouler(dx,dy,pouce,42.26,1).map((a,i)=>mix(-1.55+i*.42,a,f));
  // L'opposition du pouce inverse le côté de la pulpe.
  doigt(u-60,v-19,h+23,[37,...pouce],9.5,[a0,...ang],4);
  const tendresse=ease(21,27,t);
  // Les deux sommets extrêmes des index se rejoignent dans le même plan tangent.
  // Les décalages sont mesurés sur les maillages envoyés au GPU et vérifiés dans tests/cinema.cjs.
  const humain=M(T(p.course+225.87136+72*(1-tendresse)-souffle,-124.76844,135.316+souffle*.48),
    Y(-.34),axes([0,0,-1],[-1,0,0],[0,1,0]));
  objet('peau',humain,7,.16+.28*tendresse);
  objet('ongles',humain,8,.16+.28*tendresse);
  objet('bras',M(humain,T(0,-242),S(1.05,1,.82)),11);
  decor(objet);
  const cam=cadrer(t,p,gx,gz);
  cam.contact=plus(index,[2.83052,.28383,.49768]);
  return {lots,cam,verre:[gx,0,gz,p.eau],incl,index};
}
function decor(add){
  function box(x,y,z,sx,sy,sz,c,r=0){add('bloc',M(T(x,y,z),Z(r),S(sx,sy,sz)),c)}
  box(0,0,-30,1950,1280,60,5);
  box(0,1250,220,5000,50,2900,12);
  for(let i=-6;i<=6;i++){
    box(i*235,1130,350,221,50,950,13);
    box(i*235,1090,60,220,45,19,14);
  }
  for(const [x,y,r] of [[-348,400,.21],[782,460,-.4]]){
    add('axe',M(T(x,y,66),S(5.2,5.2,14.6)),16);
    add('orbe',M(T(x,y,127),S(1.32,1.32,1.1)),16);
    add('axe',M(T(x,y,173),S(2,2,6.6)),16);
    for(let j=0;j<19;j++){
      const b=M(T(x,y,196),Z(j*2.4+r),Y(.025*j+.12));
      add('axe',M(b,T(0,0,74),S(.15,.15,18)),9);
      add('orbe',M(b,T(0,0,140+63*sin(j*4)),Y(.72),S(.43,.11,1.26)),9);
    }
  }
  for(let j=0;j<4;j++)box(-142,460,9+17*j,187,115,16,j%2?14:11,j*.09);
}
function cadrer(t,p,gx,gz){
  const q=cameraAnimee(p,t);
  let cible,az,el,distance,champ,point=0,iris=1;
  if(p.objet){
    cible=[0,0,52];az=.22;el=.27;distance=310;champ=232;point=-20;
  }else if(t<9){
    const s=ease(1.1,8.9,t),r=ease(2,6,t);
    cible=[-12-58*s,14,85-10*s];
    az=-.37+.65*s;el=.235+.105*s;distance=243+80*s;champ=140+112*s;
    point=-35+64*r;iris=1.08;
  }else if(t<21.5){
    const s=ease(9,21.5,t),monte=ease(13,16,t)-ease(17,21,t);
    cible=[gx-30+12*s,2,gz*.8+54];az=.89-1.11*s;el=.45-.36*monte-.16*s;
    distance=346+58*monte;champ=298+35*monte-29*s;point=-24-8*s;
  }else{
    const s=ease(21.5,27.7,t),r=ease(26,32,t);
    cible=[gx-55+115*s,5-88*s,65+42*s];az=.26-.47*s+.13*r;el=.41-.34*s+.1*r;
    distance=352-83*s+45*r;champ=317-170*s+35*r;point=-27+26*s;iris=1.05;
  }
  az+=q.angle*rad;el+=q.site*rad;
  const dir=[-sin(az)*cos(el),cos(az)*cos(el),-sin(el)];
  const oeil=plus(cible,fois(dir,-distance)),droite=[cos(az),sin(az),0];
  const haut=cross(droite,dir);
  const a=(q.soleil+34)*rad,soleil=unit([sin(a),cos(a),.8]);
  return {oeil,dir,droite,haut,soleil,cible,contact:[0,0,-2000],champ:champ/distance/q.focale,
    point:distance+point+q.point,iris:iris*q.iris,expo:q.expo,chaleur:p.chaleur};
}
