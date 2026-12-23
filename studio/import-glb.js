// Conserver l’indice du nœud de transformation (+1), même si le maillage est porté à part.
async function lireGLB(octets){
  const conteneur=lireConteneurGLB(octets),{doc}=conteneur;
  const exiger=(ok,msg)=>{if(!ok)throw Error('Import GLB — '+msg+'.')};
  const objet=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
  const liste=(v,max)=>Array.isArray(v)&&v.length<=max;
  const indice=(i,n)=>Number.isInteger(i)&&i>=0&&i<n;
  exiger(liste(doc.scenes,1)&&objet(doc.scenes[0])&&(doc.scene===undefined||doc.scene===0),'une seule scène attendue');
  exiger(doc.extensions===undefined||objet(doc.extensions)&&Object.keys(doc.extensions).every(k=>k==='KHR_lights_punctual'),
    'extension de scène inconnue');
  const racines=doc.scenes[0].nodes,noeuds=doc.nodes,{skins=[]}=doc;
  exiger(liste(skins,64)&&liste(noeuds,80+64+256)&&liste(racines,noeuds.length)&&racines.length&&
    liste(doc.meshes,64),'nœuds, armatures ou maillages invalides');
  const parents=new Map(),luminaires=[],roles=new Map(),liaisons=new Map(),utilises=new Set();
  function visiter(i,parent,profondeur){
    exiger(indice(i,noeuds.length)&&objet(noeuds[i]),'nœud invalide');
    exiger(profondeur<=16+64&&!parents.has(i),'cycle, nœud partagé ou hiérarchie trop profonde');
    parents.set(i,parent);
    const n=noeuds[i],enfants=n.children===undefined?[]:n.children;
    exiger(liste(enfants,noeuds.length),'liste d’enfants invalide');
    const lampe=n.extensions!==undefined;
    if(lampe)exiger(objet(n.extensions)&&Object.keys(n.extensions).length===1&&n.extensions.KHR_lights_punctual!==undefined,
      'extension de nœud inconnue');
    if(lampe||n.camera!==undefined){
      exiger(parent===-1&&!enfants.length&&n.mesh===undefined&&n.weights===undefined&&n.skin===undefined&&
        !(lampe&&n.camera!==undefined),'caméra ou lumière attendue à la racine');
      luminaires.push(i);
    }
    for(const j of enfants)visiter(j,i,profondeur+1);
  }
  for(const i of racines)visiter(i,-1,0);
  exiger(parents.size===noeuds.length,'nœud hors scène');

  // Le porteur est séparé de l’objet qui transforme la racine du squelette.
  let nombreOs=0;
  noeuds.forEach((p,porteur)=>{
    if(p.skin===undefined)return;
    exiger(indice(p.skin,skins.length)&&!utilises.has(p.skin)&&objet(skins[p.skin]),'armature absente ou réutilisée');
    utilises.add(p.skin);
    exiger(parents.get(porteur)===-1&&!p.children?.length&&p.matrix===undefined&&p.translation===undefined&&
      p.scale===undefined&&p.rotation===undefined&&indice(p.mesh,doc.meshes.length),'porteur de peau attendu à la racine sans transformation ni enfant');
    const {joints,skeleton:racine,inverseBindMatrices}=skins[p.skin];
    exiger(liste(joints,64)&&joints.length&&joints.every(i=>indice(i,noeuds.length))&&
      new Set(joints).size===joints.length&&joints.includes(racine),'liste des os ou racine invalide');
    exiger((nombreOs+=joints.length)<=256,'plus de 256 os dans la scène');
    const i=parents.get(racine),n=noeuds[i];
    exiger(n&&n.mesh===undefined&&n.weights===undefined&&n.skin===undefined&&!liaisons.has(i),'parent de l’armature absent ou ambigu');
    const matrices=conteneur.acces(inverseBindMatrices,'MAT4',[5126]);
    exiger(matrices.length===16*joints.length,'une matrice de liaison inverse par os attendue');
    const rang=new Map(joints.map((indice,j)=>[indice,j])),ordre=[],os=[];
    function ajouter(j,parent,origine){
      const b=noeuds[j],source=rang.get(j),t=b.translation===undefined?[0,0,0]:b.translation;
      exiger(source!==undefined&&!roles.has(j)&&!liaisons.has(j)&&b.matrix===undefined&&b.mesh===undefined&&
        b.scale===undefined&&b.skin===undefined&&b.weights===undefined&&b.camera===undefined&&b.extensions===undefined&&
        Array.isArray(t)&&t.length===3&&t.every(Number.isFinite),'os partagé ou transformation d’os incompatible');
      const position=t.map((v,k)=>v+origine[k]);
      // Au repos les axes sont parallèles. La rotation du nœud est une pose.
      for(let k=0;k<16;k++){
        const attendu=k>=12&&k<=14?-position[k-12]:Number(k%5===0);
        exiger(Number.isFinite(attendu)&&Math.abs(matrices[source*16+k]-attendu)<=1e-8+Math.abs(attendu)*1e-7,
          'matrice de liaison inverse incompatible avec la translation des os');
      }
      const tete=[1000*position[0],-1000*position[2],1000*position[1]];
      const index=os.length;
      roles.set(j,{objet:i,os:index});ordre[source]=index;
      const segment={nom:b.name===undefined?'Os '+(index+1):b.name,parent,tete,cles:[]};
      os.push(segment);
      for(const enfant of b.children??[])ajouter(enfant,index,position);
      // shortcut: le GLB ne donne ni queue ni rayon. Ajuster ces repères avant un recalcul des enveloppes.
      const suite=(b.children??[]).map(c=>os[roles.get(c).os].tete)
        .find(v=>Math.hypot(...v.map((x,k)=>x-tete[k]))>1e-6);
      const direction=parent<0?[0,0,0]:tete.map((v,k)=>v-os[parent].tete[k]);
      segment.queue=suite??(Math.hypot(...direction)>1e-5?tete.map((v,k)=>v+.6*direction[k]):[tete[0],tete[1],tete[2]+1]);
      segment.rayon=Math.max(1e-6,.2*Math.hypot(...segment.queue.map((v,k)=>v-tete[k])));
    }
    ajouter(racine,-1,[0,0,0]);
    exiger(os.length===joints.length,'os détaché du squelette');
    roles.set(porteur,{objet:i,porteur:true});
    liaisons.set(i,{os,ordre,porteur});
  });
  exiger(utilises.size===skins.length,'armature sans porteur');
  const compte=noeuds.length-luminaires.length-roles.size;
  exiger(compte>=1&&compte<=64,'de 1 à 64 objets attendus');
  const plateau=lirePlateauGLB(doc,luminaires,conteneur.acces);
  conteneur.cartes=await lireCartesGLB(conteneur);
  const cache=new Map();
  let nv=0,nf=0;
  const locaux=noeuds.map((n,i)=>{
    if(roles.has(i)||luminaires.includes(i))return null;
    const lien=liaisons.get(i),m=lien?noeuds[lien.porteur]:n;
    exiger(indice(m.mesh,doc.meshes.length),'maillage absent ou nœud vide non pris en charge');
    const nom=n.name??m.name??doc.meshes[m.mesh]?.name??'Maillage '+(i+1);
    exiger(typeof nom==='string'&&nom.trim()&&nom.length<=80,'nom de maillage invalide');
    if(!cache.has(m.mesh))cache.set(m.mesh,lireGeometrieGLB(conteneur,m.mesh,lien?.os.length??0));
    const {influences,...geometrie}=cache.get(m.mesh);
    exiger(!!influences===!!lien,'même maillage avec et sans peau');
    nv+=geometrie.base.pos.length/3;nf+=geometrie.base.faces.length/3;
    exiger(nv<=300000&&nf<=200000,'budget de scène dépassé');
    if(lien){
      const {poids}=influences,{os,ordre}=lien;
      const indices=influences.indices.map((j,k)=>{
        exiger(j<ordre.length,'influence sur un os inconnu');
        return poids[k]?ordre[j]:0;
      });
      geometrie.squelette={os,indices,poids,ik:[],exposant:2};
    }
    return {...objetScene(i+1,nom,geometrie.base),...geometrie,parent:parents.get(i)+1};
  });
  const objets=lirePosesGLB(conteneur,locaux,roles,plateau?.camera?.cles?luminaires.find(i=>noeuds[i].camera!==undefined):undefined).filter(Boolean);
  const prochainObjet=noeuds.length+1;
  const scene={galbeScene:versionScene(objets,prochainObjet,plateau),actif:objets[0].id,objets,prochainObjet};
  if(plateau)scene.plateau=plateau;
  verifierScene(scene,false,true);
  ecrireScene(scene);
  return scene;
}
