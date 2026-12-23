'use strict';

function composerPasses(p,options={}){
  const objetSimple=o=>o!==null&&typeof o==='object'&&!Array.isArray(o);
  const exiger=(valide,message)=>{if(!valide)throw Error('Composition : '+message+'.');};
  const intervalle=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
  const triplet=(v,max,entier)=>Array.isArray(v)&&v.length===3&&
    [0,1,2].every(k=>intervalle(v[k],0,max)&&(!entier||Number.isInteger(v[k])));
  exiger(objetSimple(options),'options invalides');
  const passe=Object.hasOwn(options,'passe')?options.passe:'composee';
  const champs={
    composee:['exposition','balance','brume','fond'], premier:['exposition','balance','brume'],
    fond:['exposition','balance','fond'], alpha:[], profondeur:['proche','loin'], normale:[],
    objet:['id'], matiere:['id']
  };
  exiger(typeof passe==='string'&&Object.hasOwn(champs,passe),'passe inconnue');
  for(const k of Object.keys(options))exiger(k==='passe'||champs[passe].includes(k),'option '+k+' invalide pour '+passe);
  const {exposition,balance,brume,fond,id}=options;
  if('exposition' in options)exiger(intervalle(exposition,-6,6),'exposition hors de [-6,6]');
  if('balance' in options)exiger(triplet(balance,4,false),'trois gains de balance de 0 à 4 requis');
  if('fond' in options)exiger(triplet(fond,255,true),'fond RVB invalide');
  if('id' in options)exiger(Number.isInteger(id)&&intervalle(id,0,passe==='objet'?1e9:65535),'identifiant invalide');
  if('brume' in options){
    exiger(objetSimple(brume)&&Object.keys(brume).every(k=>['debut','fin','rgb'].includes(k)),'champs de brume invalides');
    exiger(intervalle(brume.debut,0,Infinity)&&Number.isFinite(brume.fin)&&brume.fin>brume.debut,'distances de brume invalides');
    exiger(triplet(brume.rgb,255,true),'brume RVB invalide');
  }
  let {proche,loin}=options;
  for(const k of ['proche','loin'])if(k in options)exiger(intervalle(options[k],0,Infinity),'distance '+k+' invalide');
  if(proche!==undefined&&loin!==undefined)exiger(proche<loin,'loin doit dépasser proche');

  const {largeur,hauteur,vue,transparent,echantillons:N}=p.meta;
  const n=largeur*hauteur,out=new Uint8ClampedArray(4*n);
  if(passe==='profondeur'&&(proche===undefined||loin===undefined)){
    let min=Infinity,max=0;
    for(const z of p.profondeur)if(z>0){min=Math.min(min,z);max=Math.max(max,z);}
    proche??=min; loin??=max;
  }
  const lineaire=c=>{c/=255;return c<=.04045?c/12.92:Math.pow((c+.055)/1.055,2.4);};
  const srgb=c=>255*(c<=.0031308?12.92*c:1.055*Math.pow(c,1/2.4)-.055);
  const frac=x=>x-Math.floor(x);
  const fondLineaire=fond?.map(lineaire),brumeLineaire=brume?.rgb.map(lineaire);
  const gain=(balance??[1,1,1]).map(g=>g*2**(exposition??0));
  const inclurePremier=passe!=='fond',inclureFond=passe!=='premier'&&(!transparent||fond!==undefined);
  const demiX=Math.floor(largeur/2),demiY=Math.floor(hauteur/2);
  for(let i=0;i<n;i++){
    const j=4*i,k=3*i,couverture=p.couverture[i];
    out[j+3]=255;
    if(passe==='alpha'){
      out[j]=out[j+1]=out[j+2]=255*couverture/N;
    }else if(passe==='profondeur'){
      const z=p.profondeur[i];
      if(z>0)out[j]=out[j+1]=out[j+2]=z<=proche?255:z>=loin?0:255*(1-(z-proche)/(loin-proche));
    }else if(passe==='normale'){
      if(p.profondeur[i]>0)for(let a=0;a<3;a++)out[j+a]=127.5*(1+p.normale[k+a]);
    }else if(passe==='objet'||passe==='matiere'){
      const valeur=p[passe][i];
      if(id!==undefined)out[j]=out[j+1]=out[j+2]=valeur===id?255:0;
      else if(valeur){
        // Mélanger les bits hauts distingue aussi les identifiants supérieurs à 24 bits.
        const couleur=Math.imul(valeur^(valeur>>>16),0x9e3779b1);
        for(let a=0;a<3;a++)out[j+a]=48+((couleur>>>(8*a))&0xff)*207/255;
      }
    }else{
      const manques=N-couverture;
      const poids=inclureFond?(inclurePremier?N:manques):(inclurePremier?couverture:0);
      out[j+3]=255*poids/N;
      if(!poids)continue;
      let x=i%largeur,y=Math.floor(i/largeur);
      if(vue==='planche'){if(x>=demiX)x-=demiX;if(y>=demiY)y-=demiY;}
      const tr=frac(52.9829189*frac(.06711056*(x+11)+.00583715*(y+83)))-.5;
      const taux=brume?Math.max(0,Math.min(1,(p.profondeur[i]-brume.debut)/(brume.fin-brume.debut))):0;
      for(let a=0;a<3;a++){
        let somme=inclurePremier?p.premier[k+a]:0;
        if(taux)somme+=taux*(brumeLineaire[a]*couverture-somme);
        if(inclureFond)somme+=fondLineaire?fondLineaire[a]*manques:p.fond[k+a];
        out[j+a]=srgb(somme/poids*gain[a])+tr;
      }
    }
  }
  return out;
}
