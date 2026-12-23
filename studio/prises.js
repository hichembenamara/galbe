function nomPriseValide(nom){
  return typeof nom==='string'&&nom.length<=64&&nom.trim().length>0;
}

function verifierPrise(prise){
  function champs(o,attendus){
    if(!o||typeof o!=='object'||Array.isArray(o)||Object.keys(o).length!==attendus.length||
      !attendus.every(k=>Object.hasOwn(o,k)))throw Error('Champs de prise invalides.');
  }
  champs(prise,['galbePrise','nom','duree','os']);
  const {nom,duree,os}=prise;
  if(prise.galbePrise!==1||!nomPriseValide(nom)||!Number.isFinite(duree)||duree<0||duree>10)
    throw Error('Version, nom ou durée de prise invalide.');
  if(!Array.isArray(os)||os.length<1||os.length>64)throw Error('Prise de 1 à 64 os attendue.');
  const grille=os[0]?.cles;
  if(!Array.isArray(grille)||grille.length<(duree?2:1)||grille.length>(duree?301:1)||
    grille.length*os.length>4096)throw Error('Nombre de clés de prise hors limites.');
  if(grille[0]?.t!==0||grille.at(-1)?.t!==duree)throw Error('Bornes de la grille de prise invalides.');
  const rig=[];
  for(const b of os){
    champs(b,['nom','parent','tete','queue','cles']);
    if(!Array.isArray(b.cles)||b.cles.length!==grille.length)throw Error('Grille de prise incohérente.');
    for(const [i,c] of b.cles.entries()){
      champs(c,['t','r']);
      if(c.t!==grille[i].t)throw Error('Grille de prise incohérente.');
      if(!Array.isArray(c.r)||c.r.length!==3||c.r.includes(undefined))throw Error('Rotation de prise invalide.');
    }
    rig.push({...b,rayon:1});
  }
  return verifierOs({os:rig,ik:[],exposant:1});
}

function capturerPrise(o,{nom,temps=0,fin=temps,cadence=30}){
  if(!nomPriseValide(nom))throw Error('Nom de prise attendu (1 à 64 caractères).');
  if(!Number.isFinite(temps)||!Number.isFinite(fin)||temps<0||fin<temps||fin>10||
    !Number.isInteger(cadence)||cadence<1||cadence>30)throw Error('Intervalle ou cadence de prise invalide.');
  const source=o?.squelette?.os;
  if(!Array.isArray(source)||source.length<1||source.length>64)throw Error('Squelette de 1 à 64 os attendu.');
  const duree=fin-temps,n=duree?Math.max(1,Math.ceil(duree*cadence-1e-10)):0;
  if((n+1)*source.length>4096)throw Error('Prise de plus de 4 096 clés. Réduire la durée ou la cadence.');
  const os=source.map(b=>({nom:b.nom,parent:b.parent,tete:b.tete.slice(),queue:b.queue.slice(),cles:[]}));
  for(let i=0;i<=n;i++){
    const t=i===n?duree:i*duree/n;
    const {poses}=poseOs(o,i===n?fin:temps+t);
    for(const [j,b] of os.entries())b.cles.push({t,r:anglesQuaternion(poses[j].q,b.cles.at(-1)?.r)});
  }
  const prise={galbePrise:1,nom,duree,os};
  verifierPrise(prise);
  return prise;
}
