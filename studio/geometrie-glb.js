// Géométrie locale glTF 2.0. Les poses et les instances appartiennent aux nœuds.
function lireGeometrieGLB({doc,acces,cartes},indexMesh,nombreOs=0){
  const erreur=message=>{throw Error('Maillage GLB : '+message+'.')};
  const objet=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
  const mesh=doc.meshes?.[indexMesh];
  if(!Number.isSafeInteger(indexMesh)||indexMesh<0||!Array.isArray(mesh?.primitives)||!mesh.primitives.length)
    erreur('maillage ou primitives introuvables');
  if(!Number.isInteger(nombreOs)||nombreOs<0||nombreOs>64)erreur('nombre d’os de skin invalide');
  const nombreFormes=mesh.primitives[0]?.targets?.length??0;
  if(!Number.isInteger(nombreFormes)||nombreFormes>8)erreur('huit formes morph au maximum');
  const noms=mesh.extras?.targetNames,poidsFormes=mesh.weights;
  if(noms!==undefined&&(!nombreFormes||!Array.isArray(noms)||noms.length!==nombreFormes||
    !noms.every(n=>typeof n==='string'&&n.trim()&&n.length<=64)||new Set(noms).size!==nombreFormes))
    erreur('noms de formes morph invalides ou répétés');
  if(poidsFormes!==undefined&&(!nombreFormes||!Array.isArray(poidsFormes)||poidsFormes.length!==nombreFormes||
    !poidsFormes.every(p=>Number.isFinite(p)&&p>=0&&p<=1)))erreur('poids de formes morph invalides');
  if(mesh.extensions!==undefined)erreur('extension de maillage non prise en charge');

  function nombre(i){
    const n=doc.accessors?.[i]?.count;
    if(!Number.isSafeInteger(i)||i<0||!Number.isSafeInteger(n)||n<1)erreur('accessor absent ou taille invalide');
    return n;
  }
  const slots=new Map(),palette=[];
  let matiereTexturee;
  function ajouterMatiere(i){
    const m=i===undefined?{}:doc.materials?.[i];
    if(i!==undefined&&(!Array.isArray(doc.materials)||!Number.isInteger(i)||i<0||!objet(m)))erreur('indice de matière invalide');
    const p=m.pbrMetallicRoughness===undefined?{}:m.pbrMetallicRoughness;
    if(!objet(p))erreur('matière PBR invalide');
    if(m.occlusionTexture!==undefined)erreur('texture d’occlusion non prise en charge');
    if([p.baseColorTexture,p.metallicRoughnessTexture,m.normalTexture,m.emissiveTexture].some(x=>x!==undefined)){
      if(palette.length||!cartes)erreur('textures non prises en charge pour cette matière');
      matiereTexturee=m;
    }
    const extension='KHR_materials_emissive_strength';
    if(m.extensions!==undefined&&(!objet(m.extensions)||Object.keys(m.extensions).some(k=>k!==extension))||p.extensions!==undefined)
      erreur('extension de matière non prise en charge');
    const intensite=m.extensions?.[extension];
    if(intensite!==undefined&&(!objet(intensite)||!doc.extensionsUsed?.includes(extension)))erreur('extension d’émission invalide ou non déclarée');
    const melange=m.alphaMode==='BLEND';
    if(m.alphaMode!==undefined&&m.alphaMode!=='OPAQUE'&&!melange)erreur('mode de transparence non pris en charge');
    if(m.doubleSided!==undefined&&m.doubleSided!==false&&!(m.doubleSided===true&&melange))erreur('matière double face non prise en charge');
    const facteur=(valeur,defaut)=>valeur===undefined?defaut:valeur;
    const couleur=facteur(p.baseColorFactor,[1,1,1,1]),metal=facteur(p.metallicFactor,1),rough=facteur(p.roughnessFactor,1);
    const unite=x=>Number.isFinite(x)&&x>=0&&x<=1;
    const emissif=facteur(m.emissiveFactor,[0,0,0]),force=facteur(intensite?.emissiveStrength,1);
    if(!Array.isArray(emissif)||emissif.length!==3||!emissif.every(unite)||!Number.isFinite(force)||force<0)
      erreur('facteur ou intensité d’émission invalide');
    const emission=emissif.map(x=>x*force);
    if(emission.some(x=>x>64))erreur('émission supérieure à 64');
    if(!Array.isArray(couleur)||couleur.length!==4||!couleur.every(unite)||!unite(metal)||!unite(rough))erreur('facteurs PBR invalides');
    if(rough<.05)erreur('rugosité inférieure au minimum Galbe de 0,05');
    const rgb=couleur.slice(0,3).map(x=>Math.round(255*(x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055)));
    if(m.name!==undefined&&typeof m.name!=='string')erreur('nom de matière invalide');
    const libelle=m.name?.trim().slice(0,80)||'Matière '+(palette.length+1);
    let nom=libelle;
    for(let n=2;palette.some(x=>x.nom===nom);n++){
      const suffixe=' ('+n+')';
      nom=libelle.slice(0,80-suffixe.length)+suffixe;
    }
    if(palette.length>=17)erreur('plus de seize matières en plus de la matière principale');
    slots.set(i,palette.length);
    palette.push({nom,rgb,metal,rough,...(m.emissiveFactor!==undefined||m.emissiveTexture!==undefined)?{emission}:{},...melange&&couleur[3]<1?{opacite:couleur[3]}:{}});
  }

  // Compter chaque occurrence avant de demander au conteneur le moindre tableau.
  let sommets=0,coins=0,avecUV=false,avecCouleurs=false;
  for(const p of mesh.primitives){
    if(!objet(p)||!objet(p.attributes))erreur('primitive ou attributs invalides');
    if(p.mode!==undefined&&p.mode!==4)erreur('primitives TRIANGLES uniquement');
    if(p.extensions!==undefined)erreur('extension de primitive non prise en charge');
    if(p.targets===undefined?nombreFormes!==0:!Array.isArray(p.targets)||!nombreFormes||p.targets.length!==nombreFormes)
      erreur('nombre de formes morph incohérent');
    if(!slots.has(p.material))ajouterMatiere(p.material);
    const a=p.attributes,n=nombre(a.POSITION),nf=p.indices===undefined?n:nombre(p.indices);
    if(n<3||nf%3)erreur('trois sommets et des triangles complets requis');
    sommets+=n;coins+=nf;
    if(sommets>300000||coins>600000)erreur('limite de 300 000 sommets ou 200 000 triangles dépassée');
    for(const k of Object.keys(a)){
      if(/^JOINTS_|^WEIGHTS_/.test(k)){
        if(!nombreOs||!['JOINTS_0','WEIGHTS_0'].includes(k))erreur('attribut de skin non pris en charge : '+k);
      }else if(!['POSITION','NORMAL','TANGENT','TEXCOORD_0','COLOR_0'].includes(k))erreur('attribut non pris en charge : '+k);
      if(nombre(a[k])!==n)erreur('nombre de sommets incohérent pour '+k);
    }
    if(nombreOs&&(a.JOINTS_0===undefined||a.WEIGHTS_0===undefined))erreur('skin sans JOINTS_0 ou WEIGHTS_0');
    for(const t of p.targets??[]){
      if(!objet(t)||t.POSITION===undefined||Object.keys(t).some(k=>k!=='POSITION'&&k!=='NORMAL'))
        erreur('cible morph non prise en charge');
      if(nombre(t.POSITION)!==n||t.NORMAL!==undefined&&(a.NORMAL===undefined||nombre(t.NORMAL)!==n))
        erreur('attribut de cible morph incohérent');
    }
    if(matiereTexturee&&slots.get(p.material)===0&&a.TEXCOORD_0===undefined)erreur('texture sans coordonnées UV');
    avecCouleurs||=a.COLOR_0!==undefined;
    avecUV||=a.TEXCOORD_0!==undefined;
  }

  const positions=[],soudure=new Map(),faces=new Uint32Array(coins);
  const couleurs=avecCouleurs?new Float64Array(3*coins).fill(1):null;
  const uv=avecUV?new Float32Array(2*coins):undefined;
  const affectation=palette.length>1?new Uint8Array(coins/3):undefined;
  const indicesOs=nombreOs?new Uint8Array(4*sommets):null,poidsOs=nombreOs?new Float32Array(4*sommets):null;
  const formes=Array.from({length:nombreFormes},(_,k)=>({
    nom:noms?.[k]??'Forme '+(k+1),poids:poidsFormes?.[k]??0,indices:[],delta:[]
  }));
  // Une clé binaire de taille fixe évite les chaînes décimales longues avec huit cibles.
  const signature=new Float32Array(3+(nombreOs?8:0)+3*nombreFormes),mots=new Uint16Array(signature.buffer);
  // Même une forme immobile conserve une entrée dans la scène.
  let debut=0,decalages=nombreFormes;
  for(const p of mesh.primitives){
    const a=p.attributes,points=acces(a.POSITION,'VEC3',[5126]),n=points.length/3;
    if(a.NORMAL!==undefined&&!acces(a.NORMAL,'VEC3',[5126]).every(Number.isFinite))erreur('normale non finie');
    if(a.TANGENT!==undefined&&!acces(a.TANGENT,'VEC4',[5126]).every(Number.isFinite))erreur('tangente non finie');
    const tex=a.TEXCOORD_0===undefined?null:acces(a.TEXCOORD_0,'VEC2',[5126]);
    if(tex)for(let j=0;j<tex.length;j+=2){
      if(!(Math.abs(tex[j])<=1024&&Math.abs(1-tex[j+1])<=1024))erreur('coordonnée UV invalide');
    }
    let rgb,dimension,maximum;
    if(a.COLOR_0!==undefined){
      const {type,componentType,normalized=false}=doc.accessors[a.COLOR_0];
      if(!['VEC3','VEC4'].includes(type)||!(componentType===5126&&normalized===false||
        [5121,5123].includes(componentType)&&normalized===true))erreur('format COLOR_0 incompatible');
      rgb=acces(a.COLOR_0,type,[componentType],normalized);
      dimension=type==='VEC4'?4:3;
      maximum=componentType===5126?1:componentType===5121?255:65535;
      for(let j=0;j<rgb.length;j++){
        if(!(rgb[j]>=0&&rgb[j]<=maximum))erreur('COLOR_0 hors limites');
        if(dimension===4&&j%4===3&&rgb[j]!==maximum)erreur('alpha de COLOR_0 différent de un');
      }
    }
    const ids=p.indices===undefined?null:acces(p.indices,'SCALAR',[5121,5123,5125]);
    const joints=nombreOs?acces(a.JOINTS_0,'VEC4',[5121,5123]):null;
    const poids=nombreOs?acces(a.WEIGHTS_0,'VEC4',[5126]):null;
    const cibles=(p.targets??[]).map(t=>{
      if(t.NORMAL!==undefined&&!acces(t.NORMAL,'VEC3',[5126]).every(Number.isFinite))erreur('normale morph non finie');
      const d=acces(t.POSITION,'VEC3',[5126]);
      if(!d.every(x=>Math.abs(x)<=1000))erreur('décalage de forme hors limites');
      return d;
    });
    const compte=ids?ids.length:n;
    const locaux=new Uint32Array(n);
    for(let j=0;j<n;j++){
      const x=points[3*j],y=points[3*j+1],z=points[3*j+2];
      if(!(Math.abs(x)<=1000&&Math.abs(y)<=1000&&Math.abs(z)<=1000))erreur('coordonnée de position invalide');
      signature[0]=x||0;signature[1]=y||0;signature[2]=z||0;
      let fin=3;
      if(joints){
        let somme=0;
        for(let k=4*j;k<4*j+4;k++){
          const os=joints[k],v=poids[k];
          if(os>=nombreOs||!(v>=0&&v<=1)||!v&&os!==0)erreur('indice ou poids de skin invalide');
          if(v)for(let l=4*j;l<k;l++)if(poids[l]&&joints[l]===os)erreur('influence de skin répétée');
          somme+=v;
          signature[fin++]=os;signature[fin++]=v||0;
        }
        if(Math.abs(somme-1)>1e-6)erreur('somme des poids de skin différente de un');
      }
      for(const d of cibles)for(let k=3*j;k<3*j+3;k++)signature[fin++]=d[k]||0;
      const cle=String.fromCharCode(...mots);
      let s=soudure.get(cle);
      if(s===undefined){
        s=soudure.size;soudure.set(cle,s);
        positions.push(1000*x,-1000*z||0,1000*y);
        if(joints){
          for(let k=0;k<4;k++){indicesOs[4*s+k]=joints[4*j+k];poidsOs[4*s+k]=poids[4*j+k]}
        }
        for(let k=0;k<cibles.length;k++){
          const d=cibles[k],i=3*j;
          if(!d[i]&&!d[i+1]&&!d[i+2])continue;
          if(formes[k].indices.length&&++decalages>600000)erreur('limite de 600 000 décalages de forme dépassée');
          formes[k].indices.push(s);
          formes[k].delta.push(1000*d[i],-1000*d[i+2]||0,1000*d[i+1]);
        }
      }
      locaux[j]=s;
    }
    const reserve=ids?{5121:255,5123:65535,5125:4294967295}[doc.accessors[p.indices].componentType]:-1;
    for(let j=0;j<compte;j++){
      const s=ids?ids[j]:j,k=debut+j;
      if(s>=n||s===reserve)erreur('indice de sommet hors limites ou réservé');
      faces[k]=locaux[s];
      if(rgb)for(let c=0;c<3;c++)couleurs[3*k+c]=rgb[dimension*s+c]/maximum;
      if(tex){uv[2*k]=tex[2*s];uv[2*k+1]=1-tex[2*s+1]}
    }
    affectation?.fill(slots.get(p.material),debut/3,(debut+compte)/3);
    debut+=compte;
  }

  for(let i=0;i<faces.length;i+=3){
    const a=3*faces[i],b=3*faces[i+1],c=3*faces[i+2];
    const x=positions[b]-positions[a],y=positions[b+1]-positions[a+1],z=positions[b+2]-positions[a+2];
    const u=positions[c]-positions[a],v=positions[c+1]-positions[a+1],w=positions[c+2]-positions[a+2];
    if(y*w===z*v&&z*u===x*w&&x*v===y*u)erreur('triangle dégénéré');
  }
  const base={pos:Float64Array.from(positions),faces};
  if(uv){
    const coutures=new Uint8Array(coins),premiers=new Map();
    for(let i=0;i<coins;i++){
      const cle=areteUV(faces,i),j=premiers.get(cle);
      if(j===undefined)premiers.set(cle,i);
      else if(j>=0&&!areteContinueUV(faces,uv,i,j))premiers.set(cle,-1);
    }
    for(let i=0;i<coins;i++)coutures[i]=+(premiers.get(areteUV(faces,i))===-1);
    Object.assign(base,{uv,coutures});
  }
  const {nom,...principale}=palette[0];
  const geometrie={base,...principale,...matiereTexturee?cartes(matiereTexturee):{},...affectation?{matieres:palette.slice(1),affectation}:{}};
  if(couleurs){
    base.attributs=creerAttributs(base);
    base.attributs.champs.push({nom:'COLOR_0',mode:'coins',type:'vecteur',valeurs:couleurs});
    geometrie.couleurActive='COLOR_0';
  }
  if(nombreOs){
    const fin=4*soudure.size;
    geometrie.influences={indices:indicesOs.slice(0,fin),poids:poidsOs.slice(0,fin)};
  }
  if(nombreFormes){
    for(const f of formes){
      if(!f.indices.length){
        f.indices.push(0);f.delta.push(0,0,0);
      }
      f.indices=Uint32Array.from(f.indices);f.delta=Float64Array.from(f.delta);
    }
    geometrie.formes=formes;
  }
  return geometrie;
}
