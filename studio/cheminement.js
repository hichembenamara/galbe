// L'ordre de visite fait partie du rapport. Seul le masque persiste dans la base.
function selectionTrajet(o,e,compter,champs){
  champs(e,['action','objet','nom','mode','depart','arrivee','attendu','remplacer','tube'],'le trajet');
  const {mode='aretes',depart,arrivee,remplacer=false}=e;
  if(!['aretes','sommets'].includes(mode)||typeof remplacer!=='boolean')throw Error('Mode ou option remplacer invalide pour le trajet.');
  return enregistrerSelection(o,e,nomAttribut(e.nom),mode,compter,(_,valeurs)=>{
    const {longueurMm,sommets}=trajetRattle(o.base,depart,arrivee);
    compter(12*sommets.length);
    // Associer chaque paire consécutive à l'indice de la première demi-arête.
    const rang=new Int32Array(o.base.pos.length/3);
    sommets.forEach((v,i)=>{rang[v]=i+1});
    const aretes=Array(sommets.length-1).fill(-1),topo=topologieElements(o.base).aretes;
    for(let i=0;i<topo.length;i+=2){
      const a=rang[topo[i]],b=rang[topo[i+1]];
      if(a&&b&&Math.abs(a-b)===1)aretes[Math.min(a,b)-1]=i/2;
    }
    if(aretes.includes(-1))throw Error('Trajet discontinu sur la base.');
    for(const i of mode==='aretes'?aretes:sommets)valeurs[i]=1;
    return {depart,arrivee,longueurMm,sommets,aretes};
  });
}
