// Transport rigide local depuis le triangle au repos. Les poids barycentriques suivent sa déformation.
var {echantillonnerAncrages,suivreInstances,deroulerEuler,matriceEuler}=(()=>{
  const axes=[0,1,2],rad=Math.PI/180;
  const croix=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const transposee=m=>[m[0],m[3],m[6],m[1],m[4],m[7],m[2],m[5],m[8]];
  function composer(a,b){
    const r=Array(9);
    for(const i of axes)for(const j of axes)r[3*i+j]=a[3*i]*b[j]+a[3*i+1]*b[3+j]+a[3*i+2]*b[6+j];
    return r;
  }
  function repere(pos,[a,b,c]){
    const ab=axes.map(k=>pos[b+k]-pos[a+k]),ac=axes.map(k=>pos[c+k]-pos[a+k]);
    const n=croix(ab,ac),aire=Math.hypot(...n),longueur=Math.hypot(...ab);
    if(!(aire>1e-9*longueur*Math.hypot(...ac)))throw Error('Ancrage — triangle aplati.');
    const x=ab.map(v=>v/longueur),z=n.map(v=>v/aire);
    return transposee([...x,...croix(z,x),...z]);
  }
  function echantillonnerAncrages(support,racines,temps){
    const {faces,pos}=support.base,parFace=new Map(),nombre=racines.length/17;
    if(!(racines instanceof Float64Array)||!Number.isInteger(nombre))throw Error('Ancrage — racines invalides.');
    for(let i=0;i<nombre;i++){
      const face=racines[17*i];
      if(!Number.isInteger(face)||face<0||3*face+2>=faces.length)throw Error('Ancrage — face inconnue.');
      const poids=racines.subarray(17*i+1,17*i+4);
      if(!poids.every(v=>Number.isFinite(v)&&v>=0&&v<=1)||Math.abs(poids[0]+poids[1]+poids[2]-1)>1e-10)
        throw Error('Ancrage — poids barycentriques invalides.');
      if(!parFace.has(face)){
        const coins=axes.map(k=>3*faces[3*face+k]);
        parFace.set(face,{coins,inverse:transposee(repere(pos,coins)),indices:[]});
      }
      parFace.get(face).indices.push(i);
    }
    return temps.map(t=>{
      const deformee=poserPeau(support,t),trame=new Float64Array(12*nombre);
      for(const {coins,inverse,indices} of parFace.values()){
        const rotation=composer(repere(deformee,coins),inverse),[a,b,c]=coins;
        for(const i of indices){
          const k=17*i,j=12*i;
          for(const d of axes)trame[j+d]=racines[k+1]*deformee[a+d]+racines[k+2]*deformee[b+d]+racines[k+3]*deformee[c+d];
          trame.set(rotation,j+3);
        }
      }
      return trame;
    });
  }
  function matrice(r){
    const [x,y,z]=r.map(a=>a*rad),cx=Math.cos(x),cy=Math.cos(y),cz=Math.cos(z),sx=Math.sin(x),sy=Math.sin(y),sz=Math.sin(z);
    return [cz*cy,cz*sy*sx-sz*cx,cz*sy*cx+sz*sx,sz*cy,sz*sy*sx+cz*cx,sz*sy*cx-cz*sx,-sy,cy*sx,cy*cx];
  }
  function derouler(m,avant){
    const proche=(a,b)=>a+360*Math.round((b-a)/360),h=Math.hypot(m[0],m[3]);
    const y=Math.atan2(-m[6],h)/rad;
    if(h<1e-12){
      // Au pôle, seule la différence x − signe(y)·z est déterminée.
      const signe=Math.sign(y),ancien=avant[0]-signe*avant[2];
      const delta=proche(Math.atan2(-m[5],m[4])/rad,ancien)-ancien;
      return [avant[0]+delta/2,proche(y,avant[1]),avant[2]-signe*delta/2];
    }
    const x=Math.atan2(m[7],m[8])/rad,z=Math.atan2(m[3],m[0])/rad;
    const solutions=[[x,y,z],[x+180,180-y,z+180]].map(r=>r.map((v,k)=>proche(v,avant[k])));
    const cout=r=>r.reduce((n,v,k)=>n+(v-avant[k])**2,0);
    return cout(solutions[0])<=cout(solutions[1])?solutions[0]:solutions[1];
  }
  function suivreInstances(copies,racines,temps,echantillons){
    if(copies.length*17!==racines.length||temps.length!==echantillons.length||
      echantillons.some(e=>!(e instanceof Float64Array)||e.length!==12*copies.length))throw Error('Ancrage — trames incompatibles.');
    const duree=temps.at(-1),nom='Suivi de surface';
    let deriveMm=0,angleDeg=0;
    const objets=copies.map((copie,i)=>{
      const orientation=matrice(copie.r),decalage=copie.p.map((v,k)=>v-racines[17*i+4+k]),j=12*i;
      const poses=echantillons.map(e=>{
        const m=e.subarray(j+3,j+12);
        const p=axes.map(k=>e[j+k]+m[3*k]*decalage[0]+m[3*k+1]*decalage[1]+m[3*k+2]*decalage[2]);
        return {p,m:composer(m,orientation)};
      });
      const pistes=['p.x','p.y','p.z','r.x','r.y','r.z'].map(canal=>({canal,cles:[]}));
      let r=copie.r;
      for(const [k,pose] of poses.entries()){
        r=derouler(pose.m,r);
        if(k%2===0)for(const [d,v] of [...pose.p,...r].entries())pistes[d].cles.push({t:temps[k],v,mode:'lineaire'});
      }
      // En dehors de sa bande, V10 reprend la transformation de base de l’objet.
      const objet={...copie,p:poses.at(-1).p,r,mouvement:{actions:[{nom,duree,pistes}],bandes:[{action:nom,debut:0,duree}],pilotes:[]}};
      verifierMouvement(objet);
      for(const [k,pose] of poses.entries()){
        const lue=evaluerCanaux(objet,temps[k]),m=matrice(lue.r);
        deriveMm=Math.max(deriveMm,Math.hypot(...lue.p.map((v,d)=>v-pose.p[d])));
        // Pour deux rotations, la norme de Frobenius de leur différence vaut 2√2 sin(angle/2).
        const corde=Math.hypot(...m.map((v,d)=>v-pose.m[d]));
        angleDeg=Math.max(angleDeg,2*Math.asin(Math.min(1,corde/Math.sqrt(8)))/rad);
      }
      return objet;
    });
    return {objets,deriveMm,angleDeg};
  }
  return {echantillonnerAncrages,suivreInstances,deroulerEuler:derouler,matriceEuler:matrice};
})();
