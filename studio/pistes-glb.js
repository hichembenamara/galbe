function anglesQuaternion([x,y,z,w],precedent){
  const rad=Math.PI/180;
  const sin=2*(w*y-z*x), ax=1-2*(x*x+y*y), az=1-2*(y*y+z*z);
  const bx=2*(w*x+y*z),bz=2*(w*z+x*y),cos=Math.hypot(az,bz);
  const proche=(a,b)=>a+360*Math.round((b-a)/360);
  let r;
  if(cos<1e-12){
    // Au pôle, seule x − signe(y)·z est déterminée. Garder la branche la plus proche.
    const signe=Math.sign(sin),[px,,pz]=precedent??[0,0,0], ancien=px-signe*pz;
    const delta=proche(2*Math.atan2(x,w)/rad,ancien)-ancien;
    r=[px+delta/2,proche(signe*90,precedent?.[1]??0),pz-signe*delta/2];
  }else{
    r=[Math.atan2(bx,ax)/rad,Math.atan2(sin,cos)/rad,Math.atan2(bz,az)/rad];
    if(precedent){
      const branches=[r,[r[0]+180,180-r[1],r[2]+180]].map(a=>a.map((v,i)=>proche(v,precedent[i])));
      const distance=a=>a.reduce((s,v,i)=>s+(v-precedent[i])**2,0);
      r=distance(branches[0])<=distance(branches[1])?branches[0]:branches[1];
    }
  }
  return r;
}

// Les poses restent dans le repère local du parent. L’animation travaille en secondes.
function lirePosesGLB({doc,acces},objets,roles=new Map(),cameraAnimee){
  function exiger(test,message){if(!test)throw Error('Pose GLB — '+message+'.')}
  const rad=Math.PI/180, produit=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
  const dedans=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
  function verifierVecteur(v,n){
    exiger((Array.isArray(v)||ArrayBuffer.isView(v))&&v.length===n&&Array.from(v).every(Number.isFinite),'vecteur invalide');
  }
  function quaternion(v){
    verifierVecteur(v,4);
    const norme=Math.hypot(...v);
    exiger(Math.abs(norme-1)<=1e-5,'quaternion non unitaire');
    return [v[0]/norme,-v[2]/norme,v[1]/norme,v[3]/norme];
  }
  function vecteur(v,champ){
    verifierVecteur(v,3);
    const [x,y,z]=v, p=champ==='p', resultat=p?[1000*x,-1000*z,1000*y]:[x,z,y];
    exiger(resultat.every(a=>p?dedans(a,-1e6,1e6):dedans(a,.001,1000)),'translation ou échelle hors limites');
    return resultat;
  }
  function angles(q,precedent){
    const r=anglesQuaternion(q,precedent);
    exiger(r.every(v=>dedans(v,-36000,36000)),'rotation déroulée hors limites');
    return r;
  }
  function depuisAngles(r){
    const [x,y,z]=r.map(v=>v*rad/2);
    const cx=Math.cos(x),cy=Math.cos(y),cz=Math.cos(z),sx=Math.sin(x),sy=Math.sin(y),sz=Math.sin(z);
    return [sx*cy*cz-cx*sy*sz,cx*sy*cz+sx*cy*sz,cx*cy*sz-sx*sy*cz,cx*cy*cz+sx*sy*sz];
  }
  const interpoler=(a,b,u)=>a.map((v,i)=>(1-u)*v+u*b[i]);
  function segmentRotation(ta,tb,qa,qb,ra,rb,sortie){
    if(produit(qa,qb)<0)qb=qb.map(v=>-v);
    const arc=Math.acos(Math.min(1,produit(qa,qb)));
    function slerp(u){
      if(arc<1e-7)return interpoler(qa,qb,u);
      const a=Math.sin((1-u)*arc)/Math.sin(arc), b=Math.sin(u*arc)/Math.sin(arc);
      return qa.map((v,i)=>a*v+b*qb[i]);
    }
    // Borne de la dérivée seconde du produit des trois quaternions d’Euler et du SLERP.
    // Sur [u,v], l’écart à la corde est au plus M·(v−u)²/8 en norme euclidienne.
    const courbure=(ra.reduce((n,a,i)=>n+Math.abs(a-rb[i]),0)*rad/2)**2+arc**2;
    const signe=produit(depuisAngles(ra),qa)<0?-1:1, limite=2*Math.sin(.07*rad/4);
    function ecart(u){
      const e=depuisAngles(interpoler(ra,rb,u)), q=slerp(u);
      return Math.hypot(...q.map((v,i)=>e[i]-signe*v));
    }
    function certifier(a,b,da,db){
      if(Math.max(da,db)>limite)return false;
      if(Math.max(da,db)+courbure*(b-a)**2/8<=limite)return true;
      if(b-a<1/1024)return false;
      const m=(a+b)/2,dm=ecart(m);
      return certifier(a,m,da,dm)&&certifier(m,b,dm,db);
    }
    if(!certifier(0,1,ecart(0),ecart(1))){
      const t=Math.fround((ta+tb)/2);
      exiger(t>ta&&t<tb,'rotation trop rapide pour la précision des temps');
      const q=slerp((t-ta)/(tb-ta)), r=angles(q,ra);
      segmentRotation(ta,t,qa,q,ra,r,sortie);
      const milieu=sortie.at(-1).v;
      segmentRotation(t,tb,q,qb,milieu,angles(qb,milieu),sortie);
    }else{
      exiger(sortie.length<4096,'plus de 4 096 échantillons de rotation nécessaires');
      sortie.push({t:tb,v:rb});
    }
  }
  function reduire(points,axes,tolerance){
    // L’écart entre deux courbes affines par morceaux atteint son maximum à une de leurs clés.
    const fin=points.length-1,retenir=new Set([0,fin]),intervalles=[[0,fin]];
    while(intervalles.length){
      const [a,b]=intervalles.pop(),g=points[a],d=points[b];
      let ecart=tolerance,coupe;
      for(let i=a+1;i<b;i++){
        const u=(points[i].t-g.t)/(d.t-g.t);
        for(const axe of axes){
          const delta=Math.abs(points[i].v[axe]-((1-u)*g.v[axe]+u*d.v[axe]));
          if(delta>ecart){ecart=delta;coupe=i;}
        }
      }
      if(coupe!==undefined){
        retenir.add(coupe);
        exiger(retenir.size<=301,'plus de 301 clés nécessaires pour respecter la tolérance par axe de '+tolerance);
        intervalles.push([a,coupe],[coupe,b]);
      }
    }
    return Array.from(retenir).sort((a,b)=>a-b).map(i=>points[i]);
  }
  // Conserver les échantillons source tant que les limites Galbe le permettent.
  const reductions=new Map();
  function cles(points,axes,tolerance,convertir){
    if(points.every(p=>axes.every(k=>p.v[k]===points[0].v[k])))return [convertir(points[0])];
    const compactes=()=>reduire(points,axes,tolerance).map(convertir);
    if(points.length>301)return compactes();
    const completes=points.map(convertir);
    reductions.set(completes,compactes);
    return completes;
  }
  function compacter(pistes){
    for(const piste of pistes){
      const reduire=reductions.get(piste.cles);
      if(reduire)piste.cles=reduire();
    }
  }
  exiger(Array.isArray(objets)&&objets.length===doc.nodes.length,'objets et nœuds incohérents');
  const resultat=objets.map((o,i)=>{
    if(o===null)return null;
    const n=doc.nodes[i];
    exiger(n&&n.matrix===undefined,'matrice de transformation du maillage non prise en charge');
    return {...o,p:vecteur(n.translation===undefined?[0,0,0]:n.translation,'p'),
      r:angles(quaternion(n.rotation===undefined?[0,0,0,1]:n.rotation)),
      s:vecteur(n.scale===undefined?[1,1,1]:n.scale,'s'),
      ...o.formes&&{formes:o.formes.map(f=>({...f}))},
      ...o.squelette&&{squelette:{...o.squelette,os:o.squelette.os.map(os=>({...os}))}}};
  });
  const lies=new Set();
  for(const [node,role] of roles){
    const o=resultat[role.objet],n=doc.nodes[node];
    exiger(n&&o,'rôle de nœud sans objet');
    if(role.porteur){lies.add(role.objet);continue}
    const os=o.squelette?.os[role.os];
    exiger(os&&n.weights===undefined,'articulation absente ou poids de forme sur un os');
    if(n.rotation!==undefined){
      const r=angles(quaternion(n.rotation));
      os.cles=r.some(v=>v!==0)?[{t:0,r}]:[];
    }
  }
  for(const [node,n] of doc.nodes.entries())if(n.weights!==undefined){
    const role=roles.get(node),o=resultat[role?.objet??node];
    exiger((role?role.porteur:!lies.has(node))&&o?.formes?.length,'poids sans maillage à formes');
    verifierVecteur(n.weights,o.formes.length);
    n.weights.forEach((v,k)=>{
      exiger(dedans(v,0,1),'poids de forme hors limites');
      o.formes[k].poids=v;
    });
  }
  if(doc.animations===undefined)return resultat;
  exiger(Array.isArray(doc.animations)&&doc.animations.length===1,'une seule animation prise en charge');
  const a=doc.animations[0],nom=a?.name===undefined?'Animation GLB':a.name;
  exiger(typeof nom==='string'&&nom.trim()&&nom.length<=64,'nom d’animation invalide');
  exiger(Array.isArray(a?.channels)&&a.channels.length>0&&a.channels.length<=4*objets.length&&
    Array.isArray(a.samplers)&&a.samplers.length>0,'canaux ou échantillonneurs invalides');
  const pistes=new Map(),tenues=new Map(),cibles=new Set();
  let duree=0;
  for(const c of a.channels){
    const node=c?.target?.node,path=c?.target?.path;
    if(cameraAnimee!==undefined&&node===cameraAnimee)continue; // Canal déjà validé et lu par lirePlateauGLB.
    const role=roles.get(node),proprietaire=role?.objet??node,o=resultat[proprietaire];
    exiger(Number.isInteger(node)&&o,'cible d’animation absente ou de plateau');
    exiger(['translation','rotation','scale','weights'].includes(path),'cible d’animation non prise en charge');
    const champ={translation:'p',rotation:'r',scale:'s',weights:'formes'}[path],id=node+'/'+champ;
    const poids=champ==='formes',joint=role!==undefined&&!role.porteur;
    exiger(poids?o.formes?.length&&(role?role.porteur:!lies.has(node)):!role||joint&&champ==='r',
      'canal incompatible avec le rôle du nœud ou formes absentes');
    exiger(!cibles.has(id),'canal d’animation en double');cibles.add(id);
    const sampler=Number.isInteger(c.sampler)&&a.samplers[c.sampler];
    exiger(sampler&&(sampler.interpolation===undefined||sampler.interpolation==='LINEAR'),'échantillonneur LINEAR attendu');
    const n=poids?o.formes.length:champ==='r'?4:3,temps=acces(sampler.input,'SCALAR',[5126]);
    const v=acces(sampler.output,poids?'SCALAR':'VEC'+n,[5126]);
    exiger(temps.length>=1&&temps.length<=4096&&v.length===temps.length*n,'nombre de clés source invalide (1 à 4 096)');
    let precedent;
    const points=[];
    for(let i=0;i<temps.length;i++){
      const t=temps[i];
      exiger(dedans(t,0,10)&&(!i||t>temps[i-1]),'temps invalides (0 à 10 s, ordre strict)');
      const valeur=v.subarray(n*i,n*(i+1));
      if(champ==='r'){
        const repos=joint?o.squelette.os[role.os].cles[0]?.r:o.r;
        const q=quaternion(valeur),r=angles(q,points.at(-1)?.v??repos);
        if(i)segmentRotation(temps[i-1],t,precedent,q,points.at(-1).v,r,points);
        else points.push({t,v:r});
        precedent=q;
      }else if(poids){
        exiger(valeur.every(x=>dedans(x,0,1)),'poids de forme animé hors limites');
        points.push({t,v:valeur});
      }else points.push({t,v:vecteur(valeur,champ)});
    }
    duree=Math.max(duree,temps[temps.length-1]);
    if(!pistes.has(proprietaire))pistes.set(proprietaire,[]);
    if(joint){
      // 0,07° pour le SLERP et 0,01° par axe d’Euler, soit au plus 0,10° en orientation.
      o.squelette.os[role.os].cles=cles(points,[0,1,2],.01,({t,v})=>({t,r:v}));
      continue;
    }
    const locales=pistes.get(proprietaire);
    for(let i=0;i<(poids?n:3);i++){
      const tolerance={p:.01,r:.01,s:.00001,formes:.00001}[champ];
      locales.push({canal:poids?'forme.'+i:champ+'.'+'xyz'[i],
        cles:cles(points,[i],tolerance,({t,v})=>({t,v:v[i],mode:'lineaire'}))});
    }
    // Après la bande, Galbe revient à ses valeurs de base. Y tenir la dernière pose glTF.
    if(poids)o.formes.forEach((f,i)=>{f.poids=points.at(-1).v[i]});
    else{
      if(!tenues.has(proprietaire))tenues.set(proprietaire,{p:o.p,r:o.r,s:o.s});
      tenues.get(proprietaire)[champ]=points.at(-1).v;
    }
  }
  if(!pistes.size&&cameraAnimee!==undefined)return resultat;
  exiger(duree>0,'animation de durée nulle non prise en charge');
  for(const [node,canaux] of pistes){
    const o=resultat[node];
    if(o.squelette){
      const os=o.squelette.os;
      const tenir=!canaux.length&&!os.some(b=>b.cles.at(-1)?.t===duree);
      function admissible(){
        const instants=new Set(tenir?[0,duree]:[0]);
        let total=tenir?1:0;
        for(const b of os){
          total+=b.cles.length;
          for(const c of b.cles)instants.add(c.t);
        }
        return total<=4096&&instants.size<=601&&(!tenir||os.some(b=>b.cles.length<301));
      }
      if(!admissible())compacter(os);
      exiger(admissible(),'budget dépassé (301 clés par os, 4 096 clés ou 601 instants par squelette)');
      if(tenir){
        // Sans action de mixage, la dernière clé d’os conserve la durée globale du clip.
        const b=os.find(b=>b.cles.length&&b.cles.length<301)??os.find(b=>b.cles.length<301);
        b.cles=[...b.cles,{t:duree,r:b.cles.at(-1)?.r??[0,0,0]}];
      }
    }
    if(!canaux.length)continue;
    if(tenues.has(node))o.cles=[{t:duree,...tenues.get(node)}];
    const total=()=>canaux.reduce((n,p)=>n+p.cles.length,0);
    if(total()>4096)compacter(canaux);
    exiger(total()<=4096,'plus de 4 096 clés pour un objet');
    o.mouvement={actions:[{nom,duree,pistes:canaux}],bandes:[{action:nom,debut:0,duree}],pilotes:[]};
  }
  return resultat;
}
