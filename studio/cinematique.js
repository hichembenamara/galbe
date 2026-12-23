// Les chaînes rigides sont résolues dans le repère du parent de l'épaule.
// Les résultats sont des pistes ordinaires, éditables et exportables en GLB.
function cinematiqueScene(scene,etape){
  const {objet,coude,bout,plan='xy',sens=1,cadence=30,cibles,limites,remplacer=false}=etape;
  const exiger=(ok,texte)=>{if(!ok)throw Error('Cinématique — '+texte)};
  const vec=v=>Array.isArray(v)&&v.length===3&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e6);
  const axes={xy:[0,1,2,1],xz:[0,2,1,-1],yz:[1,2,0,1]};
  exiger(typeof plan==='string'&&Object.hasOwn(axes,plan)&&[1,-1].includes(sens),'plan xy, xz ou yz et sens +1 ou −1 attendus.');
  exiger(Number.isInteger(cadence)&&cadence>=1&&cadence<=60&&typeof remplacer==='boolean','cadence entière de 1 à 60 et remplacement booléen attendus.');
  const [u,v,w,signe]=axes[plan];
  const [a,b,c]=[objet,coude,bout].map(id=>scene.objets.find(o=>o.id===id));
  exiger(a&&b&&c&&b.parent===a.id&&c.parent===b.id,'indiquer trois objets parentés épaule → coude → bout.');
  exiger(remplacer||!a.cles.length&&!b.cles.length,'des clés existent déjà. Préciser remplacer pour les remplacer.');
  exiger([a,b].every(o=>o.s.every(x=>x===1)&&o.r[u]===0&&o.r[v]===0),'les deux articulations doivent être planes et à échelle unitaire.');
  exiger([b,c].every(o=>o.p[u]>0&&o.p[v]===0&&o.p[w]===0)&&c.cles.every(k=>k.p.every((x,j)=>x===c.p[j])),
    'les deux segments doivent suivre l’axe local +'+('XYZ'[u])+' avec des longueurs fixes.');
  exiger(limites===undefined||Array.isArray(limites)&&limites.length===2&&limites.every(l=>Array.isArray(l)&&l.length===2&&
    l.every(x=>Number.isFinite(x)&&Math.abs(x)<=36000)&&l[0]<=l[1]),'deux paires de butées en degrés attendues.');
  exiger(Array.isArray(cibles)&&cibles.length>=1&&cibles.length<=301,'de 1 à 301 cibles attendues.');
  const l1=b.p[u],l2=c.p[u],eps=1e-9*Math.max(l1,l2),degres=180/Math.PI;
  const phases=[a.r[w],b.r[w]],cles=[[],[]];
  let erreurMax=0;
  function resoudre(t,x,y){
    const d=Math.hypot(x,y);
    exiger(d>eps&&d>=Math.abs(l1-l2)-eps&&d<=l1+l2+eps,'cible hors de portée ou singulière à '+t+' s.');
    const beta=sens*Math.acos(Math.min(1,Math.max(-1,(d*d-l1*l1-l2*l2)/(2*l1*l2))));
    const alpha=Math.atan2(y,x)-Math.atan2(l2*Math.sin(beta),l1+l2*Math.cos(beta));
    for(let i=0;i<2;i++){
      const joint=i?b:a;
      const r=[...joint.r],angle=signe*degres*(i?beta:alpha);
      let tour=Math.round((phases[i]-angle)/360);
      if(limites){
        const [min,max]=limites[i];
        const bas=Math.ceil((min-angle-1e-8)/360),haut=Math.floor((max-angle+1e-8)/360);
        exiger(bas<=haut,'butée de '+joint.nom+' dépassée à '+t+' s.');
        if(!cles[i].length)tour=Math.max(bas,Math.min(haut,tour));
        exiger(tour>=bas&&tour<=haut,'trajectoire incompatible avec les butées de '+joint.nom+'.');
      }
      r[w]=phases[i]=angle+360*tour;
      cles[i].push({t,p:[...joint.p],r,s:[...joint.s]});
    }
    const m=phases[0]*signe/degres,n=m+phases[1]*signe/degres;
    erreurMax=Math.max(erreurMax,Math.hypot(l1*Math.cos(m)+l2*Math.cos(n)-x,l1*Math.sin(m)+l2*Math.sin(n)-y));
  }
  for(let i=0;i<cibles.length;i++){
    const cible=cibles[i],avant=cibles[i-1];
    exiger(cible&&Object.keys(cible).length===2&&vec(cible.p)&&Number.isFinite(cible.t)&&cible.t>=0&&cible.t<=10&&
      (!avant||cible.t-avant.t>=1e-4),'positions XYZ et temps croissants de 0 à 10 s attendus.');
    const {p,t}=cible;
    exiger(Math.abs(p[w]-a.p[w])<=eps,'cible hors du plan de travail.');
    const x=p[u]-a.p[u],y=p[v]-a.p[v];
    if(!i){resoudre(t,x,y);continue}
    const dx=p[u]-avant.p[u],dy=p[v]-avant.p[v];
    // Refuser une traversée de la zone inaccessible même entre deux échantillons.
    const h=Math.min(1,Math.max(0,(x*dx+y*dy)/(dx*dx+dy*dy||1)));
    const proche=Math.hypot(x-h*dx,y-h*dy);
    exiger(proche>eps&&proche>=Math.abs(l1-l2)-eps,'le trajet traverse une zone hors de portée.');
    const dt=t-avant.t,n=Math.max(1,Math.ceil(dt*cadence-1e-9));
    exiger(cles[0].length+n<=301,'plus de 301 clés. Réduire la cadence.');
    for(let j=1;j<=n;j++)resoudre(j===n?t:avant.t+dt*j/n,x-dx*(1-j/n),y-dy*(1-j/n));
  }
  const objets=scene.objets.map(o=>o===a||o===b?{...o,cles:cles[o===a?0:1]}:o);
  return {objets,rapport:{coude,bout,plan,sens,cles:cles[0].length,erreurAuxClesMm:erreurMax}};
}

// Copier ou borner des canaux locaux aux temps des clés des objets concernés.
function contraindreScene(scene,o,etape){
  const {source,canal,axes='xyz',influence=1,min,max,decalage=0,facteur=1}=etape;
  const autre=scene.objets.find(x=>x.id===source);
  if(canal!=='s'&&(o.attache||autre?.attache))
    throw Error('Détacher la pièce à la pose voulue avant de contraindre sa position ou sa rotation.');
  if(!['p','r','s'].includes(canal)||typeof axes!=='string'||!/^[xyz]{1,3}$/.test(axes)||new Set(axes).size!==axes.length)
    throw Error('Canal p, r ou s et axes x, y, z distincts attendus.');
  if(source!==undefined&&(!autre||autre===o)||source===undefined&&(min===undefined&&max===undefined||decalage!==0||facteur!==1))
    throw Error('Indiquer un autre objet source ou des butées.');
  if(![influence,decalage,facteur].every(Number.isFinite)||influence<0||influence>1||
      min!==undefined&&!Number.isFinite(min)||max!==undefined&&!Number.isFinite(max)||min>max)
    throw Error('Butées, influence, facteur ou décalage invalides.');
  const temps=[...new Set([...o.cles,...(autre?.cles||[])].map(k=>k.t))].sort((a,b)=>a-b);
  if(temps.length>301)throw Error('La contrainte produirait plus de 301 clés.');
  function calcul(t){
    const {p,r,s}=poseScene(o,t),resultat={t,p:[...p],r:[...r],s:[...s]};
    const cible=autre&&poseScene(autre,t)[canal],v=resultat[canal];
    for(const axe of axes){
      const j='xyz'.indexOf(axe),x=cible?cible[j]*facteur+decalage:v[j];
      const y=Math.min(max??Infinity,Math.max(min??-Infinity,x));
      v[j]+=influence*(y-v[j]);
    }
    return resultat;
  }
  if(temps.length)return {...o,cles:temps.map(calcul)};
  return {...o,[canal]:calcul(0)[canal]};
}
