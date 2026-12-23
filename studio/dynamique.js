// Les centres et rayons des enveloppes sont exprimés en millimètres dans la scène.
function dynamiqueScene(scene,etape){
  const exiger=(ok,msg)=>{if(!ok)throw Error('Dynamique — '+msg)};
  const champs=(o,noms)=>o&&Object.prototype.toString.call(o)==='[object Object]'&&
    Object.keys(o).every(k=>noms.includes(k)&&o[k]!==undefined);
  const nombre=(x,min,max)=>Number.isFinite(x)&&x>=min&&x<=max;
  const vec=(v,max)=>Array.isArray(v)&&v.length===3&&Array.from(v).every(x=>nombre(x,-max,max));
  exiger(champs(etape,['action','corps','duree','cadence','gravite','sol','remplacer'])&&etape.action==='dynamique',
    'champs de l’étape invalides.');
  const {corps,duree=2,cadence=30,gravite=[0,0,-9810],sol=0,remplacer=false}=etape;
  exiger(Array.isArray(corps)&&corps.length>=1&&corps.length<=16,'de 1 à 16 corps attendus.');
  exiger(nombre(duree,.001,10)&&Number.isInteger(cadence)&&nombre(cadence,1,60)&&typeof remplacer==='boolean',
    'durée de 0,001 à 10 s, cadence entière de 1 à 60 et remplacement booléen attendus.');
  exiger(vec(gravite,1e5)&&(sol===null||nombre(sol,-1e6,1e6)),'gravité ou hauteur du sol invalide.');
  const intervalles=Math.max(1,Math.ceil(duree*cadence-1e-9));
  exiger(intervalles<=300,'plus de 301 clés. Réduire la durée ou la cadence.');
  const sousPas=Math.max(1,Math.ceil(240*duree/intervalles-1e-9));
  const pas=intervalles*sousPas,dt=duree/pas,ids=new Set();
  const etats=Array.from(corps,c=>{
    exiger(champs(c,['objet','rayon','masse','vitesse','rebond']),'champs du corps invalides.');
    const {objet,rayon,masse=1,vitesse=[0,0,0],rebond=.5}=c;
    exiger(Number.isSafeInteger(objet)&&!ids.has(objet),'identifiant de corps invalide ou répété.');
    const o=scene.objets.find(x=>x.id===objet);
    exiger(o?.parent===0,'un objet racine existant est requis pour chaque corps.');
    exiger(nombre(rayon,.001,1e6)&&nombre(masse,.001,1e6)&&vec(vitesse,1e5)&&nombre(rebond,0,1),
      'rayon, masse, vitesse ou rebond invalide.');
    exiger(remplacer||!o.cles.length,'des clés existent déjà. Préciser remplacer pour les remplacer.');
    const p=[...o.p];
    exiger(sol===null||p[2]>=sol+rayon-1e-9,'un corps pénètre dans le sol au départ.');
    ids.add(objet);
    return {o,p,v:[...vitesse],rayon,invMasse:1/masse,rebond,cles:[]};
  }).sort((a,b)=>a.o.id-b.o.id);
  const paires=etats.flatMap((a,i)=>etats.slice(i+1).map(b=>[a,b]));
  for(const [a,b] of paires)
    exiger(Math.hypot(...a.p.map((x,j)=>x-b.p[j]))>=a.rayon+b.rayon-1e-9,'des corps se chevauchent au départ.');

  let impactsSol=0,impactsCorps=0;
  function contactSol(a){
    if(sol===null||a.p[2]>sol+a.rayon)return;
    a.p[2]=sol+a.rayon;
    if(a.v[2]>=0)return;
    const vitesse=-a.v[2];
    // Éteindre les rebonds plus faibles que la vitesse acquise en un pas de chute.
    a.v[2]=vitesse<=Math.max(0,-gravite[2])*dt+1e-9?0:a.rebond*vitesse;
    if(vitesse>Math.max(0,-gravite[2])*dt+1e-9)impactsSol++;
  }
  function contactCorps(a,b){
    const d=b.p.map((x,j)=>x-a.p[j]),distance=Math.hypot(...d),penetration=a.rayon+b.rayon-distance;
    if(penetration<0)return;
    exiger(distance>0,'centres confondus pendant la simulation.');
    const n=d.map(x=>x/distance),inv=a.invMasse+b.invMasse;
    const vitesse=n.reduce((s,x,j)=>s+x*(b.v[j]-a.v[j]),0);
    const correction=penetration/inv;
    const impulsion=vitesse<-1e-9?-(1+Math.min(a.rebond,b.rebond))*vitesse/inv:0;
    for(let j=0;j<3;j++){
      a.p[j]-=correction*a.invMasse*n[j];
      b.p[j]+=correction*b.invMasse*n[j];
      a.v[j]-=impulsion*a.invMasse*n[j];
      b.v[j]+=impulsion*b.invMasse*n[j];
    }
    if(impulsion)impactsCorps++;
  }
  function enregistrer(t){
    for(const a of etats)a.cles.push({t,p:[...a.p],r:[...a.o.r],s:[...a.o.s]});
  }
  enregistrer(0);
  for(let i=1;i<=pas;i++){
    for(const a of etats){
      const d=a.v.map((v,j)=>(v+gravite[j]*dt/2)*dt);
      // shortcut: les contacts sont détectés en fin de pas, passer à un calcul continu pour les chocs rasants.
      exiger(Math.hypot(...d)<=a.rayon/2,'déplacement trop grand pour le rayon en un pas.');
      for(let j=0;j<3;j++){
        a.p[j]+=d[j];
        a.v[j]+=gravite[j]*dt;
      }
    }
    for(let tour=0;tour<4;tour++){
      for(const [a,b] of paires)contactCorps(a,b);
      for(const a of etats)contactSol(a);
    }
    exiger(etats.every(a=>vec(a.p,1e6)),'un corps sort des limites de la scène.');
    if(i%sousPas===0)enregistrer(i===pas?duree:i*duree/pas);
  }
  const pistes=new Map(etats.map(a=>[a.o,a.cles]));
  return {objets:scene.objets.map(o=>pistes.has(o)?{...o,cles:pistes.get(o)}:o),
    rapport:{corps:etats.map(a=>a.o.id),cles:intervalles+1,pas,impactsSol,impactsCorps}};
}
