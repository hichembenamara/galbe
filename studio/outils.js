// Recherche commune à l’atelier et à la commande autonome.
function outilsGalbe(texte=''){
  const fiches=/*FICHES*/[];
  const normaliser=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const mots=normaliser(texte.trim()).split(/\s+/);
  return fiches.filter(({usage,raccourcis,options})=>{
    const contenu=normaliser([usage,raccourcis,JSON.stringify(options)].join(' '));
    return mots.every(m=>contenu.includes(m));
  });
}
