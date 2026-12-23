// Protocole de commande pour agents : une requête JSON, un rapport JSON. Pur, déterministe, sans DOM.
function commandeMaillage(scene,req){
  const refus=msg=>{throw Error('Commande refusée — '+msg)};
  const vec=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
  const champs=(o,noms,quoi)=>{
    if(!o||typeof o!=='object'||Array.isArray(o))refus(quoi+' doit être un objet.');
    const k=Object.keys(o).find(k=>!noms.includes(k));
    if(k!==undefined)throw Object.assign(Error('Commande refusée — champ inconnu « '+k.slice(0,80)+' » dans '+quoi+'.'),
      {diagnostic:{code:'CHAMP_INCONNU',champ:k.slice(0,80)}});
  };
  const boite=pos=>{
    const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
    for(let i=0;i<pos.length;i++){const k=i%3;if(pos[i]<min[k])min[k]=pos[i];if(pos[i]>max[k])max[k]=pos[i]}
    return {min,max};
  };
  const point=(pos,i)=>[pos[3*i],pos[3*i+1],pos[3*i+2]];
  const action=req?.action,simulation=action==='simuler',edition=action!=='inspecter';
  if(action==='echantillonnerRail'){
    champs(req,['action','points','nombre','axe','torsion','debut','fin'],'le rail');
    const {points,nombre,axe,torsion,debut=0,fin=1}=req;
    if(!Number.isInteger(nombre)||nombre<2||nombre>256)refus('entre 2 et 256 repères attendus.');
    const {longueurMm,reperes:r}=railRattle(points,nombre,axe,torsion,debut,fin);
    const reperes=Array.from({length:nombre},(_,i)=>({
      p:point(r,4*i),x:point(r,4*i+1),y:point(r,4*i+2),z:point(r,4*i+3)
    }));
    return {scene,rapport:{action,longueurMm,pasMm:longueurMm*(fin-debut)/(nombre-1),reperes}};
  }
  if(action==='mesurerAncrage')return mesurerAncrage(scene,req,champs);
  if(action==='mesurerContact')return mesurerContact(scene,req,champs);
  if(action==='mesurerVisibilite')return mesurerVisibilite(scene,req);
  if(action==='mesurerStereo')return mesurerStereo(scene,req);
  if(action==='mesurerCadrage')return mesurerCadrage(scene,req);
  if(action==='mesurerMouvement')return mesurerMouvement(scene,req,champs);
  if(action==='mesurerPose')return mesurerPose(scene,req,champs);
  if(action==='capturerPrise'){
    champs(req,['action','objet','nom','temps','fin','cadence'],'la prise');
    const prise=capturerPrise(scene.objets.find(o=>o.id===req.objet),req);
    return {scene,rapport:{action,objet:req.objet,prise}};
  }
  if(action==='ecartSurface'){
    champs(req,['action','objet','reference','temps','maxMm'],'la comparaison de surfaces');
    const {objet,reference,temps=scene.vue?.t??0}=req;
    const [a,b]=sourcesSurface(scene,[objet,reference],temps);
    const {bilan}=calculerSurface(a,b,'ecart');
    return {scene,rapport:{action,objet,reference,temps,...bilanEcart(bilan,req.maxMm)}};
  }
  if(action==='mesurer'){
    champs(req,['action','temps','objet','entre','maxTriangles','ferme'],'la mesure');
    const {temps=scene.vue?.t??0,entre,objet,maxTriangles,ferme=false}=req;
    if(!Number.isFinite(temps)||temps<0||temps>10||typeof ferme!=='boolean'||
       maxTriangles!==undefined&&(!Number.isInteger(maxTriangles)||maxTriangles<0||maxTriangles>200000))
      refus('temps de 0 à 10 s, ferme booléen et budget de 0 à 200 000 triangles attendus.');
    const cache=new Map(),visibles=evaluerScene(scene,temps,0,cache);
    const origine=id=>{
      if(!scene.objets.some(o=>o.id===id))refus('objet de mesure introuvable.');
      return [...repereElements({...scene,actif:id},temps,cache).subarray(0,3)];
    };
    const objets=visibles.filter(o=>objet===undefined||o.id===objet).map(m=>{
      const {faces,pos}=m,{coins,aretes}=topologieElements(m);
      const n=aretes.length/2,comptes=new Uint32Array(n),sens=new Int32Array(n);
      let aire=0,volume=0,degeneres=0,bords=0,conflits=0;
      for(let i=0;i<faces.length;i+=3){
        const a=3*faces[i],b=3*faces[i+1],c=3*faces[i+2];
        const x=pos[b]-pos[a],y=pos[b+1]-pos[a+1],z=pos[b+2]-pos[a+2];
        const u=pos[c]-pos[a],v=pos[c+1]-pos[a+1],w=pos[c+2]-pos[a+2];
        const nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u,l=Math.hypot(nx,ny,nz);
        if(!l)degeneres++;
        aire+=l/2;
        volume+=((pos[a]-pos[0])*nx+(pos[a+1]-pos[1])*ny+(pos[a+2]-pos[2])*nz)/6;
        for(let j=i;j<i+3;j++){
          comptes[coins[j]]++;
          sens[coins[j]]+=faces[j]<faces[suivantUV(j)]?1:-1;
        }
      }
      for(let i=0;i<n;i++)if(comptes[i]===1)bords++;else if(comptes[i]!==2||sens[i])conflits++;
      const sommets=pos.length/3,triangles=faces.length/3;
      return {id:m.id,nom:m.nom,origine:origine(m.id),bornes:boite(pos),sommets,aretes:n,triangles,
        bords,conflits,degeneres,euler:sommets-n+triangles,aireMm2:aire,volumeSigneMm3:bords||conflits||degeneres?null:volume};
    });
    if(!objets.length)refus('aucun objet visible à mesurer.');
    const triangles=objets.reduce((n,m)=>n+m.triangles,0);
    const rapport={action,temps,triangles,objets};
    if(entre!==undefined){
      if(!Array.isArray(entre)||entre.length!==2)refus('deux identifiants attendus pour la distance.');
      const [a,b]=entre.map(origine);
      rapport.distanceMm=Math.hypot(...a.map((x,j)=>x-b[j]));
    }
    if(maxTriangles!==undefined&&triangles>maxTriangles)refus(triangles+' triangles au lieu de '+maxTriangles+' maximum.');
    if(ferme&&objets.some(m=>m.volumeSigneMm3===null))refus('surface ouverte, incohérente ou dégénérée.');
    return {scene,rapport};
  }
  const operation=simulation?(req.operation===undefined?(req.soudure!==undefined?'souder':'deplacer'):req.operation):action;
  if(operation==='texturer'){
    champs(req,['action','objet','source','image','canal',...(simulation?['operation']:[])],'la requête');
    const {canal='couleur'}=req;
    if(!['couleur','rugosite','normale','metal','emission'].includes(canal))refus('canal couleur, rugosite, metal, emission ou normale attendu.');
    const cle=canal==='metal'?'carteMetal':canal==='emission'?'carteEmission':canal==='normale'?'carteNormale':canal==='rugosite'?'carteRugosite':'texture';
    verifierScene(scene);
    const o=scene.objets.find(o=>o.id===req.objet);
    if(!o)refus('objet introuvable.');
    if((req.image===undefined)===(req.source===undefined))refus('préciser image ou source.');
    const texture=req.image!==undefined?lireTexture(req.image):req.source===null?null:
      scene.objets.find(x=>x.id===req.source)?.[cle];
    if(texture===undefined)refus('objet source sans texture ou introuvable.');
    const resultat=appliquerTexture(o,texture,cle),objets=scene.objets.map(x=>x===o?resultat:x);
    const apercu={...scene,objets,galbeScene:versionScene(objets,scene.prochainObjet,scene.plateau,scene.actifs)};
    if(apercu.galbeScene>=8&&apercu.prochainObjet===undefined)apercu.prochainObjet=1+Math.max(...objets.map(o=>o.id));
    evaluerScene(apercu,scene.vue?.t||0);
    ecrireScene(apercu);
    const rapport={action,operation,applique:!simulation,objet:o.id,carteCreee:!o.base.uv,...(req.canal!==undefined?{canal}:{}),
      largeur:texture?.largeur??0,hauteur:texture?.hauteur??0};
    return {scene:simulation?scene:apercu,apercu,rapport,selection:[]};
  }
  const options={deplacer:['delta'],souder:['soudure','distance'],biseauter:['largeur','segments'],couper:['nombre','position'],
    aplatir:['facteur','normale','centre','limiteMm'],circulariser:['facteur','normale','centre','limiteMm','rayon','regulier'],
    inserer:['largeur','profondeur'],tournerArete:[],extruderBord:['delta'],remplirGrille:['colonnes','decalage'],
    glisser:req?.mode==='sommets'?['facteur','vers','corrigerUV']:['facteur'],relier:['segments','torsion'],decouper:['points','plan','traverser','accrochage','pasAngle','percer'],coutures:['marquer'],epingler:['marquer'],deplier:['marge','faces']};
  const couteau=operation==='decouper';
  const selectionner=action==='selectionner';
  const reference=edition&&req&&(Object.hasOwn(req,'ids')||Object.hasOwn(req,'selection'));
  if(reference){
    verifierScene(scene);
    const o=scene.objets.find(o=>o.id===req.objet);
    if(!o)refus('objet introuvable.');
    // Pour une extension, l'effectif attendu porte sur la sélection finale.
    const indices=indicesAttributs(o.base,req.mode,selectionner&&req.type!==undefined?{...req,attendu:undefined}:req);
    if(selectionner&&req.type===undefined){
      champs(req,['action','objet','mode','selection','ids','attendu'],'la sélection');
      const {mode}=req,ids=indices.map(i=>o.base.attributs[mode][i]);
      return {scene,selection:indices,rapport:{action,objet:o.id,mode,indices,ids,selection:indices.length}};
    }
    const {ids,selection,...reste}=req;
    req={...reste,indices};
  }
  if(edition&&!selectionner&&(typeof operation!=='string'||!Object.hasOwn(options,operation))) {
    champs(req,['action','operation'],'la requête');
    refus('action inconnue.');
  }
  const deplier=operation==='deplier';
  const epingler=operation==='epingler';
  const faces=req.mode==='faces'&&(!edition||selectionner||operation==='aplatir'||operation==='inserer');
  if(operation==='inserer'&&!faces)refus('mode faces requis pour insérer un contour.');
  const autorises=selectionner?['type','indices','attendu',...(faces?['angle']:[])]:couteau||deplier?[...options[operation]]:epingler?['indices','marquer']:
    edition?[...(faces?['indices']:['indices','zone']),'attendu',...options[operation]]:['debut','limite','attribut'];
  if(simulation)autorises.push('operation');
  champs(req,['action','objet','mode',...autorises],'la requête');
  verifierScene(scene);
  if(!edition&&req.objet===undefined){
    if(Object.keys(req).length>1)refus('sans objet, inspecter n’accepte aucun autre champ.');
    return {scene,rapport:{action,actif:scene.actif,...scene.plateau?{plateau:scene.plateau.environnement?.hdr?rapportPlateau(scene.plateau):scene.plateau}:{},objets:scene.objets.map(o=>({id:o.id,nom:o.nom,
      ...o.opacite!==undefined?{opacite:o.opacite}:{},
      ...o.matieres?{matieres:o.matieres}:{},
      ...o.formes?{formes:o.formes.map(f=>f.nom)}:{},
      ...o.mouvement?{actions:o.mouvement.actions.map(a=>a.nom),bandes:o.mouvement.bandes.length,pilotes:o.mouvement.pilotes.length}:{},
      ...o.squelette?{os:o.squelette.os.length,chaines:o.squelette.ik.length}:{},
      ...o.attache?{attache:o.attache}:{},
      ...o.pile.some(m=>m.cles||m.origine||m.limites||m.type==='solidifier'||m.type==='catmullClark')?{pile:o.pile}:{},
      sommets:o.base.pos.length/3,aretes:topologieElements(o.base).aretes.length/2,
      triangles:o.base.faces.length/3,bornes:boite(o.base.pos),
      ...(o.generateur?{graphe:{...JSON.parse(o.generateur.source),ids:o.generateur.ids.slice()}}:{}),
      ...(o.couleurActive?{couleurActive:o.couleurActive}:{}),
      ...(o.base.attributs?{attributs:bilanAttributs(o.base),cartesUV:cartesNommeesUV(o.base)}:{}),
      ...(o.texture?{texture:{largeur:o.texture.largeur,hauteur:o.texture.hauteur,damier:!!o.damier}}:{}),
      ...(o.emission?{emission:o.emission}:{}),
      ...(o.carteMetal?{carteMetal:{largeur:o.carteMetal.largeur,hauteur:o.carteMetal.hauteur,damier:!!o.damier}}:{}),
      ...(o.carteEmission?{carteEmission:{largeur:o.carteEmission.largeur,hauteur:o.carteEmission.hauteur,damier:!!o.damier}}:{}),
      ...(o.carteNormale?{carteNormale:{largeur:o.carteNormale.largeur,hauteur:o.carteNormale.hauteur,damier:!!o.damier}}:{}),
      ...(o.carteRugosite?{carteRugosite:{largeur:o.carteRugosite.largeur,hauteur:o.carteRugosite.hauteur,damier:!!o.damier}}:{})}))}};
  }
  const o=Number.isSafeInteger(req.objet)?scene.objets.find(x=>x.id===req.objet):undefined;
  if(!o)refus('objet introuvable (identifiant entier attendu).');
  const {mode}=req;
  const coins=mode==='coins',epingles=selectionner&&req.type==='epingles';
  if(epingler||epingles){
    if(!coins)refus('mode coins requis pour les épingles UV.');
  }else if(!faces&&mode!=='sommets'&&mode!=='aretes'&&(edition||!coins))refus('mode inconnu (sommets, aretes, faces ou coins pour les UV).');
  const {pos}=o.base,topo=coins||faces?null:topologieElements(o.base),aretes=topo?.aretes;
  const total=faces?o.base.faces.length/3:coins?o.base.faces.length:mode==='aretes'?aretes.length/2:pos.length/3;
  if(coins&&!o.base.uv&&(edition||!o.base.attributs))refus('Projeter une carte UV sur l’objet avant de choisir ses coins.');
  if(edition&&!coins&&!faces&&operation!=='deplacer'&&operation!=='souder'&&operation!=='glisser'&&operation!=='aplatir'&&mode!=='aretes')refus('mode aretes requis.');
  if(!edition){
    const {debut=0,limite=256}=req;
    if(!Number.isInteger(debut)||debut<0||debut>total)refus('debut hors de 0…'+total+'.');
    if(!Number.isInteger(limite)||limite<1||limite>256)refus('limite hors de 1…256.');
    const fin=Math.min(total,debut+limite),elements=[];
    const nature=mode==='aretes'?natureAretes(o.base,topo):null;
    const face=i=>{
      const sommets=Array.from(o.base.faces.subarray(3*i,3*i+3)),[a,b,c]=sommets.map(j=>point(pos,j));
      const [x,y,z]=b.map((v,k)=>v-a[k]),[u,v,w]=c.map((v,k)=>v-a[k]);
      const croix=[y*w-z*v,z*u-x*w,x*v-y*u],l=Math.hypot(...croix);
      return {i,sommets,...o.matieres?{matiere:o.affectation[i]}:{},centre:a.map((x,k)=>(x+b[k]+c[k])/3),normale:l?croix.map(x=>x/l):null,aireMm2:l/2};
    };
    const champ=req.attribut===undefined?null:champAttribut(o.base,req.attribut,mode);
    for(let i=debut;i<fin;i++)elements.push(faces?face(i):coins?o.base.uv?{i,uv:[o.base.uv[2*i],o.base.uv[2*i+1]],epingle:!!o.base.epingles?.[i]}:{i}:
      mode==='sommets'?{i,p:point(pos,i)}:
      {i,nature:nature(i),sommets:[aretes[2*i],aretes[2*i+1]],a:point(pos,aretes[2*i]),b:point(pos,aretes[2*i+1])});
    if(o.base.attributs)for(const e of elements){
      e.id=o.base.attributs[mode][e.i];
      if(champ)e.valeur=valeurAttribut(champ,e.i);
    }
    return {scene,rapport:{action,objet:o.id,mode,total,debut,suite:fin<total?fin:null,elements}};
  }
  const {indices,zone,delta,attendu,soudure,distance}=req;
  if(operation==='deplacer'&&(!vec(delta)||!delta.some(x=>x)))refus('delta doit être trois nombres finis non tous nuls.');
  let selection;
  const groupeUV=epingles||selectionner&&(req.type==='coutures'||req.type==='limitesUV');
  const groupe=groupeUV||selectionner&&(req.type==='vives'||req.type==='bords');
  if(faces&&groupe)refus('sélection de faces inconnue.');
  if(couteau||deplier)selection=[];
  else if(groupe){
    if(indices!==undefined)refus(req.type+' ne prend aucun indice.');
    if(groupeUV&&!o.base.uv)refus('Projeter une carte UV sur l’objet avant de choisir ses coutures.');
    if(epingles)selection=indicesEpinglesUV(o.base);
    else if(req.type==='limitesUV')selection=discontinuitesUV(o.base,topo);
    else if(req.type==='coutures'){
      const marques=new Uint8Array(total);
      for(let i=0;i<topo.coins.length;i++)marques[topo.coins[i]]=o.base.coutures[i];
      selection=[];
      for(let i=0;i<total;i++)if(marques[i])selection.push(i);
    }else{
      const nature=natureAretes(o.base,topo),cible=req.type==='vives'?'vive':'bord';
      selection=[];
      for(let i=0;i<total;i++)if(nature(i)===cible)selection.push(i);
    }
  }else if((indices===undefined)===(zone===undefined))refus('donner indices ou zone, pas les deux.');
  else if(zone===undefined){
    if(!Array.isArray(indices)||!indices.every(i=>Number.isInteger(i)&&i>=0&&i<total))
      refus('indices doit être un tableau d’entiers entre 0 et '+(total-1)+'.');
    if(new Set(indices).size!==indices.length)refus('indice répété.');
    selection=indices.slice().sort((a,b)=>a-b);
  }else{
    champs(zone,['min','max'],'la zone');
    const {min,max}=zone;
    if(!vec(min)||!vec(max)||min.some((v,k)=>v>max[k]))refus('zone invalide (min ≤ max, trois nombres chacun).');
    const dedans=i=>min.every((v,k)=>pos[3*i+k]>=v&&pos[3*i+k]<=max[k]);
    selection=[];
    // Une arête n'est prise que si ses deux extrémités sont dans la zone.
    for(let i=0;i<total;i++)if(mode==='sommets'?dedans(i):dedans(aretes[2*i])&&dedans(aretes[2*i+1]))selection.push(i);
  }
  if(!selection.length&&!couteau&&!deplier&&!groupeUV)refus('sélection vide.');
  if(faces&&selectionner){
    if(!['coplanaires','liees','etendre','reduire'].includes(req.type))refus('sélection de faces inconnue.');
    if(req.type!=='coplanaires'&&req.angle!==undefined)refus('angle réservé aux faces coplanaires.');
    selection=editerFaces(o.base,selection,req.type,req.angle===undefined?0:req.angle).selection;
  }else if(selectionner&&!groupe){
    if(selection.length!==1)refus('choisir une seule arête de départ.');
    selection=selectionBoucle(o.base,selection[0],req.type);
  }
  if(attendu!==undefined){
    if(!Number.isInteger(attendu)||attendu<1)refus('attendu doit être un entier positif.');
    if(attendu!==selection.length)refus(selection.length+' '+mode+' sélectionnés, '+attendu+' attendus.');
  }
  if(selectionner)return {scene,selection,rapport:{action,objet:o.id,mode,type:req.type,indices:selection,selection:selection.length,
    ...(o.base.attributs?{ids:selection.map(i=>o.base.attributs[mode][i])}:{})}};
  const sommets=epingler?[]:faces?[...new Set(selection.flatMap(i=>[o.base.faces[3*i],o.base.faces[3*i+1],o.base.faces[3*i+2]]))]:
    sommetsElements(topo,mode,selection);
  let base,nouvelles,details,correspondance;
  if(operation==='aplatir'||operation==='circulariser'){
    const r=ajusterSelection(o.base,sommets,aretes,selection,operation==='circulariser',req);
    base=r.base;nouvelles=r.selection;details=r.rapport;
  }else if(['inserer','tournerArete','extruderBord','remplirGrille'].includes(operation)){
    const grille=operation==='remplirGrille';
    const ferme=!grille&&operation!=='extruderBord'&&!voisinageAretes(o.base,topo||topologieElements(o.base)).oppose.includes(-1);
    verifierTopologieRattle(o.base,ferme);
    const r=grille?remplirGrille(o.base,selection,req.colonnes,req.decalage,topo):
      operation==='extruderBord'?extruderBord(o.base,selection,delta,topo):
      operation==='tournerArete'?tournerArete(o.base,selection,topo):
      insererRegion(o.base,selection,req.largeur,req.profondeur);
    verifierTopologieRattle(r.base,grille?r.rapport.bordsApres===0:ferme);
    base=r.base;nouvelles=r.selection;details=r.rapport;correspondance=r.correspondance;
  }else if(operation==='glisser'&&mode==='sommets'){
    if(selection.length!==1)refus('choisir un seul sommet de départ.');
    const {vers,facteur,corrigerUV=false}=req,de=selection[0];
    if(typeof corrigerUV!=='boolean'||corrigerUV&&!o.base.uv)refus('corrigerUV exige un booléen et, si activé, une carte UV.');
    base={...o.base,pos:glisserSommetRattle(o.base,de,vers,facteur)};
    if(corrigerUV){
      base.uv=glisserCarte(o.base,voisinageAretes(o.base,topo).oppose,new Map([[de,vers]]),facteur);
      if(base.epingles?.some((v,i)=>v&&(base.uv[2*i]!==o.base.uv[2*i]||base.uv[2*i+1]!==o.base.uv[2*i+1])))
        refus('libérer les coins UV épinglés du sommet avant correction.');
    }
    const avant=point(pos,de),apres=point(base.pos,de);
    nouvelles=selection;
    details={facteur,vers,corrigerUV,points:[{i:de,avant,apres}],deplacementMm:Math.hypot(...avant.map((x,i)=>x-apres[i]))};
  }else if(operation==='glisser'){
    const r=glisserAretes(o.base,selection,req.facteur);
    base=r.base;nouvelles=r.selection;
    details={facteur:req.facteur,reference:selection[0],rails:r.rails.slice(0,16)};
  }else if(operation==='relier'){
    const r=relierBoucles(o.base,selection,req.segments,req.torsion);
    base=r.base;nouvelles=r.selection;
    if(o.base.attributs){
      // Le pont ajoute ses sommets et ses triangles en fin de base.
      const garder=(n,total)=>Int32Array.from({length:total},(_,i)=>i<n?i:-1);
      correspondance={sommets:garder(pos.length/3,base.pos.length/3),coins:garder(o.base.faces.length,base.faces.length)};
    }
    details={segments:req.segments??1,torsion:req.torsion??0,decalage:r.decalage,bords:r.bords};
  }else if(couteau){
    if(req.percer!==undefined&&typeof req.percer!=='boolean')refus('percer exige un booléen.');
    if(req.percer&&req.traverser!==true)refus('percer exige traverser:true.');
    const r=decouperLibre(o.base,req.points,req.plan,req.traverser,req.accrochage,req.pasAngle);
    base=r.base;nouvelles=r.selection;
    details={points:r.points,plan:req.plan??'xy',traverser:req.traverser??false};
    if(req.pasAngle!==undefined)details.pasAngle=req.pasAngle;
    if(req.percer){
      const trou=percerDecoupe(o.base,r,req.plan);
      base=trou.base;nouvelles=trou.selection;
      Object.assign(details,{percer:true,...trou.rapport});
    }
  }else if(deplier){
    base=deplierUV(o.base,req.marge,req.faces);
    nouvelles=[];details={marge:req.marge??.01,...(req.faces===undefined?{}:{faces:req.faces})};
  }else if(epingler){
    base=epinglerUV(o.base,selection,req.marquer);nouvelles=selection;
    details={marquer:req.marquer,epinglesAvant:o.base.epingles?.reduce((a,b)=>a+b,0)||0,
      epinglesApres:base.epingles?.reduce((a,b)=>a+b,0)||0};
  }else if(operation==='coutures'){
    base=couturesAretesUV(o.base,topo,selection,req.marquer);
    nouvelles=selection;details={marquer:req.marquer};
  }else if(operation==='biseauter'||operation==='couper'){
    if(operation==='couper'&&selection.length>1){
      const anneau=selectionBoucle(o.base,selection[0],'anneau');
      if(anneau.length!==selection.length||anneau.some((e,i)=>e!==selection[i]))refus('choisir une arête de départ ou un anneau complet.');
    }
    const res=operation==='biseauter'?biseauterAretes(o.base,selection,req.largeur,req.segments):
      couperBoucle(o.base,selection[0],req.nombre,req.position);
    correspondance=res.correspondance;
    base=res.base;nouvelles=res.selection;
  }else base=operation==='souder'?souderElements(o.base,sommets,soudure,distance):translaterElements(o.base,sommets,delta);
  if(!epingler)base=conserverEpinglesUV(o.base,base,correspondance);
  const modifie={...o,base};
  if(o.squelette||o.formes||o.matieres)protegerLiaison(o,modifie);
  if(deplier)modifie.damier=o.damier??!(o.texture||o.carteRugosite||o.carteNormale||o.carteMetal||o.carteEmission);
  const objets=scene.objets.map(x=>x===o?modifie:x);
  const nouvelle={...scene,objets,galbeScene:versionScene(objets,scene.prochainObjet,scene.plateau,scene.actifs)};
  const temps=[...new Set([0,scene.vue?.t||0])];
  for(const t of temps)evaluerScene(nouvelle,t);
  const rapport={action,applique:action!=='simuler',objet:o.id,mode,
    selection:selection.length,sommets:sommets.length,apercu:selection.slice(0,16),
    avant:boite(pos),apres:boite(base.pos),verifie:temps};
  if(nouvelles){
    rapport.operation=operation;
    rapport.indices=nouvelles;
    if(base.attributs)rapport.ids=nouvelles.map(i=>base.attributs[mode][i]);
    rapport.sommetsAjoutes=(base.pos.length-pos.length)/3;
    rapport.trianglesAjoutes=(base.faces.length-o.base.faces.length)/3;
    if(details)Object.assign(rapport,details);
    else if(operation==='biseauter')Object.assign(rapport,{largeur:req.largeur,segments:req.segments??1});
    else Object.assign(rapport,{nombre:req.nombre??1,position:req.position??.5});
    if(base.uv){
      verifierCoutures(base);
      const avant=o.base.uv?ilotsUV(o.base):{nombre:0,marques:0},apres=ilotsUV(base);
      Object.assign(rapport,{ilotsAvant:avant.nombre,ilotsApres:apres.nombre});
      if(operation==='coutures'||deplier)Object.assign(rapport,{couturesAvant:avant.marques,couturesApres:apres.marques});
    }
  }else if(operation==='souder'){
    rapport.soudure=soudure;
    if(soudure==='distance')rapport.distance=distance;
    rapport.sommetsRetires=(pos.length-base.pos.length)/3;
    rapport.trianglesRetires=(o.base.faces.length-base.faces.length)/3;
  }else{
    rapport.delta=delta.slice();
    rapport.points=sommets.slice(0,16).map(i=>({i,avant:point(pos,i),apres:point(base.pos,i)}));
  }
  return {scene:rapport.applique?nouvelle:scene,selection,rapport,apercu:nouvelle};
}

function natureAretes(base,topo){
  const {oppose,premier,plat}=voisinageAretes(base,topo);
  return e=>oppose[premier[e]]===-1?'bord':oppose[premier[e]]===-2?'anomalie':plat[e]?'plane':'vive';
}
