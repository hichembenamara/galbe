// Les nœuds de plateau sont des racines. glTF regarde vers −Z, avec +Y en haut.
function lirePlateauGLB(doc,indices,acces){
  const extension='KHR_lights_punctual',aspect=4/3,deg=180/Math.PI;
  const plateau={};
  function exiger(test,message){if(!test)throw Error('Plateau GLB — '+message+'.')}
  function champs(o,permis){
    exiger(o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>k==='extras'||permis.includes(k)),
      'champ inconnu ou extension non prise en charge');
  }
  function ref(table,i,nom){
    exiger(Array.isArray(table)&&Number.isSafeInteger(i)&&i>=0&&i<table.length,'indice de '+nom+' invalide');
    return table[i];
  }
  function vect(v,n){
    exiger(Array.isArray(v)&&v.length===n&&v.every(Number.isFinite),'vecteur ou matrice invalide');
    return v;
  }
  const produit=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
  const monde=([x,y,z])=>[x,-z||0,y];
  function pose(n){
    let t,droite,arriere;
    if(n.matrix!==undefined){
      exiger([n.translation,n.rotation,n.scale].every(v=>v===undefined),'matrice et TRS simultanés');
      const m=vect(n.matrix,16);
      exiger(m[3]===0&&m[7]===0&&m[11]===0&&m[15]===1,'matrice non affine');
      droite=m.slice(0,3);const haut=m.slice(4,7);arriere=m.slice(8,11);t=m.slice(12,15);
      const croix=droite.map((_,i)=>droite[(i+1)%3]*haut[(i+2)%3]-droite[(i+2)%3]*haut[(i+1)%3]);
      exiger([droite,haut,arriere].every(v=>Math.abs(Math.hypot(...v)-1)<1e-5)&&
        Math.abs(produit(droite,haut))<1e-5&&croix.every((v,i)=>Math.abs(v-arriere[i])<1e-5),'matrice non rigide ou réfléchie');
    }else{
      const {translation=[0,0,0],rotation=[0,0,0,1],scale=[1,1,1]}=n;
      t=vect(translation,3);
      exiger(vect(scale,3).every(v=>v===1),'échelle de plateau non prise en charge');
      const norme=Math.hypot(...vect(rotation,4));
      exiger(Math.abs(norme-1)<1e-5,'quaternion non unitaire');
      const [x,y,z,w]=rotation.map(v=>v/norme);
      droite=[1-2*(y*y+z*z),2*(x*y+w*z),2*(x*z-w*y)];
      arriere=[2*(x*z+w*y),2*(y*z-w*x),1-2*(x*x+y*y)];
    }
    const position=monde(t).map(v=>1000*v);
    exiger(position.every(v=>Math.abs(v)<=1e6),'position hors limites');
    return {position,droite:monde(droite),arriere:monde(arriere)};
  }
  function viser({position,arriere}){
    // glTF ne stocke aucune distance de mise au point. Viser à 100 mm, dans les bornes du plateau.
    let distance=100;
    for(const [i,v] of arriere.entries())if(v)
      distance=Math.min(distance,(position[i]+Math.sign(v)*1e6)/v);
    return position.map((v,i)=>v-distance*arriere[i]);
  }
  exiger(Array.isArray(indices)&&indices.length<=9&&new Set(indices).size===indices.length,'liste de nœuds de plateau invalide');
  for(const i of indices){
    const n=ref(doc.nodes,i,'nœud');
    champs(n,['name','camera','extensions','matrix','translation','rotation','scale','children']);
    exiger(n.children===undefined||Array.isArray(n.children)&&!n.children.length,'enfant de plateau non pris en charge');
    if(n.extensions!==undefined)champs(n.extensions,[extension]);
    const e=n.extensions?.[extension],camera=n.camera!==undefined;
    exiger(camera!==(e!==undefined),'un nœud doit porter une caméra ou une lumière');
    const repere=pose(n),{position}=repere;
    if(camera){
      exiger(!plateau.camera,'plusieurs caméras');
      const c=ref(doc.cameras,n.camera,'caméra');
      champs(c,['name','type','perspective']);
      exiger(c.type==='perspective','caméra perspective requise');
      const p=c.perspective;
      champs(p,['aspectRatio','yfov','znear','zfar']);
      exiger(p.aspectRatio===undefined||Number.isFinite(p.aspectRatio)&&Math.abs(p.aspectRatio-aspect)<1e-7,'rapport de cadrage différent de 4/3');
      exiger(p.znear===1e-6&&p.zfar===undefined,'plans de coupe non représentables');
      exiger(Number.isFinite(p.yfov)&&p.yfov>0&&p.yfov<Math.PI,'champ vertical invalide');
      // Le rapport focale/capteur seul est transmis. Préférer un capteur de 36 mm.
      const rapport=1/(2*aspect*Math.tan(p.yfov/2));
      exiger(rapport>=(1-1e-12)/200&&rapport<=2000*(1+1e-12),'champ hors des limites de l’objectif');
      const focale=Math.min(2000,Math.max(1,36*rapport));
      const capteur=Math.min(200,Math.max(1,focale/rapport));
      const objectif={nom:n.name===undefined?(c.name===undefined?'Caméra '+(i+1):c.name):n.name,
        position,cible:viser(repere),focale,capteur,roulis:0};
      const base=cameraPerspective(4,3,objectif);
      objectif.roulis=Math.atan2(produit(repere.droite,base.haut),produit(repere.droite,base.droite))*deg;
      const animation=doc.animations?.[0],source=n.extras?.galbeCamera;
      const canaux=Array.isArray(animation?.channels)?animation.channels.filter(c=>c?.target?.node===i):[];
      if(source!==undefined||canaux.length){
        exiger(n.matrix===undefined&&acces,'caméra animée attendue en TRS avec pistes binaires');
        exiger(canaux.length>=1&&canaux.length<=2,'canaux de caméra absents ou répétés');
        const natif=source!==undefined;
        let points;
        if(natif){
          verifierPlateau({camera:source});
          exiger(source?.cles&&Math.abs(source.focale/source.capteur-rapport)<=1e-10*rapport,'objectif ou clés natives incohérents');
          points=pisteCameraGLB(source);
          for(const champ of ['translation','rotation'])
            exiger(n[champ]?.length===points[0][champ].length&&n[champ].every((v,k)=>
              Math.fround(v)===Math.fround(points[0][champ][k])),'pose initiale de caméra incohérente');
          exiger(canaux.length===2,'translation et rotation natives attendues');
        }
        const chemins=new Set();
        for(const canal of canaux){
          const chemin=canal.target.path;
          exiger((chemin==='translation'||natif&&chemin==='rotation')&&!chemins.has(chemin),
            'caméra externe : seule une translation LINEAR à orientation fixe est représentable sans clés de visée Galbe');
          chemins.add(chemin);
          const sam=ref(animation.samplers,canal.sampler,'sampler de caméra');
          exiger(sam&&(sam.interpolation===undefined||sam.interpolation==='LINEAR'),'caméra avec interpolation autre que LINEAR');
          const compte=chemin==='translation'?3:4,temps=acces(sam.input,'SCALAR',[5126]);
          const valeurs=acces(sam.output,'VEC'+compte,[5126]);
          exiger(temps.length>=2&&temps.length<=(natif?4096:128)&&valeurs.length===compte*temps.length,'nombre de clés de caméra');
          if(natif){
            exiger(temps.length===points.length&&temps.every((t,k)=>t===Math.fround(points[k].t))&&
              valeurs.every((v,k)=>v===Math.fround(points[Math.floor(k/compte)][chemin][k%compte])),
              'piste binaire de caméra différente des clés de visée');
          }else{
            const axe=objectif.cible.map((v,k)=>v-objectif.position[k]);
            objectif.cles=Array.from(temps,(t,k)=>{
              const position=monde(valeurs.subarray(3*k,3*k+3)).map(v=>1000*v);
              return {t,position,cible:position.map((v,d)=>v+axe[d]),roulis:objectif.roulis};
            });
          }
        }
        if(natif)Object.assign(objectif,source,{nom:objectif.nom});
      }
      plateau.camera=objectif;
    }else{
      champs(e,['light']);
      exiger(Array.isArray(doc.extensionsUsed)&&doc.extensionsUsed.includes(extension),'extension de lumière non déclarée');
      const sources=doc.extensions?.[extension];
      champs(sources,['lights']);
      const l=ref(sources.lights,e.light,'lumière');
      champs(l,['name','type','color','intensity','spot','range']);
      exiger(['directional','point','spot'].includes(l.type),'type de lumière inconnu');
      exiger(l.range===undefined,'portée de lumière non représentable');
      exiger(l.spot===undefined||l.type==='spot','cône sur une lumière autre que spot');
      const {color=[1,1,1],intensity=1}=l;
      exiger(vect(color,3).every(x=>x>=0&&x<=1),'couleur hors limites');
      const type=l.type==='directional'?'soleil':l.type;
      const nom=n.name===undefined?(l.name===undefined?'Lumière '+(i+1):l.name):n.name;
      const rgb=color.map(x=>Math.round(255*(x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055)));
      const source={type,nom,position,rgb,intensite:intensity};
      if(type!=='point')source.cible=viser(repere);
      if(type==='spot'){
        const {spot={}}=l;
        champs(spot,['innerConeAngle','outerConeAngle']);
        const {innerConeAngle=0,outerConeAngle=Math.PI/4}=spot;
        exiger(Number.isFinite(innerConeAngle)&&Number.isFinite(outerConeAngle),'angles de spot invalides');
        source.interieur=innerConeAngle*deg;source.exterieur=outerConeAngle*deg;
      }
      (plateau.lumieres??=[]).push(source);
    }
  }
  if(!indices.length)return;
  verifierPlateau(plateau);
  return plateau;
}
