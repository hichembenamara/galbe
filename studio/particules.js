// Salve au centre du modèle. Coordonnées en mm, angles en degrés, masse unitaire.
function particulesScene(scene,etape,attribuer,compter){
  const exiger=(ok,msg)=>{if(!ok)throw Error('Particules — '+msg)};
  const borne=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
  const vec=(v,max)=>Array.isArray(v)&&v.length===3&&Array.from(v).every(x=>borne(x,-max,max));
  const champs=['action','objet','nombre','graine','rayon','duree','cadence','vitesse','dispersion','rotation','gravite','sol','rebond'];
  exiger(etape?.action==='particules'&&Object.keys(etape).every(k=>champs.includes(k)&&etape[k]!==undefined),
    'champs de l’étape invalides.');
  const {objet,nombre,graine,rayon,duree=2,cadence=30,vitesse=[0,0,0],dispersion=0,rotation=180,
    gravite=[0,0,-9810],sol=0,rebond=.5}=etape;
  const source=scene.objets.find(o=>o.id===objet);
  exiger(Number.isSafeInteger(objet)&&source?.parent===0,'un modèle racine existant est requis.');
  exiger(!scene.objets.some(o=>o.generateur?.ids.includes(objet)),'détacher le graphe du modèle.');
  exiger(!source.cles.length&&!source.mouvement&&!source.squelette&&!source.formes&&!source.pile.length,
    'modèle statique requis, sans clés, mixage, squelette, formes ni pile.');
  exiger(Number.isInteger(nombre)&&nombre>=1&&scene.objets.length+nombre<=64,'limite de 64 objets avec le modèle.');
  exiger(Number.isInteger(graine)&&borne(graine,0,0xffffffff),'graine entière de 0 à 4294967295 attendue.');
  exiger(borne(duree,.001,10)&&Number.isInteger(cadence)&&borne(cadence,1,60),'durée ou cadence invalide.');
  const intervalles=Math.ceil(duree*cadence-1e-9);
  exiger(intervalles<=300,'plus de 301 clés par particule.');
  exiger(vec(vitesse,1e5)&&vec(gravite,1e5)&&borne(dispersion,0,1e5)&&borne(rotation,0,3600),
    'vitesse, gravité, dispersion ou rotation invalide.');
  exiger(borne(rayon,.001,1e6)&&(sol===null||borne(sol,-1e6,1e6))&&borne(rebond,0,1),
    'rayon de collision explicite, sol ou rebond invalide.');
  const plan=sol===null?null:sol+rayon;
  exiger(plan===null||source.p[2]>=plan,'le modèle pénètre dans le sol au départ.');
  for(const [cle,limite] of [['faces',200000],['pos',300000]]){
    const total=scene.objets.reduce((n,o)=>n+o.base[cle].length/3,0);
    exiger(total+nombre*source.base[cle].length/3<=limite,'budget de sommets ou triangles dépassé.');
  }
  compter(nombre*((source.base.faces.length+source.base.pos.length)/3+intervalles+1));

  let etat=graine;
  function alea(amplitude){
    etat=(Math.imul(1664525,etat)+1013904223)>>>0;
    return (2*etat/4294967296-1)*amplitude;
  }
  const az=gravite[2];
  function premierImpact(z,v){
    if(plan===null)return Infinity;
    const h=z-plan;
    if(h===0&&v<0)return 0;
    if(v>=0&&az>=0)return Infinity;
    const discriminant=v*v-2*az*h;
    if(discriminant<=0)return Infinity;
    const choc=Math.sqrt(discriminant);
    // Rationaliser la racine en descente évite la perte de précision pour un sol très proche.
    return v<=0?2*h/(choc-v):(v+choc)/-az;
  }
  function energie(p,v){
    return v.reduce((e,x,j)=>e+x*x/2-gravite[j]*p[j],0);
  }
  const objets=scene.objets.map(o=>o===source?{...o,visible:false}:o);
  const rapport={ids:[],nombre,graine,cles:intervalles+1,impactsSol:0,energieInitiale:0,energieFinale:0};
  for(let i=0;i<nombre;i++){
    const v=vitesse.map(x=>x+alea(dispersion)),spin=source.r.map(()=>alea(rotation)),cles=[];
    let depart=0,z=source.p[2],vz=v[2],auSol=plan!==null&&z===plan&&vz===0&&az<=0;
    let impact=premierImpact(z,vz);
    rapport.energieInitiale+=energie(source.p,v);
    for(let k=0;k<=intervalles;k++){
      const t=k===intervalles?duree:k*duree/intervalles;
      while(impact<=t+8*Number.EPSILON*Math.max(1,t)){
        exiger(++rapport.impactsSol<=65536,'trop de contacts dans cette salve.');
        compter(1);
        vz=rebond*(z===plan?Math.abs(vz):Math.sqrt(vz*vz-2*az*(z-plan)));
        z=plan;
        depart=Math.min(impact,t);
        // shortcut: sous 10⁻⁸ mm de hauteur, arrêter les rebonds dissipatifs, affiner pour une autre unité.
        auSol=az<=0&&(vz===0||(az<0&&rebond<1&&vz*vz/(-2*az)<1e-8));
        if(auSol)vz=0;
        impact=!auSol&&az<0?depart-2*vz/az:Infinity;
      }
      const dt=t-depart;
      const p=source.p.map((x,j)=>x+(v[j]+gravite[j]*t/2)*t);
      p[2]=auSol?plan:z+(vz+az*dt/2)*dt;
      if(plan!==null)p[2]=Math.max(plan,p[2]);
      const r=source.r.map((x,j)=>x+spin[j]*t);
      exiger(vec(p,1e6)&&vec(r,36000),'pose hors des limites de la scène.');
      cles.push({t,p,r,s:[...source.s]});
      if(k===intervalles)rapport.energieFinale+=energie(p,[v[0]+gravite[0]*t,v[1]+gravite[1]*t,auSol?0:vz+az*dt]);
    }
    const id=attribuer(objets);
    objets.push({...source,id,nom:source.nom.slice(0,64)+' · '+(i+1),visible:true,cles});
    rapport.ids.push(id);
  }
  return {objets,rapport};
}
