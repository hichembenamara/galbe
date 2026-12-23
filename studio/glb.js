// Échantillonnage commun à l’écriture et à la vérification des pistes natives.
const pisteCameraGLB=camera=>{
  const axe=([x,y,z])=>[x,z,-y];
  function pose(t){
    const c=cameraAuTemps(camera,t),{droite,haut,avant}=reperePerspective(4,3,c);
    const m=[axe(droite),axe(haut),axe(avant)];
    // Choisir la plus grande composante pour stabiliser la conversion matrice → quaternion.
    const trace=m[0][0]+m[1][1]+m[2][2];
    let q;
    if(trace>0){
      const f=2*Math.sqrt(1+trace);
      q=[(m[1][2]-m[2][1])/f,(m[2][0]-m[0][2])/f,(m[0][1]-m[1][0])/f,f/4];
    }else{
      const i=m[0][0]>=m[1][1]&&m[0][0]>=m[2][2]?0:m[1][1]>=m[2][2]?1:2,j=(i+1)%3,k=(i+2)%3;
      const f=2*Math.sqrt(1+m[i][i]-m[j][j]-m[k][k]);
      q=[0,0,0,(m[j][k]-m[k][j])/f];
      q[i]=f/4;q[j]=(m[i][j]+m[j][i])/f;q[k]=(m[i][k]+m[k][i])/f;
    }
    return {t,translation:axe(c.position).map(v=>v/1000),rotation:q,roulis:c.roulis};
  }
  const produit=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
  const premier=pose(camera.cles[0].t),points=[premier];
  function segment(a,b){
    const m=pose((a.t+b.t)/2);
    const signe=produit(a.rotation,b.rotation)<0?-1:1;
    const corde=a.rotation.map((v,i)=>v+signe*b.rotation[i]),norme=Math.hypot(...corde);
    // À mi-temps la corde normalisée est le SLERP. Contrôler aussi les angles et les tours déroulés.
    if(b.t-a.t>1/30+1e-12||Math.abs(b.roulis-a.roulis)>30||
       Math.abs(produit(a.rotation,b.rotation))<.996||
       Math.abs(produit(corde,m.rotation))/norme<Math.cos(.01*Math.PI/360)){
      if(Math.fround(m.t)<=Math.fround(a.t)||Math.fround(m.t)>=Math.fround(b.t))
        throw Error('Mouvement de caméra trop rapide pour les temps float32 du GLB.');
      segment(a,m);segment(m,b);
    }else{
      if(points.length>=4096||Math.fround(b.t)<=Math.fround(points.at(-1).t))
        throw Error('Clés de caméra trop proches ou plus de 4 096 échantillons GLB.');
      if(produit(points.at(-1).rotation,b.rotation)<0)b.rotation=b.rotation.map(v=>-v);
      points.push(b);
    }
  }
  for(const k of camera.cles.slice(1))segment(points.at(-1),pose(k.t));
  return points;
};

// Export glTF 2.0 binaire des objets visibles, déjà placés dans le repère monde.
// Entrée en mm avec Z vers le haut, sortie en mètres avec Y vers le haut :
// (x, y, z) devient (x, z, −y), une rotation, donc le sens des faces est conservé.
function exporterGLB(objets, hierarchie, plateau) {
  const refuser=message=>{throw Error(message);};
  const opaciteValide=v=>v===undefined||Number.isFinite(v)&&v>=0&&v<=1;
  const emissionValide=e=>e===undefined||Array.isArray(e)&&e.length===3&&[0,1,2].every(i=>Number.isFinite(e[i])&&e[i]>=0&&e[i]<=64);
  const genre=v=>Object.prototype.toString.call(v).slice(8,-1);
  const genreTableau=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(Uint8Array.prototype),Symbol.toStringTag).get;
  if(!Array.isArray(objets)||objets.length<1||objets.length>64) refuser('Entre 1 et 64 objets visibles sont attendus.');
  const textures=new Map();
  const cartesRugosite=new Map(), cartesNormales=new Map(), imagesValidees=new Set();
  let triangles=0, sommets=0, octetsTextures=0, octetsCartesPBR=0, octetsFormes=0;
  objets.forEach((o,k)=>{
    if(!o||typeof o.nom!=='string') refuser('Objet '+(k+1)+' : nom manquant.');
    const ou='« '+o.nom+' » : ';
    if(genre(o.pos)!=='Float64Array'||o.pos.length<9||o.pos.length%3) refuser(ou+'positions invalides.');
    if(genre(o.faces)!=='Uint32Array'||!o.faces.length||o.faces.length%3) refuser(ou+'faces invalides.');
    if(o.uv!==undefined&&(genre(o.uv)!=='Float32Array'||o.uv.length!==2*o.faces.length)) refuser(ou+'coordonnées UV invalides.');
    if(o.couleurs!==undefined&&(genreTableau.call(o.couleurs)!=='Float32Array'||o.couleurs.length!==3*o.faces.length||
      !o.couleurs.every(v=>v>=0&&v<=1)))refuser(ou+'couleurs de coins RGB linéaires invalides.');
    if(o.damier===true&&o.uv===undefined) refuser(ou+'le damier exige des coordonnées UV.');
    if(o.damier!==true) for(const carte of [o.texture,o.carteRugosite,o.carteMetal,o.carteNormale,o.carteEmission]) if(carte!==undefined){
      if(o.uv===undefined) refuser(ou+'la texture exige des coordonnées UV.');
      if(!imagesValidees.has(carte)){
        const {largeur,hauteur,pixels}=carte??{};
        if(!Number.isInteger(largeur)||largeur<1||largeur>2048||!Number.isInteger(hauteur)||hauteur<1||hauteur>2048)
          refuser(ou+'dimensions de texture invalides (de 1 à 2048).');
        if(genreTableau.call(pixels)!=='Uint8Array'||pixels.length!==3*largeur*hauteur)
          refuser(ou+'pixels RGB de texture invalides.');
        imagesValidees.add(carte);
        octetsTextures+=pixels.length;
        if(octetsTextures>24*1024*1024) refuser(ou+'les textures dépassent 24 Mio.');
      }
    }
    if(o.damier!==true&&o.carteRugosite&&o.carteMetal&&(o.carteRugosite.largeur!==o.carteMetal.largeur||o.carteRugosite.hauteur!==o.carteMetal.hauteur))
      refuser(ou+'les cartes de rugosité et de métal doivent avoir les mêmes dimensions.');
    if(!emissionValide(o.emission))refuser(ou+'émission RGB linéaire invalide (0 à 64).');
    if(o.uv) for(let i=0;i<o.uv.length;i++) if(!Number.isFinite(o.uv[i])||Math.abs(o.uv[i])>1024) refuser(ou+'coordonnée UV absente ou hors limites.');
    if(!Array.isArray(o.rgb)||o.rgb.length!==3||o.rgb.some(c=>!Number.isInteger(c)||c<0||c>255))
      refuser(ou+'la couleur doit être trois entiers de 0 à 255.');
    for(const [cle,texte] of [['metal','le métal'],['rough','la rugosité']])
      if(typeof o[cle]!=='number'||!(o[cle]>=0&&o[cle]<=1)) refuser(ou+texte+' doit être compris entre 0 et 1.');
    if(!opaciteValide(o.opacite))refuser(ou+'opacité invalide.');
    if(o.matieres!==undefined||o.affectation!==undefined){
      if(!Array.isArray(o.matieres)||o.matieres.length<1||o.matieres.length>16||
        genreTableau.call(o.affectation)!=='Uint8Array'||o.affectation.length!==o.faces.length/3||
        o.affectation.some(i=>i>o.matieres.length))refuser(ou+'affectation des matières invalide.');
      for(const m of o.matieres)if(!m||typeof m.nom!=='string'||!m.nom.trim()||
        !Array.isArray(m.rgb)||m.rgb.length!==3||m.rgb.some(c=>!Number.isInteger(c)||c<0||c>255)||
        !Number.isFinite(m.metal)||m.metal<0||m.metal>1||!Number.isFinite(m.rough)||m.rough<0||m.rough>1||!opaciteValide(m.opacite)||
        !emissionValide(m.emission)||m.carteEmission!==undefined||m.carteMetal!==undefined)
        refuser(ou+'matière invalide.');
    }
    if(hierarchie&&o.formes!==undefined){
      if(!Array.isArray(o.formes)||o.formes.length<1||o.formes.length>8)refuser(ou+'entre une et huit formes attendues.');
      // POSITION et NORMAL en float32, avant toute allocation ou compaction des coins.
      octetsFormes+=24*o.faces.length*o.formes.length;
      if(octetsFormes>64*1024*1024)refuser(ou+'les formes dépassent 64 Mio.');
    }
    triangles+=o.faces.length/3; sommets+=o.pos.length/3;
  });
  if(triangles>200000||sommets>300000)
    refuser('Export trop lourd : '+triangles+' triangles et '+sommets+' sommets pour une limite de 200000 et 300000.');

  const lin=c=>{c/=255; return +(c<=.04045?c/12.92:Math.pow((c+.055)/1.055,2.4)).toFixed(6);};
  function materiau(m,avecTexture=false){
    const alpha=m.opacite??1, couleur=avecTexture?[1,1,1]:m.rgb.map(lin);
    const pbrMetallicRoughness={baseColorFactor:[...couleur,alpha],metallicFactor:m.metal,roughnessFactor:m.rough};
    const resultat={name:m.nom,pbrMetallicRoughness,...alpha<1?{alphaMode:'BLEND',doubleSided:true}:{}};
    const emission=m.emission??(m.carteEmission&&!m.damier?[1,1,1]:undefined);
    if(emission){
      const force=Math.max(1,...emission);
      resultat.emissiveFactor=emission.map(x=>x/force);
      if(force>1){
        const extension='KHR_materials_emissive_strength';
        resultat.extensions={[extension]:{emissiveStrength:force}};
        if(!(gltf.extensionsUsed??=[]).includes(extension))gltf.extensionsUsed.push(extension);
      }
    }
    return resultat;
  }
  const gltf={asset:{version:'2.0',generator:'Galbe'},scene:0,scenes:[{nodes:[]}],nodes:[],meshes:[],
    materials:[],accessors:[],bufferViews:[],buffers:[{byteLength:0}]};
  const blocs=[];
  let octets=0;
  const vue=(donnees,target)=>{
    gltf.bufferViews.push({buffer:0,byteOffset:octets,byteLength:donnees.byteLength,target});
    blocs.push([octets,donnees]);
    octets+=donnees.byteLength+3&~3;
    return gltf.bufferViews.length-1;
  };

  function pngTexture({largeur,hauteur,pixels},rugosite,metal){
    const ligne=3*largeur+1, brutes=new Uint8Array(ligne*hauteur);
    // Un octet de filtre 0 par rangée, puis des blocs DEFLATE stockés dans zlib.
    for(let y=0;y<hauteur;y++){
      const debut=y*ligne+1;
      if(rugosite||metal){
        for(let x=0;x<3*largeur;x+=3){
          const i=y*3*largeur+x;
          brutes[debut+x]=255;
          brutes[debut+x+1]=rugosite?.pixels[i+1]??255;
          brutes[debut+x+2]=metal?.pixels[i+2]??255;
        }
      }else brutes.set(pixels.subarray(y*(ligne-1),(y+1)*(ligne-1)),debut);
    }
    const tailleIDAT=6+brutes.length+5*Math.ceil(brutes.length/65535);
    const png=new Uint8Array(8+3*12+13+tailleIDAT), nombres=new DataView(png.buffer);
    png.set([137,80,78,71,13,10,26,10]);
    const tableCRC=new Uint32Array(256);
    for(let i=0;i<tableCRC.length;i++){
      let crc=i;
      for(let bit=0;bit<8;bit++) crc=(crc>>>1)^((crc&1)?0xedb88320:0);
      tableCRC[i]=crc;
    }
    let position=8;
    const bloc=(type,taille,ecrire)=>{
      nombres.setUint32(position,taille);
      nombres.setUint32(position+4,type);
      const fin=position+8+taille;
      if(ecrire) ecrire(position+8);
      let crc=0xffffffff;
      for(let i=position+4;i<fin;i++) crc=tableCRC[(crc^png[i])&255]^(crc>>>8);
      nombres.setUint32(fin,crc^0xffffffff);
      position=fin+4;
    };
    bloc(0x49484452,13,debut=>{ // IHDR
      nombres.setUint32(debut,largeur);
      nombres.setUint32(debut+4,hauteur);
      png.set([8,2],debut+8);
    });
    bloc(0x49444154,tailleIDAT,debut=>{ // IDAT
      png.set([0x78,0x01],debut);
      let at=debut+2, a=1, b=0;
      for(let i=0;i<brutes.length;i+=65535){
        const n=Math.min(65535,brutes.length-i);
        png[at]=i+n===brutes.length?1:0;
        nombres.setUint16(at+1,n,true);
        nombres.setUint16(at+3,~n,true);
        png.set(brutes.subarray(i,i+n),at+5);
        at+=5+n;
      }
      for(let i=0;i<brutes.length;i++){
        a=(a+brutes[i])%65521;
        b=(b+a)%65521;
      }
      nombres.setUint32(at,(b<<16)|a);
    });
    bloc(0x49454e44,0); // IEND
    return png;
  }

  const variantes=new Map();
  function memesValeurs(a,b){
    if(a===b)return true;
    if(!a||!b||a.length!==b.length)return false;
    for(let i=0;i<a.length;i++)if(!Object.is(a[i],b[i]))return false;
    return true;
  }
  function bornesPosition(tab){
    const min=[Infinity,Infinity,Infinity], max=[-Infinity,-Infinity,-Infinity];
    for(let i=0;i<tab.length;i++){
      if(tab[i]<min[i%3])min[i%3]=tab[i];
      if(tab[i]>max[i%3])max[i%3]=tab[i];
    }
    return {min,max};
  }
  function memePrimitive(a,b){
    return a.metal===b.metal&&a.rough===b.rough&&(a.opacite??1)===(b.opacite??1)&&memesValeurs(a.rgb,b.rgb)&&
      (a.damier??false)===(b.damier??false)&&a.texture===b.texture&&a.carteRugosite===b.carteRugosite&&
      a.carteMetal===b.carteMetal&&a.carteEmission===b.carteEmission&&memesValeurs(a.emission,b.emission)&&
      a.carteNormale===b.carteNormale&&memesValeurs(a.uv,b.uv)&&memesValeurs(a.faces,b.faces)&&memesValeurs(a.pos,b.pos)&&
      a.couleurActive===b.couleurActive&&memesValeurs(a.couleurs,b.couleurs)&&
      memesValeurs(a.affectation,b.affectation)&&(a.matieres===b.matieres||
        (a.matieres?.length===b.matieres?.length&&a.matieres.every((m,i)=>{
          const n=b.matieres[i];
          return m.nom===n.nom&&m.metal===n.metal&&m.rough===n.rough&&(m.opacite??1)===(n.opacite??1)&&memesValeurs(m.rgb,n.rgb)&&memesValeurs(m.emission,n.emission);
        })));
  }
  objets.forEach((o,k)=>{
    // Seule la hiérarchie animée fournit des sommets locaux et porte les poses sur les nœuds.
    let mesh=gltf.meshes.length;
    if(hierarchie&&!o.squelette&&!o.formes&&o.base&&Array.isArray(o.pile)&&!o.pile.length){
      let liste=variantes.get(o.base);
      if(!liste)variantes.set(o.base,liste=[]);
      const partage=liste.find(v=>memePrimitive(v.objet,o));
      if(partage)mesh=partage.mesh;
      else liste.push({objet:o,mesh});
    }
    gltf.nodes.push({name:o.nom,mesh});
    gltf.scenes[0].nodes.push(k);
    if(mesh<gltf.meshes.length)return;

    const {pos,faces}=o, ou='« '+o.nom+' » : ', nf=faces.length, nv=pos.length/3;
    for(let i=0;i<pos.length;i++) if(!(Math.abs(pos[i])<=1e6)) refuser(ou+'coordonnée absente ou hors limites.');
    for(let i=0;i<nf;i++) if(faces[i]>=nv) refuser(ou+'une face désigne un sommet inexistant.');

    // Normales de coin lissées comme studio/rendu.js : pondération par l’angle au
    // sommet et arête vive dès que deux faces divergent de plus de 44°.
    const plan=new Float64Array(nf), angle=new Float64Array(nf);
    const premier=new Int32Array(nv).fill(-1), suivant=new Int32Array(nf);
    for(let i=0;i<nf;i++){suivant[i]=premier[faces[i]];premier[faces[i]]=i;}
    function normalesCoins(positions,sortie,repos){
      for(let i=0;i<nf;i+=3) for(let c=0;c<3;c++){
        const a=3*faces[i+c], b=3*faces[i+(c+1)%3], d=3*faces[i+(c+2)%3];
        const x=positions[b]-positions[a], y=positions[b+1]-positions[a+1], z=positions[b+2]-positions[a+2];
        const u=positions[d]-positions[a], v=positions[d+1]-positions[a+1], w=positions[d+2]-positions[a+2];
        const nx=y*w-z*v, ny=z*u-x*w, nz=x*v-y*u, len=Math.hypot(nx,ny,nz);
        if(!(len>0)){
          if(!repos)refuser(ou+'triangle dégénéré.');
          if(!c)plan.fill(0,i,i+3);
          angle[i+c]=0;
          continue;
        }
        if(!c){plan[i]=nx/len; plan[i+1]=ny/len; plan[i+2]=nz/len;}
        angle[i+c]=Math.atan2(len,x*u+y*v+z*w);
      }
      for(let i=0;i<nf;i++){
        const a=i-i%3, s=faces[i];
        let x=0, y=0, z=0;
        // shortcut: au plus 256 faces lues par sommet (64 à l’écran), à relever si un pôle en compte davantage.
        let budget=256;
        for(let j=premier[s];j!==-1&&budget-->0;j=suivant[j]){
          const b=j-j%3;
          if(plan[a]*plan[b]+plan[a+1]*plan[b+1]+plan[a+2]*plan[b+2]<.72) continue;
          x+=angle[j]*plan[b]; y+=angle[j]*plan[b+1]; z+=angle[j]*plan[b+2];
        }
        const len=Math.hypot(x,y,z);
        if(len>0){x/=len; y/=len; z/=len;}
        else if(repos&&!plan[a]&&!plan[a+1]&&!plan[a+2]){x=repos[3*i];y=repos[3*i+1];z=repos[3*i+2];}
        else {x=plan[a]; y=plan[a+1]; z=plan[a+2];}
        sortie[3*i]=x;sortie[3*i+1]=y;sortie[3*i+2]=z;
      }
    }

    // Les normales et tangentes sont calculées par coin puis compactées sur place.
    const P=new Float32Array(3*nf), N=new Float32Array(3*nf), UV=o.uv?new Float32Array(2*nf):null;
    const couleurs=o.couleurs?.slice();
    const rig=hierarchie&&o.squelette;
    if(rig){
      if(!Array.isArray(rig.os)||rig.os.length<1||rig.os.length>64||
        genre(rig.indices)!=='Uint8Array'||genre(rig.poids)!=='Float32Array'||
        rig.indices.length!==4*nv||rig.poids.length!==4*nv)refuser(ou+'liaison du squelette invalide.');
      for(let s=0;s<nv;s++){
        let somme=0;
        for(let c=4*s;c<4*s+4;c++){
          if(rig.indices[c]>=rig.os.length||!(rig.poids[c]>=0&&rig.poids[c]<=1))refuser(ou+'influence invalide.');
          somme+=rig.poids[c];
        }
        if(Math.abs(somme-1)>1e-6)refuser(ou+'les poids doivent totaliser un.');
      }
    }
    const joints=rig?new Uint8Array(4*nf):null, poids=rig?new Float32Array(4*nf):null;
    const indices=new Uint32Array(nf);
    const tete=new Int32Array(nv).fill(-1), chaine=new Int32Array(nf), n=new Float32Array(3);
    let total=0;
    normalesCoins(pos,N);
    const formes=hierarchie&&o.formes;
    const normalesFormes=[];
    if(formes){
      const positions=new Float64Array(pos.length), vus=new Uint8Array(nv), noms=new Set();
      for(const f of formes){
        if(!f||typeof f.nom!=='string'||!f.nom.trim()||f.nom.length>64||noms.has(f.nom)||
          !Number.isFinite(f.poids)||f.poids<0||f.poids>1||
          genre(f.indices)!=='Uint32Array'||!f.indices.length||f.indices.length>nv||
          genre(f.delta)!=='Float64Array'||f.delta.length!==3*f.indices.length)refuser(ou+'forme invalide.');
        noms.add(f.nom);positions.set(pos);vus.fill(0);
        for(let i=0;i<f.indices.length;i++){
          const s=f.indices[i];
          if(s>=nv||vus[s])refuser(ou+'indice de forme inconnu ou répété.');
          vus[s]=1;
          for(let k=0;k<3;k++){
            const delta=f.delta[3*i+k];
            if(!(Math.abs(delta)<=1e6))refuser(ou+'déplacement de forme hors limites.');
            positions[3*s+k]+=delta;
          }
        }
        const dn=new Float32Array(3*nf);
        normalesCoins(positions,dn,N);
        // Les sommes d’angles peuvent laisser un résidu à la précision machine selon le moteur JS.
        const variation=i=>Math.abs(dn[i]-N[i])<Number.EPSILON?0:dn[i]-N[i];
        for(let i=0;i<dn.length;i+=3){
          const y=variation(i+1);
          dn[i]=variation(i);dn[i+1]=variation(i+2);dn[i+2]=-y;
        }
        normalesFormes.push(dn);
      }
    }
    const T=!o.damier&&o.carteNormale?tangentesGalbe({pos,faces,uv:o.uv,norm:N}):null;
    for(let i=0;i<nf;i++){
      const s=faces[i],d=4*i;
      n[0]=N[3*i]; n[1]=N[3*i+2]; n[2]=-N[3*i+1];
      if(T){
        if(!T[d+3]){
          // UV dégénérés, choisir un axe fixe perpendiculaire à la normale.
          const x=Math.abs(n[0])<.9?1:0,y=1-x,dot=x*n[0]+y*n[1];
          const tx=x-dot*n[0],ty=y-dot*n[1],tz=-dot*n[2],l=Math.hypot(tx,ty,tz);
          T[d]=tx/l;T[d+1]=ty/l;T[d+2]=tz/l;T[d+3]=1;
        }else{
          const y=T[d+1];T[d+1]=T[d+2];T[d+2]=-y;
        }
      }
      // Neutraliser les résidus de trigonométrie autour de zéro avant de comparer les coins.
      for(let k=0;k<3;k++){
        if(Math.abs(n[k])<1e-14)n[k]=0;
        if(T&&Math.abs(T[d+k])<1e-14)T[d+k]=0;
      }
      // Recherche bornée elle aussi : au-delà, un sommet en double vaut mieux qu’un export figé.
      let j=tete[s], essais=256;
      const u=o.uv?.[2*i], v=o.uv?.[2*i+1];
      while(j!==-1&&(N[3*j]!==n[0]||N[3*j+1]!==n[1]||N[3*j+2]!==n[2]||
        (couleurs&&(couleurs[3*j]!==couleurs[3*i]||couleurs[3*j+1]!==couleurs[3*i+1]||couleurs[3*j+2]!==couleurs[3*i+2]))||
        (formes&&normalesFormes.some(dn=>dn[3*j]!==dn[3*i]||dn[3*j+1]!==dn[3*i+1]||dn[3*j+2]!==dn[3*i+2]))||
        (T&&(T[4*j]!==T[d]||T[4*j+1]!==T[d+1]||T[4*j+2]!==T[d+2]||T[4*j+3]!==T[d+3]))||
        (UV&&(UV[2*j]!==u||UV[2*j+1]!==Math.fround(1-v))))) j=essais-->0?chaine[j]:-1;
      if(j===-1){
        j=total++;
        chaine[j]=tete[s]; tete[s]=j;
        N.set(n,3*j);
        if(couleurs&&i!==j)couleurs.copyWithin(3*j,3*i,3*i+3);
        if(formes&&i!==j)for(const dn of normalesFormes)dn.copyWithin(3*j,3*i,3*i+3);
        if(rig){
          joints.set(rig.indices.subarray(4*s,4*s+4),4*j);
          poids.set(rig.poids.subarray(4*s,4*s+4),4*j);
        }
        if(T&&i!==j)T.copyWithin(4*j,d,d+4);
        P[3*j]=pos[3*s]/1000; P[3*j+1]=pos[3*s+2]/1000; P[3*j+2]=-pos[3*s+1]/1000;
        if(UV){UV[2*j]=u; UV[2*j+1]=1-v;}
      }
      indices[i]=j;
    }

    const {min,max}=bornesPosition(P.subarray(0,3*total));
    // L’indice 65535 est réservé en 16 bits.
    const court=total<=65535, base=gltf.accessors.length;
    // Partager les attributs de tous les coins, y compris les coutures UV et les formes.
    const lots=o.matieres?Array.from({length:1+o.matieres.length},()=>[]):[indices];
    if(o.matieres)for(let i=0;i<nf;i+=3)lots[o.affectation[i/3]].push(indices[i],indices[i+1],indices[i+2]);
    const premierLot=lots.findIndex(l=>l.length);
    function accesIndices(lot){
      const tab=court?Uint16Array.from(lot):lot===indices?indices:Uint32Array.from(lot);
      return {bufferView:vue(tab,34963),componentType:court?5123:5125,count:tab.length,type:'SCALAR'};
    }
    gltf.accessors.push(
      accesIndices(lots[premierLot]),
      {bufferView:vue(P.subarray(0,3*total),34962),componentType:5126,count:total,type:'VEC3',min,max},
      {bufferView:vue(N.subarray(0,3*total),34962),componentType:5126,count:total,type:'VEC3'});
    if(UV) gltf.accessors.push({bufferView:vue(UV.subarray(0,2*total),34962),componentType:5126,count:total,type:'VEC2'});
    if(T) gltf.accessors.push({bufferView:vue(T.subarray(0,4*total),34962),componentType:5126,count:total,type:'VEC4'});
    const texture=o.damier===true?'damier':o.texture;
    const materiauBase=gltf.materials.length;
    if(lots[0].length)gltf.materials.push(materiau(o,texture!==undefined&&texture!=='damier'));
    const attributes={POSITION:base+1,NORMAL:base+2};
    if(UV) attributes.TEXCOORD_0=base+3;
    if(T) attributes.TANGENT=base+4;
    if(couleurs)attributes.COLOR_0=gltf.accessors.push({
      bufferView:vue(couleurs.subarray(0,3*total),34962),componentType:5126,count:total,type:'VEC3'})-1;
    if(rig){
      attributes.JOINTS_0=gltf.accessors.push({bufferView:vue(joints.subarray(0,4*total),34962),componentType:5121,count:total,type:'VEC4'})-1;
      attributes.WEIGHTS_0=gltf.accessors.push({bufferView:vue(poids.subarray(0,4*total),34962),componentType:5126,count:total,type:'VEC4'})-1;
    }
    const rug=o.damier?undefined:o.carteRugosite,metal=o.damier?undefined:o.carteMetal;
    if((rug||metal)&&!cartesRugosite.has(rug))cartesRugosite.set(rug,new Map());
    for(const [image,champ,registre] of [[texture,'baseColorTexture',textures],
        [rug??metal,'metallicRoughnessTexture',cartesRugosite.get(rug)],
        [o.damier?undefined:o.carteNormale,'normalTexture',cartesNormales],
        [o.damier?undefined:o.carteEmission,'emissiveTexture',textures]]){
      if(image===undefined||!lots[0].length)continue;
      const pbr=champ==='metallicRoughnessTexture',cle=pbr?metal:image;
      let index=registre.get(cle);
      if(index===undefined){
        if(pbr&&(octetsCartesPBR+=image.pixels.length)>24*1024*1024)refuser(ou+'les textures PBR combinées dépassent 24 Mio.');
        const damier=image==='damier', filtre=damier?9728:9729;
        // En haut du PNG, V est proche de 1 dans Galbe. La première case est sombre.
        const png=damier?new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,8,0,0,0,8,8,6,0,0,0,196,15,190,139,0,0,0,25,73,68,65,84,120,218,99,72,72,72,248,15,2,184,104,6,124,146,32,154,97,88,152,0,0,166,148,195,97,131,240,153,248,0,0,0,0,73,69,78,68,174,66,96,130]):pngTexture(image,pbr&&rug,pbr&&metal);
        gltf.images??=[];
        gltf.samplers??=[];
        gltf.textures??=[];
        let sampler=gltf.samplers.findIndex(s=>s.magFilter===filtre);
        if(sampler<0) sampler=gltf.samplers.push({magFilter:filtre,minFilter:filtre,wrapS:10497,wrapT:10497})-1;
        const source=gltf.images.push({bufferView:vue(png),mimeType:'image/png'})-1;
        index=gltf.textures.push({sampler,source})-1;
        registre.set(cle,index);
      }
      const materiel=gltf.materials[materiauBase];
      if(pbr&&metal)materiel.extras={galbeCarteMetal:true,galbeCarteRugosite:!!rug};
      if(champ==='normalTexture'||champ==='emissiveTexture')materiel[champ]={index};
      else materiel.pbrMetallicRoughness[champ]={index};
    }
    const maillage={name:o.nom,primitives:[]};
    for(let i=premierLot;i<lots.length;i++){
      if(!lots[i].length)continue;
      let material=materiauBase;
      if(i)material=gltf.materials.push(materiau(o.matieres[i-1]))-1;
      maillage.primitives.push({attributes,indices:i===premierLot?base:gltf.accessors.push(accesIndices(lots[i]))-1,material});
    }
    if(formes){
      const rang=new Int32Array(nv);
      const targets=formes.map((f,k)=>{
        rang.fill(-1);
        for(let j=0;j<f.indices.length;j++)rang[f.indices[j]]=3*j;
        const dp=new Float32Array(3*total);
        for(let i=0;i<nf;i++){
          const j=rang[faces[i]],d=3*indices[i];
          if(j<0)continue;
          dp[d]=f.delta[j]/1000;dp[d+1]=f.delta[j+2]/1000;dp[d+2]=-f.delta[j+1]/1000;
        }
        const {min,max}=bornesPosition(dp);
        return {
          POSITION:gltf.accessors.push({bufferView:vue(dp,34962),componentType:5126,count:total,type:'VEC3',min,max})-1,
          NORMAL:gltf.accessors.push({bufferView:vue(normalesFormes[k].subarray(0,3*total),34962),componentType:5126,count:total,type:'VEC3'})-1
        };
      });
      for(const primitive of maillage.primitives)primitive.targets=targets;
      maillage.extras={targetNames:formes.map(f=>f.nom)};
    }
    gltf.meshes.push(maillage);
  });

  if(hierarchie)hierarchie(gltf,vue);
  if(hierarchie)objets.forEach((o,i)=>{
    const rig=o.squelette, formes=o.formes, canaux=o.mouvement||formes;
    if(!rig&&!formes)return;
    const joints=[],temps=new Set([0]);
    let porteur=i;
    function ajouterTemps(t){
      if(!Number.isFinite(t)||t<0||t>10)refuser('Temps de pose hors limites.');
      temps.add(t);
    }
    if(rig){
      const objet=gltf.nodes[i], mesh=objet.mesh, liaisons=new Float32Array(16*rig.os.length);
      const convertir=([x,y,z])=>[x/1000,z/1000,-y/1000];
      let racine;
      rig.os.forEach((os,j)=>{
        const parent=os.parent;
        if(!Number.isInteger(parent)||parent< -1||parent>=j||(parent===-1&&racine!==undefined))refuser('Parent d’os invalide.');
        const origine=parent===-1?[0,0,0]:rig.os[parent].tete;
        const translation=convertir(os.tete.map((v,k)=>v-origine[k]));
        const node=gltf.nodes.push({name:os.nom,translation})-1;
        joints.push(node);
        if(parent===-1)racine=node;
        ((parent===-1?objet:gltf.nodes[joints[parent]]).children??=[]).push(node);
        const [x,y,z]=convertir(os.tete);
        liaisons.set([1,0,0,0,0,1,0,0,0,0,1,0,-x,-y,-z,1],16*j);
        if(canaux)return;
        // Entre deux clés rapprochées, 30 Hz seuls peuvent effacer un tour entier.
        for(const [k,cle] of os.cles.entries()){
          ajouterTemps(cle.t);
          if(!k)continue;
          const debut=os.cles[k-1],arc=cle.r.reduce((s,v,d)=>s+Math.abs(v-debut.r[d]),0);
          const pas=Math.ceil(arc/60);
          let precedent=Math.fround(debut.t);
          for(let l=1;l<pas;l++){
            const t=debut.t+(cle.t-debut.t)*l/pas;
            if(Math.fround(t)<=precedent||Math.fround(t)>=Math.fround(cle.t))refuser('Rotation trop rapide pour le GLB.');
            ajouterTemps(t);
            precedent=Math.fround(t);
            if(temps.size>4096)refuser('Trop d’échantillons de rotation pour le GLB.');
          }
        }
      });
      if(!canaux)for(const ik of rig.ik)for(const cible of ik.cibles)ajouterTemps(cible.t);
      const inverseBindMatrices=gltf.accessors.push({bufferView:vue(liaisons),componentType:5126,count:joints.length,type:'MAT4'})-1;
      const skin=(gltf.skins??=[]).push({joints,skeleton:racine,inverseBindMatrices})-1;
      delete objet.mesh;
      porteur=gltf.nodes.push({name:o.nom,mesh,skin})-1;
      gltf.scenes[0].nodes.push(porteur);
    }
    let distincts;
    if(canaux){
      distincts=instantsMouvement(o);
      if(!Array.isArray(distincts)||distincts[0]!==0||distincts.length>4096||
        distincts.some((t,k)=>!Number.isFinite(t)||t>10||k&&Math.fround(t)<=Math.fround(distincts[k-1])))
        refuser('Instants de mouvement invalides pour le GLB.');
    }else{
      const fin=Math.max(...temps);
      for(let n=1;n/30<fin;n++)temps.add(n/30);
      const instants=Array.from(temps).sort((a,b)=>a-b);
      // Chaque temps glTF doit rester distinct même après conversion en float32.
      distincts=instants.filter((t,k)=>!k||Math.fround(t)>Math.fround(instants[k-1]));
    }
    const poids=formes?new Float32Array(formes.length*distincts.length):null;
    const pistes=joints.map(()=>new Float32Array(4*distincts.length));
    distincts.forEach((t,k)=>{
      const valeurs=canaux?evaluerCanaux(o,t):null;
      if(formes){
        if(!Array.isArray(valeurs.formes)||valeurs.formes.length!==formes.length||
          valeurs.formes.some(v=>!Number.isFinite(v)||v<0||v>1))refuser('Poids de forme invalide.');
        poids.set(valeurs.formes,k*formes.length);
      }
      if(!rig)return;
      const {poses}=evaluerOs(rig,t,o.mouvement?valeurs.os:undefined);
      poses.forEach(({q},j)=>{
        const rotation=[q[0],q[2],-q[1],q[3]], piste=pistes[j];
        const inverser=k&&rotation.reduce((s,v,c)=>s+v*piste[4*k-4+c],0)<0;
        piste.set(inverser?rotation.map(v=>-v):rotation,4*k);
      });
    });
    let input;
    function ecrirePiste(piste,taille,node,path,type){
      const initiale=Array.from(piste.subarray(0,taille));
      gltf.nodes[node][path]=initiale;
      if(!piste.some((v,c)=>v!==initiale[c%taille]))return;
      const animation=(gltf.animations??=[{name:'Galbe',channels:[],samplers:[]}])[0];
      input??=gltf.accessors.push({bufferView:vue(Float32Array.from(distincts)),componentType:5126,
        type:'SCALAR',count:distincts.length,min:[0],max:[Math.fround(distincts[distincts.length-1])]})-1;
      const output=gltf.accessors.push({bufferView:vue(piste),componentType:5126,type,count:type==='SCALAR'?piste.length:distincts.length})-1;
      const sampler=animation.samplers.push({input,output,interpolation:'LINEAR'})-1;
      animation.channels.push({sampler,target:{node,path}});
    }
    pistes.forEach((piste,j)=>ecrirePiste(piste,4,joints[j],'rotation','VEC4'));
    if(formes)ecrirePiste(poids,formes.length,porteur,'weights','SCALAR');
  });
  if(plateau){
    const axe=([x,y,z])=>[x,z,-y];
    function placer(noeud,pose){
      const translation=axe(pose.position).map(v=>v/1000);
      if(pose.cible){
        const {droite,haut,avant}=cameraPerspective(4,3,pose);
        // Colonnes locales glTF : +X à droite, +Y en haut, −Z vers la cible.
        noeud.matrix=[...axe(droite),0,...axe(haut),0,...axe(avant),0,...translation,1];
      }else noeud.translation=translation;
      gltf.scenes[0].nodes.push(gltf.nodes.push(noeud)-1);
    }
    if(plateau.camera){
      const c=plateau.camera, aspectRatio=4/3;
      const camera=(gltf.cameras??=[]).push({name:c.nom,type:'perspective',perspective:{
        yfov:2*Math.atan(c.capteur/(2*c.focale*aspectRatio)),aspectRatio,znear:1e-6}})-1;
      if(!c.cles)placer({name:c.nom,camera},c);
      else{
        verifierPlateau({camera:c});
        const points=pisteCameraGLB(c),premier=points[0];
        const node=gltf.nodes.push({name:c.nom,camera,translation:premier.translation,rotation:premier.rotation,
          extras:{galbeCamera:c}})-1;
        gltf.scenes[0].nodes.push(node);
        const animation=(gltf.animations??=[{name:'Galbe',channels:[],samplers:[]}])[0];
        const temps=Float32Array.from(points,p=>p.t);
        const input=gltf.accessors.push({bufferView:vue(temps),componentType:5126,
          type:'SCALAR',count:temps.length,min:[temps[0]],max:[temps.at(-1)]})-1;
        for(const [path,type] of [['translation','VEC3'],['rotation','VEC4']]){
          const valeurs=Float32Array.from(points.flatMap(p=>p[path]));
          const output=gltf.accessors.push({bufferView:vue(valeurs),componentType:5126,type,count:temps.length})-1;
          const sampler=animation.samplers.push({input,output,interpolation:'LINEAR'})-1;
          animation.channels.push({sampler,target:{node,path}});
        }
      }
    }
    if(plateau.lumieres?.length){
      const extension='KHR_lights_punctual';
      const {lights}=((gltf.extensions??={})[extension]??={lights:[]});
      if(!(gltf.extensionsUsed??=[]).includes(extension))gltf.extensionsUsed.push(extension);
      for(const l of plateau.lumieres){
        const type={soleil:'directional',point:'point',spot:'spot'}[l.type];
        const lumiere={name:l.nom,type,color:l.rgb.map(lin),intensity:l.intensite};
        if(type==='spot')lumiere.spot={innerConeAngle:l.interieur*Math.PI/180,outerConeAngle:l.exterieur*Math.PI/180};
        const light=lights.push(lumiere)-1;
        placer({name:l.nom,extensions:{[extension]:{light}}},{nom:l.nom,position:l.position,cible:l.cible,roulis:0,capteur:1,focale:1});
      }
    }
  }
  gltf.buffers[0].byteLength=octets;
  // JSON en ASCII pur : les accents passent en \uXXXX, sans TextEncoder.
  let json=JSON.stringify(gltf).replace(/[\u007f-￿]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
  json+=' '.repeat(-json.length&3);
  const glb=new Uint8Array(28+json.length+octets), vue32=new DataView(glb.buffer);
  [0x46546C67,2,glb.length,json.length,0x4E4F534A].forEach((v,i)=>vue32.setUint32(4*i,v,true));
  for(let i=0;i<json.length;i++) glb[20+i]=json.charCodeAt(i);
  vue32.setUint32(20+json.length,octets,true);
  vue32.setUint32(24+json.length,0x004E4942,true);
  // Les tableaux typés sont copiés octet par octet : glTF est petit-boutiste, comme les machines visées.
  for(const [debut,d] of blocs) glb.set(new Uint8Array(d.buffer,d.byteOffset,d.byteLength),28+json.length+debut);
  return glb;
}
