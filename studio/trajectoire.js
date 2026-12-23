// Les positions et les tangentes sont exprimées dans le repère du parent.
function trajectoireScene(scene,etape){
  const exiger=(ok,texte)=>{if(!ok)throw Error('Trajectoire — '+texte)};
  const champs=['action','objet','points','duree','cadence','orienter','remplacer','debut','fin'];
  exiger(etape&&Object.prototype.toString.call(etape)==='[object Object]'&&etape.action==='trajectoire'&&
    Object.keys(etape).every(k=>champs.includes(k)),'étape trajectoire ou champ invalide.');
  const {objet,points,duree=2,cadence=30,orienter=false,remplacer=false}=etape;
  const o=scene.objets.find(x=>x.id===objet);
  exiger(o,'objet introuvable.');
  exiger(typeof orienter==='boolean'&&typeof remplacer==='boolean','orienter et remplacer doivent être booléens.');
  exiger(remplacer||!o.cles.length,'des clés existent déjà. Préciser remplacer pour les remplacer.');
  exiger(Number.isFinite(duree)&&duree>0&&duree<=10&&Number.isInteger(cadence)&&cadence>=1&&cadence<=60,
    'durée strictement positive jusqu’à 10 s et cadence entière de 1 à 60 attendues.');
  const intervalles=Math.ceil(duree*cadence);
  exiger(intervalles<=300,'plus de 301 clés. Réduire la cadence.');
  const {debut=0,fin=1}=etape,degres=180/Math.PI;
  let rail;
  try{rail=railRattle(points,intervalles+1,[0,0,0],0,debut,fin)}
  catch(e){throw Error('Trajectoire — '+e.message)}
  const {reperes,longueurMm}=rail;
  const proche=(angle,reference)=>angle+360*Math.round((reference-angle)/360);
  let [roulis,tangage,lacet]=o.r;
  // Réduire le point de départ pour conserver une marge sous la limite des angles Galbe.
  tangage%=360;
  lacet%=360;
  function rotation(i){
    const x=reperes[i+9],y=reperes[i+10],z=reperes[i+11],h=Math.hypot(x,y);
    const cibleT=-Math.atan2(z,h)*degres,cibleL=h>Math.abs(z)*1e-12?Math.atan2(y,x)*degres:lacet;
    const t=proche(cibleT,tangage),l=proche(cibleL,lacet);
    // Les deux couples orientent +X à l'identique. Choisir le plus proche aux pôles.
    const autreT=proche(180-cibleT,tangage),autreL=proche(cibleL+180,lacet);
    if(Math.hypot(autreT-tangage,autreL-lacet)<Math.hypot(t-tangage,l-lacet)){
      tangage=autreT;lacet=autreL;
    }else{
      tangage=t;lacet=l;
    }
    return [roulis,tangage,lacet];
  }

  const cles=[];
  for(let i=0;i<=intervalles;i++){
    const j=i*12,p=Array.from(reperes.subarray(j,j+3));
    cles.push({t:duree*(i/intervalles),p,r:orienter?rotation(j):[...o.r],s:[...o.s]});
  }
  const objets=scene.objets.map(x=>x===o?{...o,cles}:x);
  return {objets,rapport:{cles:cles.length,duree,longueurMm:longueurMm*(fin-debut),orienter}};
}
