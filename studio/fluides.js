// Les validations précèdent la conversion des paramètres entiers par WebAssembly.
function construireFluide(q,id,nom,champs,compter){
  const {action,n,pas,taille}=q,liquide=action==='liquide';
  const options=liquide?['poses','hauteur','apport','source','duree']:['vent','turbulence','seuil','graine'];
  champs(q,['action','nom','n','pas','taille',...options],action);
  const borne=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
  const entier=(v,min,max)=>Number.isInteger(v)&&borne(v,min,max);
  const vecteur=(v,k)=>Array.isArray(v)&&v.length===k&&Array.from(v).every(Number.isFinite);
  if(!entier(n,liquide?6:12,48)||!entier(pas,1,liquide?1200:300)||!borne(taille,.001,1e6))
    throw Error('Dimensions de grille, taille ou nombre de pas invalides.');
  if(liquide){
    if(!entier(q.poses,1,8)||pas%q.poses||!borne(q.duree,.001,10)||!borne(q.hauteur,.001,1e6)||
       !borne(q.apport,0,1e18)||!vecteur(q.source,2)||q.source.some(v=>Math.abs(v)>taille/2))
      throw Error('Liquide — vérifier les poses, la durée, la hauteur, le volume et la source dans le bac.');
    compter((n+1)**2*(pas+q.poses+1));
  }else{
    if(!entier(q.graine,0,0xffffffff)||!borne(q.turbulence,0,1)||!vecteur(q.vent,3)||
       !Number.isFinite(q.seuil)||q.seuil<=0)
      throw Error('Fumée — vérifier la graine, la turbulence, le vent et le seuil de densité.');
    compter(n**3*(pas+1));
  }
  const {base,bilan,z}=calculerFluide(q),objet=objetScene(id,nom,base);
  if(!liquide){
    const [injectee,restante,perdue,erreurMax]=bilan;
    return {objet,rapport:{n,pas,injectee,restante,perdue,erreurMax}};
  }
  const [initialMm3,finalMm3,erreurMaxMm3,hauteurMaxMm]=bilan;
  const rapport={n,pas,poses:q.poses,initialMm3,finalMm3,erreurMaxMm3,hauteurMaxMm};
  // Le dessus est le premier plan du maillage, la jupe et le fond partagent ses bords.
  const indices=Uint32Array.from({length:(n+1)**2},(_,i)=>i);
  const formes=Array.from({length:q.poses},(_,k)=>{
    const delta=new Float64Array(3*indices.length),debut=k*base.pos.length/3;
    for(let i=0;i<indices.length;i++)delta[3*i+2]=z[debut+i]-base.pos[3*i+2];
    return {nom:'Niveau '+(k+1),indices,delta,poids:k===q.poses-1?1:0};
  });
  return {objet:animerFormes(objet,formes,'Remplissage',q.duree),rapport};
}
