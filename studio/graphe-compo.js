'use strict';

function composerGraphe(p,graphe,verifier=false){
  const exiger=(condition,raison)=>{if(!condition)throw Error('Graphe de composition : '+raison+'.');};
  const objet=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
  const nombre=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
  const triplet=(v,max)=>Array.isArray(v)&&v.length===3&&[0,1,2].every(c=>nombre(v[c],0,max));
  const identifiant=v=>typeof v==='string'&&v.length<=64&&/^[A-Za-z][A-Za-z0-9_-]*$/.test(v);
  const champs=(o,cles)=>objet(o)&&Object.keys(o).length===cles.length&&cles.every(k=>Object.hasOwn(o,k));

  exiger(typeof verifier==='boolean','mode de vérification invalide');
  exiger(p?.meta?.hdr===true,'passes HDR requises');
  const {largeur,hauteur,echantillons:N,transparent,matieres}=p.meta,n=largeur*hauteur;
  exiger(Number.isInteger(largeur)&&nombre(largeur,1,1600)&&Number.isInteger(hauteur)&&nombre(hauteur,1,1200)&&
    [1,4,12,96].includes(N)&&typeof transparent==='boolean','dimensions ou échantillonnage invalides');
  exiger(champs(graphe,['noeuds','sortie'])&&Array.isArray(graphe.noeuds)&&
    nombre(graphe.noeuds.length,1,32)&&identifiant(graphe.sortie),'1 à 32 nœuds et une sortie requis');
  const schema={
    debruiter:['entree','seuilMm'],composee:[],premier:[],fond:[],uni:['rgb','alpha'],exposition:['entree','il'],
    balance:['entree','gains'],brume:['entree','debut','fin','rgb'],
    melanger:['a','b','facteur'],sur:['dessus','dessous'],lueur:['entree','seuil','rayon','force']
  };
  const noeuds=new Map(),liens=new Map();
  for(const v of graphe.noeuds){
    exiger(objet(v)&&identifiant(v.id)&&!noeuds.has(v.id),'identifiant de nœud invalide ou dupliqué');
    const masque=v.type==='isoler'&&(Object.hasOwn(v,'objet')?'objet':'matiere');
    exiger(typeof v.type==='string'&&(masque||Object.hasOwn(schema,v.type)),'type de nœud inconnu');
    const options=masque?['entree',masque]:schema[v.type];
    exiger(champs(v,['id','type',...options]),'champs invalides pour '+v.id);
    let valide=true;
    switch(v.type){
      case 'debruiter': valide=nombre(v.seuilMm,1e-6,1e6);break;
      case 'uni': valide=triplet(v.rgb,65504)&&nombre(v.alpha,0,1);break;
      case 'exposition': valide=nombre(v.il,-16,16);break;
      case 'balance': valide=triplet(v.gains,16);break;
      case 'brume': valide=nombre(v.debut,0,Infinity)&&Number.isFinite(v.fin)&&v.fin>v.debut&&triplet(v.rgb,65504);break;
      case 'isoler':
        valide=Number.isInteger(v[masque])&&v[masque]>0&&Array.isArray(matieres)&&
          (masque==='objet'?matieres.some(m=>m.objet===v.objet):v.matiere<=matieres.length);break;
      case 'melanger': valide=nombre(v.facteur,0,1);break;
      case 'lueur': valide=nombre(v.seuil,0,65504)&&Number.isInteger(v.rayon)&&nombre(v.rayon,1,64)&&nombre(v.force,0,16);break;
    }
    exiger(valide,'paramètres invalides pour '+v.id);
    const refs=options.includes('entree')?[v.entree]:v.type==='sur'?[v.dessus,v.dessous]:v.type==='melanger'?[v.a,v.b]:[];
    exiger(refs.every(identifiant),'référence invalide pour '+v.id);
    noeuds.set(v.id,v);liens.set(v.id,refs);
  }

  const ordre=[],etat=new Map();
  function visiter(id){
    exiger(noeuds.has(id),'référence inconnue '+id);
    exiger(etat.get(id)!==1,'cycle au nœud '+id);
    if(etat.get(id)===2)return;
    etat.set(id,1);
    for(const ref of liens.get(id))visiter(ref);
    etat.set(id,2);ordre.push(id);
  }
  visiter(graphe.sortie);
  const utiles=ordre.slice();
  for(const id of noeuds.keys())visiter(id); // Contrôler aussi les branches déconnectées.
  const usages=new Map();
  const passesLueur=rayon=>rayon>=3?3:1;
  let travail=0;
  for(const id of utiles){
    for(const ref of liens.get(id))usages.set(ref,(usages.get(ref)??0)+1);
    const v=noeuds.get(id);
    travail+=n*(v.type==='debruiter'?12:v.type==='lueur'?3+2*passesLueur(v.rayon):1);
  }
  exiger(travail<=96e6,'budget de calcul dépassé');
  const restants=new Map(usages);
  let vivants=0;
  for(const id of utiles){
    vivants++;
    const maximum=vivants+(noeuds.get(id).type==='lueur'?1:0);
    exiger(maximum*16*n<=160*1024*1024,'budget mémoire dépassé');
    for(const ref of liens.get(id)){
      restants.set(ref,restants.get(ref)-1);
      if(!restants.get(ref))vivants--;
    }
  }
  if(verifier)return {noeuds:noeuds.size,travail};
  for(const plan of [p.premierHDR,p.fondHDR])
    exiger(ArrayBuffer.isView(plan)&&Object.prototype.toString.call(plan)==='[object Float32Array]'&&plan.length===3*n,'plan HDR invalide');
  for(const plan of [p.couverture,p.profondeur,p.objet,p.matiere])
    exiger(ArrayBuffer.isView(plan)&&plan.length===n,'plan de surface invalide');

  const images=new Map(),libres=[];
  const tampon=()=>libres.pop()??new Float32Array(4*n);

  // Chaque fenêtre joint au plus deux blocs. Les sommes positives évitent
  // de perdre un faible voisin lorsqu'une forte lumière quitte la fenêtre.
  function flouter(src,dst,longueur,lignes,pas,debutLigne,rayon){
    const bloc=2*rayon+1,prefixe=new Float64Array(4*longueur),suffixe=new Float64Array(4*longueur);
    const milieu=p.meta.vue==='planche'?Math.floor(longueur/2):longueur;
    for(let origine=0;origine<longueur;){
      const fin=origine<milieu?milieu:longueur,taille=fin-origine;
      for(let ligne=0;ligne<lignes;ligne++){
        const debut=ligne*debutLigne+origine*pas;
        for(let x=0;x<taille;x++){
          const j=debut+x*pas,precedent=x%bloc!==0;
          for(let c=0;c<4;c++)prefixe[4*x+c]=src[j+c]+(precedent?prefixe[4*(x-1)+c]:0);
        }
        for(let x=taille-1;x>=0;x--){
          const j=debut+x*pas,suivant=x+1<taille&&(x+1)%bloc!==0;
          for(let c=0;c<4;c++)suffixe[4*x+c]=src[j+c]+(suivant?suffixe[4*(x+1)+c]:0);
        }
        for(let x=0;x<taille;x++){
          const gauche=Math.max(0,x-rayon),droite=Math.min(taille-1,x+rayon),div=droite-gauche+1;
          const joint=Math.floor(gauche/bloc)!==Math.floor(droite/bloc);
          const j=debut+x*pas;
          for(let c=0;c<4;c++){
            const somme=joint?suffixe[4*gauche+c]+prefixe[4*droite+c]:
              gauche%bloc===0?prefixe[4*droite+c]:suffixe[4*gauche+c];
            dst[j+c]=somme/div;
          }
        }
      }
      origine=fin;
    }
  }

  for(const id of utiles){
    const v=noeuds.get(id),refs=liens.get(id);
    const a=images.get(refs[0]),b=images.get(refs[1]),out=tampon();
    switch(v.type){
      case 'composee':case 'premier':case 'fond':{
        const premier=v.type!=='fond',fond=v.type!=='premier'&&!transparent;
        for(let i=0;i<n;i++){
          const j=4*i,k=3*i,couvert=p.couverture[i]/N;
          out[j+3]=premier?(fond?1:couvert):(fond?1-couvert:0);
          for(let c=0;c<3;c++)
            out[j+c]=((premier?p.premierHDR[k+c]:0)+(fond?p.fondHDR[k+c]:0))/N;
        }
        break;
      }
      case 'debruiter': debruiterRattle(p,a,out,v.seuilMm);break;
      case 'uni':
        for(let j=0;j<out.length;j+=4){
          for(let c=0;c<3;c++)out[j+c]=v.rgb[c]*v.alpha;
          out[j+3]=v.alpha;
        }
        break;
      case 'exposition':case 'balance':{
        const gain=v.type==='balance'?v.gains:Array(3).fill(2**v.il);
        for(let j=0;j<out.length;j+=4){
          for(let c=0;c<3;c++)out[j+c]=a[j+c]*gain[c];
          out[j+3]=a[j+3];
        }
        break;
      }
      case 'brume':
        for(let i=0;i<n;i++){
          const j=4*i,t=Math.min(1,Math.max(0,(p.profondeur[i]-v.debut)/(v.fin-v.debut)));
          for(let c=0;c<3;c++)out[j+c]=a[j+c]*(1-t)+v.rgb[c]*a[j+3]*t;
          out[j+3]=a[j+3];
        }
        break;
      case 'isoler':{
        const masque=Object.hasOwn(v,'objet')?'objet':'matiere',plan=p[masque];
        for(let i=0;i<n;i++)for(let c=0;c<4;c++)out[4*i+c]=plan[i]===v[masque]?a[4*i+c]:0;
        break;
      }
      case 'melanger':
        for(let j=0;j<out.length;j++)out[j]=a[j]*(1-v.facteur)+b[j]*v.facteur;
        break;
      case 'sur':
        for(let j=0;j<out.length;j+=4)
          for(let c=0;c<4;c++)out[j+c]=a[j+c]+b[j+c]*(1-a[j+3]);
        break;
      case 'lueur':{
        for(let j=0;j<out.length;j+=4){
          const luminance=.2126*a[j]+.7152*a[j+1]+.0722*a[j+2];
          const poids=luminance>v.seuil?(luminance-v.seuil)/luminance:0;
          for(let c=0;c<4;c++)out[j+c]=a[j+c]*poids;
        }
        const tmp=tampon(),passes=passesLueur(v.rayon);
        for(let passe=0;passe<passes;passe++){
          const rayon=Math.floor(v.rayon/passes)+(passe<v.rayon%passes?1:0);
          flouter(out,tmp,largeur,hauteur,4,4*largeur,rayon);
          flouter(tmp,out,hauteur,largeur,4*largeur,4,rayon);
        }
        libres.push(tmp);
        for(let j=0;j<out.length;j+=4){
          for(let c=0;c<3;c++)out[j+c]=a[j+c]+v.force*out[j+c];
          out[j+3]=a[j+3]+(1-a[j+3])*Math.min(1,v.force*out[j+3]);
        }
        break;
      }
    }
    // Une succession de gains valides peut déborder la représentation Float32.
    exiger(out.every(Number.isFinite),'résultat hors de la plage Float32 pour '+id);
    images.set(id,out);
    for(const ref of refs){
      usages.set(ref,usages.get(ref)-1);
      if(!usages.get(ref)){libres.push(images.get(ref));images.delete(ref);}
    }
  }
  return images.get(graphe.sortie);
}
