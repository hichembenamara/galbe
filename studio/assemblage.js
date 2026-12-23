// L'atelier conserve sa pièce et ses historiques pendant toute la session de scène.
{
  const boite=$('assemblage'),surface=$('vueScene'),rendu=surface.getContext('2d'),h=historiqueScene();
  function afficherOutils(){
    const fiches=outilsGalbe($('filtreOutils').value);
    $('totalOutils').textContent=fiches.length+' résultat'+(fiches.length===1?'':'s')+' · Adapter les indices des exemples à la scène.';
    $('fichesScene').replaceChildren(...fiches.map(({usage,raccourcis,options})=>{
      const ligne=creer('p',{},usage);
      if(raccourcis)ligne.append(creer('strong',{},raccourcis));
      if(options)ligne.append(creer('code',{},JSON.stringify(options)));
      return ligne;
    }));
    $('fichesScene').scrollTop=0;
  }
  $('guideScene').ontoggle=()=>{if($('guideScene').open)afficherOutils()};
  $('filtreOutils').oninput=afficherOutils;
  let geom=null,camScene,baseVue,edition=false,selection=[],fil=false,deplacer=false,lectureScene=false;
  let t=0,appui,video=null,enCours=0,sauvegarde=h.scene,initialisee=false;
  const actif=()=>h.scene.objets.find(o=>o.id===h.scene.actif);
  const elements=()=>edition==='sommets'||edition==='aretes';
  let outil,topo,facesTopo,derniereSelection,choisis,apercuAretes;
  const apercuUV=()=>apercuAretes&&['deplier','epingler','texturer'].includes(apercuAretes.rapport.operation)?apercuAretes:null;
  const msg=s=>$('avertScene').textContent=s;
  let rappel;
  const stop=()=>{cancelAnimationFrame(rappel);lectureScene=false;$('playScene').textContent='▶ Lecture'};
  const invalider=()=>{
    enCours++;$('imageScene').hidden=true;$('imageScene').removeAttribute('src');
    $('photoScene').textContent='Rendu PNG';
  };
  const faire=(fn,garderTrait=false)=>{
    try{annulerGeste();stop();invalider();quitterApercu();if(!garderTrait)finTrait();msg('');fn()}
    catch(e){msg(e.message);afficherPanneaux()}
  };
  const clic=(id,fn)=>$(id).onclick=()=>faire(fn);
  const unique=()=>h.scene.prochainObjet??1+Math.max(0,...h.scene.objets.map(o=>o.id));
  const reglerTemps=()=>{
    $('axeTemps').value=t;$('tempsScene').textContent=t.toFixed(2)+' s · '+Math.round(t*30)+' i';
    $('retirerCle').disabled=!actif()?.cles.some(c=>Math.abs(c.t-t)<.00001);
  };
  const reglesPile={miroir:['Miroir',0,'x'],reseau:['Réseau',3,'x'],lisser:['Lisser',1,'x'],
    catmullClark:['Catmull-Clark',1,'z'],solidifier:['Épaisseur · mm',2,'z'],
    subdiviser:['Subdivision Loop',1,'x'],torsion:['Torsion · °',45,'z'],courber:['Courber · °',30,'z'],effiler:['Effiler · %',-40,'z']};
  const vueDefaut=()=>({az:.61,el:.43,zoom:.78,pan:[0,0],mid:[0,0,0],diam:60});
  baseVue=vueDefaut();

  function dessiner(rapide=false){
    if(!boite.open)return;
    const rect=surface.getBoundingClientRect();
    if(!(rect.width&&rect.height))return;
    const dpi=Math.min(devicePixelRatio||1,(rapide?620:1360)/Math.max(rect.width,rect.height));
    const w=surface.width=Math.max(1,Math.round(rect.width*dpi));
    const y=surface.height=Math.max(1,Math.round(rect.height*dpi));
    reglerTemps();
    const m=apercuAretes?.geom||geom;
    if(!m){$('compteScene').textContent='Aucun objet visible';return}
    const recul=Math.hypot(...m.size)+Math.hypot(...m.mid.map((x,k)=>x-baseVue.mid[k]))+baseVue.diam;
    camScene=projection(w,y,baseVue,baseVue.mid,baseVue.diam,recul);
    outil=null;
    if(elements()){
      const k=m.palette.findIndex(o=>o.id===h.scene.actif);
      let offset=0;
      for(let j=0;j<k;j++)offset+=m.palette[j].pos.length;
      if(derniereSelection!==selection){
        derniereSelection=selection;choisis=new Uint8Array(nombreElements());
        for(const i of selection)choisis[i]=1;
      }
      outil={sommets:edition==='sommets',topo:apercuAretes?.topo||topo,choisis:apercuAretes?.choisis||choisis,dpi,offset,debut:m.debuts[k]*3};
    }
    rendu.putImageData(new ImageData(rendre(m,camScene,null,fil,rapide,!!edition,outil),w,y),0,0);
    if(trait?.origine)dessinerTrait();
    if(apercuAretes){
      $('compteScene').textContent=apercuUV()?
        'Aperçu UV · '+fr(m.faces.length/3)+' triangles':'Aperçu · '+fr(m.faces.length/3)+' triangles · Échap pour revenir';
      return;
    }
    $('compteScene').textContent=m.palette.length+(m.palette.length>1?' visibles':' visible')+' · '+fr(m.faces.length/3)+' triangles · '+
      (elements()?libelleSelection()+' · '+($('axeElement').value.toUpperCase()||'Libre')+ (deplacer?' · Glisser pour déplacer':''):
        edition?selection.length+(selection.length>1?' faces choisies':' face choisie'):deplacer?'Glisse pour déplacer dans le plan de la vue':'Glisser pour tourner · Maj pour décaler');
  }
  function actualiser(cadrage=false,rapide=false){
    const elems=h.evaluer(t,edition?h.scene.actif:0);
    if(elements()&&facesTopo!==actif().base.faces){
      topo=topologieElements(actif().base);facesTopo=actif().base.faces;
    }
    geom=elems.length?reunirScene(elems,h.scene.actif,edition==='faces'?selection:[]):null;
    if(geom&&cadrage)baseVue={...baseVue,mid:geom.mid.slice(),diam:Math.hypot(...geom.size),pan:[0,0],zoom:.82};
    dessiner(rapide);afficherUV();afficherElements();
  }
  function majScene(cadrage=false){
    if(!actif()?.visible){edition=false;selection=[];deplacer=false}
    actualiser(cadrage);afficherPanneaux();
  }
  function appliquer(objets,id=h.scene.actif,fit=false,pileRealisee=null){
    for(const o of h.scene.objets)if(o!==pileRealisee&&(o.squelette||o.formes||o.matieres))protegerLiaison(o,objets.find(x=>x.id===o.id));
    const s={galbeScene:versionScene(objets,h.scene.prochainObjet,h.scene.plateau,h.scene.actifs),actif:id,objets};
    if(h.scene.actifs)s.actifs=h.scene.actifs;
    if(h.scene.plateau)s.plateau=h.scene.plateau;
    if(s.galbeScene>=8)s.prochainObjet=Math.max(unique(),...objets.map(o=>o.id+1));
    if(t)evaluerScene(s,t);
    h.changer(s);
    if(elements()&&actif()?.base.faces!==facesTopo){
      selection=[];$('numeroElement').value=0;$('ordreElements').value='';
    }
    majScene(fit);
  }
  function modifier(delta,fit=false,correspondance){
    if(delta.base)delta.base=conserverEpinglesUV(actif().base,delta.base,correspondance);
    appliquer(h.scene.objets.map(o=>o.id===h.scene.actif?{...o,...delta}:o),h.scene.actif,fit);
  }
  function choisir(id){
    h.choisir(id);edition=false;selection=[];deplacer=false;majScene();
  }
  function ajouter(m,nom,source=null,espacer=true){
    const id=unique(),o=objetScene(id,nom.slice(0,80)||'Objet',m);
    if(source)Object.assign(o,source);
    if(espacer&&geom){
      const b=bornes(m.pos,true);
      o.p=[geom.mid[0]+geom.size[0]/2+b.size[0]/2-b.mid[0]+5,0,0];
    }
    edition=false;selection=[];
    appliquer([...h.scene.objets,o],id,true);
  }
  function ajouterPiece(){
    const m=window.pieceCinema(),mat=matiere();
    ajouter(m,externe||$('name').value,{rgb:mat.rgb.slice(),metal:mat.metal,rough:mat.rough});
  }
  function changerPose(delta){
    const o=actif();
    if(o.attache&&(delta.p||delta.r))throw Error('Détacher la pièce avant de changer sa pose.');
    if(o.pilotes?.some(p=>{const k=p.canal[0],j='xyz'.indexOf(p.canal[2]);return delta[k]&&delta[k][j]!==poseScene(o,t)[k][j]}))throw Error('Modifier la source du pilote ou retirer le pilote par la commande asservir.');
    if(!o.cles.length)return modifier(delta);
    const {p,r,s}=poseScene(o,t);
    const cles=o.cles.filter(c=>Math.abs(c.t-t)>.00001);
    cles.push({t,p,r,s,...delta});cles.sort((a,b)=>a.t-b.t);
    modifier({cles});
  }
  function basculer(mode){
    edition=actif()?.visible&&mode;selection=[];deplacer=false;majScene();
    if(edition){
      if(elements()){afficherDelta([0,0,0]);$('ordreElements').value=''}
      $('numeroElement').value=0;
      $('editeurScene').parentElement.scrollTop=0;
    }
  }
  function installerPose(){
    if(!actif())return;
    const o=actif(),pose=h.pose(o.id)??poseScene(o,t);
    for(const k of ['p','r','s'])pose[k].forEach((x,i)=>{
      const champ=$('tr'+k+i);
      champ.value=+x.toFixed(4);
      champ.disabled=!!o.attache&&k!=='s'||!!o.pilotes?.some(p=>p.canal===k+'.'+'xyz'[i]);
    });
  }
  const objetsGroupe=$('objetsGroupe');
  const cochesGroupe=()=>Array.from(objetsGroupe.querySelectorAll('input:checked'),n=>+n.value);
  const reglerGroupe=()=>{$('deplacerGroupe').disabled=!objetsGroupe.querySelector('input:checked')};
  objetsGroupe.onchange=reglerGroupe;
  function afficherObjetsGroupe(){
    const coches=new Set(cochesGroupe()),focus=document.activeElement;
    let reprendre;
    objetsGroupe.replaceChildren(...h.scene.objets.map(o=>{
      const n=creer('input',{type:'checkbox',value:o.id,checked:coches.has(o.id)});
      if(objetsGroupe.contains(focus)&&focus.value===n.value)reprendre=n;
      return creer('label',{},n,creer('span',{},creer('bdi',{},o.nom),' · #'+o.id+(o.visible?'':' · masqué')));
    }));
    reprendre?.focus({preventScroll:true});
    reglerGroupe();
  }
  $('cocherCollection').onclick=()=>{
    const groupe=actif()?.groupe;
    const membres=new Set(h.scene.objets.filter(o=>o.groupe===groupe).map(o=>o.id));
    for(const n of objetsGroupe.querySelectorAll('input'))n.checked=membres.has(+n.value);
    reglerGroupe();
  };
  for(const [action,prefixe] of [['definirOrigine','origine'],['deplacerGroupe','groupe']])clic(action,()=>{
    const delta=Array.from('XYZ',axe=>$(prefixe+axe).valueAsNumber);
    if(!delta.every(Number.isFinite)||!delta.some(v=>v))throw Error('Indique un déplacement non nul en millimètres.');
    const cible=action==='definirOrigine'?{objet:h.scene.actif}:{objets:cochesGroupe()};
    const {scene,rapport}=construireScene(sceneCourante(),{action:'construire',etapes:[{action,...cible,delta}]});
    const r=rapport.etapes[0],xyz='XYZ '+r.delta.map(fr).join(' / ')+' mm';
    h.changer(scene);majScene();
    if(action==='definirOrigine')return msg('Origine décalée · '+xyz+' · Géométrie et enfants en place');
    const pluriel=n=>n>1?'s':'';
    const n=r.objets.length,k=r.racines.length;
    msg(fr(n)+' objet'+pluriel(n)+' coché'+pluriel(n)+' · '+fr(k)+' déplacement'+pluriel(k)+' direct'+pluriel(k)+' · '+xyz);
  });
  function afficherPanneaux(){
    const o=actif();
    $('editeurScene').hidden=!o;
    $('origineObjetScene').hidden=$('groupeObjetsScene').hidden=!o||!!edition;
    $('undoScene').disabled=!h.peutAnnuler;$('redoScene').disabled=!h.peutRetablir;
    for(const id of ['dupScene','supprScene','ajoutCle'])$(id).disabled=!o;
    for(const id of ['plyScene','glbScene','glbAnime','photoScene','filmerScene'])$(id).disabled=!geom;
    $('joindreScene').disabled=!geom||geom.palette.length<2;
    for(const id of ['versAtelier','sommetsScene','aretesScene','facesScene','ouvrirUV','translationScene','focusScene'])$(id).disabled=!o?.visible;
    presser($('objetScene'),!edition);
    for(const mode of ['faces','sommets','aretes'])presser($(mode+'Scene'),edition===mode);
    surface.toggleAttribute('data-edition',elements());
    surface.toggleAttribute('data-deplacer',deplacer);
    presser($('filScene'),fil);presser($('translationScene'),deplacer);
    const liste=$('listeScene');liste.replaceChildren();
    for(const groupe of new Set(h.scene.objets.map(x=>x.groupe))){
      const membres=h.scene.objets.filter(x=>x.groupe===groupe),visible=membres.some(x=>x.visible);
      const ligne=creer('div',{className:'ligne'});
      ligne.append(creer('button',{textContent:'▾ '+groupe,title:'Masquer ou afficher la collection',
        onclick:()=>faire(()=>appliquer(h.scene.objets.map(x=>x.groupe===groupe?{...x,visible:!visible}:x)))}));
      liste.append(ligne);
      for(const x of membres){
        const b=creer('button',{textContent:(x.parent?'↳ ':'')+x.nom,title:x.nom,onclick:()=>faire(()=>choisir(x.id))});
        b.dataset.objet=x.id;presser(b,x===o);
        const vis=creer('button',{textContent:x.visible?'◉':'○',title:x.visible?'Masquer':'Afficher',
          onclick:()=>faire(()=>appliquer(h.scene.objets.map(y=>y===x?{...y,visible:!y.visible}:y)))});
        vis.setAttribute('aria-label',vis.title+' '+x.nom);
        liste.append(creer('div',{className:'ligne'},b,vis));
      }
    }
    afficherObjetsGroupe();
    $('clesScene').replaceChildren();reglerTemps();
    if(!o)return;
    $('nomScene').value=o.nom;$('groupeScene').value=o.groupe;
    $('parentScene').replaceChildren(new Option('Aucun','0'),...h.scene.objets.filter(x=>x!==o).map(x=>new Option(x.nom,x.id)));
    $('parentScene').value=o.parent;
    $('liaisonFace').hidden=!o.attache;
    if(o.attache)$('supportFace').textContent='Attache sur '+h.scene.objets.find(x=>x.id===o.attache.cible).nom+' · triangle '+o.attache.faceCible;
    installerPose();
    $('couleurScene').value='#'+o.rgb.map(x=>x.toString(16).padStart(2,'0')).join('');
    afficherTexture(o);
    $('metalScene').value=o.metal;$('roughScene').value=o.rough;$('opaciteScene').value=o.opacite??1;
    $('selectionScene').hidden=!edition;$('modeFaces').hidden=edition!=='faces';
    if(edition)$('titreSelection').textContent=({faces:'Faces',sommets:'Sommets',aretes:'Arêtes'})[edition]+' de la base';
    $('modeElements').hidden=!elements();$('transformScene').hidden=elements();$('pileScene').hidden=!!edition;
    $('appliquerPile').disabled=!o.pile.length;
    $('listePile').replaceChildren(...o.pile.map((m,i)=>{
      const changer=val=>faire(()=>modifier({pile:o.pile.map((p,j)=>i===j?{...p,...val}:p)},true));
      const decaler=d=>faire(()=>{
        const pile=o.pile.slice();pile.splice(i,1);pile.splice(i+d,0,m);modifier({pile},true);
      });
      const libelle=m.cles&&m.type==='solidifier'?'Épaisseur initiale · mm':reglesPile[m.type][0];
      const nom=m.cles?libelle+' · '+m.cles.length+' clé'+(m.cles.length>1?'s':''):libelle;
      const b=creer('button',{textContent:nom,title:'Activer ou suspendre',onclick:()=>changer({actif:!m.actif})});presser(b,m.actif);
      const ligne=creer('div',{className:'ligne'},b,
        creer('button',{textContent:'↑',title:'Monter',disabled:i===0,onclick:()=>decaler(-1)}),
        creer('button',{textContent:'↓',title:'Descendre',disabled:i===o.pile.length-1,onclick:()=>decaler(1)}),
        creer('button',{textContent:'×',title:'Retirer',onclick:()=>faire(()=>modifier({pile:o.pile.filter((_,k)=>i!==k)},true))}));
      const rang=creer('div',{className:'rang'});
      if(!['lisser','subdiviser','catmullClark','solidifier'].includes(m.type)){
        const axe=creer('select',{'aria-label':'Axe '+nom},...['x','y','z'].map(k=>new Option(k.toUpperCase(),k)));
        axe.value=m.axe;axe.onchange=()=>changer({axe:axe.value});rang.append(axe);
      }
      if(m.type!=='miroir'){
        const v=creer('input',{type:'number',step:'any',value:m.valeur,'aria-label':'Valeur '+nom});
        v.onchange=()=>changer({valeur:v.valueAsNumber});rang.append(v);
      }
      if(m.type==='solidifier'){
        const d=creer('input',{type:'number',min:-1,max:1,step:.1,value:m.decalage??0,'aria-label':'Décalage de l’épaisseur'});
        d.onchange=()=>changer({decalage:d.valueAsNumber});rang.append(d);
      }
      return creer('div',{className:'couche'},ligne,rang);
    }));
    for(const c of o.cles)$('clesScene').append(creer('button',{textContent:'◆ '+fr(c.t)+' s',onclick:()=>faire(()=>allerScene(c.t))}));
  }

  for(const [k,nom,pas] of [['p','Position (mm)',1],['r','Rotation (°)',5],['s','Échelle',.1]]){
    const rang=creer('div',{className:'rang'});
    for(let i=0;i<3;i++){
      const n=creer('input',{type:'number',id:'tr'+k+i,step:pas,'aria-label':nom+' '+'XYZ'[i]});
      n.onchange=()=>faire(()=>changerPose({[k]:poseScene(actif(),t)[k].map((x,j)=>i===j?n.valueAsNumber:x)}));
      rang.append(n);
    }
    $('valeursScene').append(creer('label',{},nom,rang));
  }
  for(const k of Object.keys(reglesPile))$('choixPile').add(new Option(reglesPile[k][0],k));
  for(const k of ['nom','groupe','metal','rough','opacite','parent']){
    const el=$(k+'Scene');
    el.onchange=()=>faire(()=>modifier({[k]:k==='parent'?+el.value:el.type==='number'?el.valueAsNumber:el.value.trim()}));
  }
  $('couleurScene').onchange=e=>faire(()=>modifier({rgb:e.target.value.slice(1).match(/../g).map(x=>parseInt(x,16))}));
  const canalTexture=$('canalTexture');
  let chargement=0,derniereImage,dernierCanal,toile;
  function imageTexture(t,cle){
    if(t!==derniereImage||cle!==dernierCanal){
      toile=t?toileTexture(t,cle==='carteMetal'?'metal':cle==='carteRugosite'):null;
      derniereImage=t;dernierCanal=cle;
    }
    return toile;
  }
  function afficherTexture(o){
    const cle=canalTexture.value,normale=cle==='carteNormale',metal=cle==='carteMetal',rugosite=cle==='carteRugosite',texture=o[cle],mini=$('apercuTexture'),menu=$('choixTexture');
    const nom=metal?'Carte de métal':cle==='carteEmission'?'Carte d’émission':normale?'Carte de normales':rugosite?'Carte de rugosité':'Texture de couleur';
    $('couleurScene').disabled=!!o.texture&&!o.damier;
    canalTexture.options[0].textContent='Couleur de base'+(o.texture?' · intégrée':'');
    canalTexture.options[1].textContent='Rugosité'+(o.carteRugosite?' · intégrée':'');
    canalTexture.options[2].textContent='Normales'+(o.carteNormale?' · intégrée':'');
    canalTexture.options[3].textContent='Métal'+(o.carteMetal?' · intégrée':'');
    canalTexture.options[4].textContent='Émission'+(o.carteEmission?' · intégrée':'');
    $('fichierTexture').accept=normale||rugosite||metal?'image/png,.png':'image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp';
    $('aideTexture').textContent=metal?'PNG brut. Le bleu multiplie le métal. Même taille que la rugosité.':cle==='carteEmission'?'Image sRGB. La carte éclaire la scène dans le rendu par rayons.':normale?'Normales tangentes +Y. PNG RVB ou RVBA 8 bits, non entrelacé, 2 048 px max. Alpha ignoré. Une carte plate vaut 128, 128, 255.':rugosite?
      'PNG gris ou RVB 8 bits, non entrelacé, 2 048 px max. Le vert multiplie la rugosité. Noir pour lisser, blanc pour garder la valeur réglée. Alpha ignoré.':
      'PNG, JPEG ou WebP · 24 Mio max. Transparence sur blanc. Carte UV créée si nécessaire.';
    $('chargerTexture').textContent=texture?'Remplacer l’image':normale?'Importer les normales':rugosite?'Importer la rugosité':'Importer une texture';
    $('versTexture').textContent=texture?'Gérer la carte':$('chargerTexture').textContent;
    mini.setAttribute('aria-label',nom);
    $('retirerTexture').setAttribute('aria-label','Retirer · '+nom);
    mini.hidden=$('retirerTexture').hidden=!texture;
    $('etatTexture').textContent=texture?texture.largeur+' × '+texture.hauteur+' px · '+
      (o.damier?'Damier actif à l’export':nom):nom;
    if(texture){
      const e=96/Math.max(texture.largeur,texture.hauteur);
      mini.width=Math.round(texture.largeur*e)||1;mini.height=Math.round(texture.hauteur*e)||1;
      mini.getContext('2d').drawImage(imageTexture(texture,cle),0,0,mini.width,mini.height);
    }
    menu.replaceChildren(new Option(normale?'Réutiliser des normales…':rugosite?'Réutiliser une rugosité…':'Réutiliser une texture…',''));
    menu.setAttribute('aria-label',normale?'Réutiliser les normales d’un autre objet':rugosite?'Réutiliser la rugosité d’un autre objet':'Réutiliser la texture d’un autre objet');
    const vues=new Set([texture]);
    for(const autre of h.scene.objets)if(autre[cle]&&!vues.has(autre[cle])){
      vues.add(autre[cle]);menu.add(new Option(autre.nom+' · #'+autre.id,autre.id));
    }
    menu.hidden=menu.length===1;
  }
  function affecterTexture(texture){
    const avant=actif(),o=appliquerTexture(avant,texture,canalTexture.value);
    const objets=h.scene.objets.map(x=>x===avant?o:x);
    // Vérifier que la scène restera enregistrable avant de remplacer la matière.
    if(texture){
      const galbeScene=versionScene(objets,h.scene.prochainObjet,h.scene.plateau,h.scene.actifs);
      ecrireScene({...sceneCourante(),objets,galbeScene,...galbeScene>=8?{prochainObjet:unique()}:{}});
    }
    appliquer(objets);
    const nom=canalTexture.value==='carteMetal'?'Carte de métal':canalTexture.value==='carteEmission'?'Carte d’émission':canalTexture.value==='texture'?'Texture':canalTexture.value==='carteNormale'?'Carte de normales':'Carte de rugosité';
    msg(nom+(texture?' intégrée · '+texture.largeur+' × '+texture.hauteur+' px'+
      (avant.base.uv?'':' · Carte UV créée'):' retirée · UV conservés'));
  }
  canalTexture.onchange=()=>faire(()=>{chargement++;afficherTexture(actif());afficherUV()});
  clic('chargerTexture',()=>$('fichierTexture').click());
  clic('versTexture',()=>{
    if(!actif()[canalTexture.value])return $('fichierTexture').click();
    $('chargerTexture').focus();$('materiauScene').scrollIntoView({block:'start'});
  });
  $('fichierTexture').onchange=async e=>{
    const f=e.target.files[0];e.target.value='';if(!f)return;
    const cible=actif(),numero=++chargement;
    msg('Lecture de la texture…');
    try{
      const texture=await importerTexture(f,canalTexture.value==='carteNormale'?'normale':['carteRugosite','carteMetal'].includes(canalTexture.value));
      if(numero!==chargement||!boite.open)return;
      if(!cible||cible!==actif())throw Error('Objet actif modifié. Import annulé.');
      faire(()=>affecterTexture(texture));
    }catch(err){if(numero===chargement)msg(err.message)}
  };
  clic('retirerTexture',()=>affecterTexture(null));
  $('choixTexture').onchange=e=>faire(()=>{
    const source=h.scene.objets.find(o=>o.id===+e.target.value);
    if(source?.[canalTexture.value])affecterTexture(source[canalTexture.value]);
  });
  clic('ajoutPile',()=>{
    const type=$('choixPile').value,[,valeur,axe]=reglesPile[type];
    modifier({pile:[...actif().pile,{type,valeur,axe,actif:true}]},true);
  });
  clic('appliquerPile',()=>{
    const o=actif(),piece=appliquerPileObjet(o);
    appliquer(h.scene.objets.map(x=>x===o?piece:x),o.id,false,o);
  });
  for(const action of ['detacherFace','cuireAttache'])clic(action,()=>{
    const etape={action,objet:actif().id,...action==='detacherFace'?{temps:t}:{}};
    appliquer(construireScene(h.scene,{action:'construire',etapes:[etape]}).scene.objets);
  });
  clic('effacerPose',()=>changerPose({p:[0,0,0],r:[0,0,0],s:[1,1,1]}));
  clic('figerPose',()=>{
    if(actif().attache)throw Error('Détacher la pièce avant de figer sa pose.');
    if(actif().pilotes)throw Error('Retirer les pilotes avant de figer la pose.');
    if(modificateurAnime(actif()))throw Error('Retirer les clés de pile avant de figer la pose.');
    if(actif().squelette||actif().formes||actif().mouvement)throw Error('Retirer les liaisons, les formes et le mixage avant de figer la pose.');
    const o=actif();
    if(!o.visible||o.cles.length||o.parent||h.scene.objets.some(x=>x.parent===o.id))
      throw Error('Appliquer demande un objet visible, sans clé, parent ni enfant.');
    const m=h.evaluer(t).find(x=>x.id===o.id);
    basculer(false);
    modifier({base:baseScene(m),pile:[],p:[0,0,0],r:[0,0,0],s:[1,1,1]});
  });
  clic('scene',()=>{
    arreter();boite.showModal();
    if(!initialisee){if(mesh&&valide)ajouterPiece();initialisee=true;sauvegarde=h.scene}
    majScene();
  });
  clic('quitterScene',()=>boite.close());
  boite.onclose=()=>{chargement++;annulerGeste();quitterApercu();finTrait();stop();invalider();video=null};
  addEventListener('beforeunload',e=>{
    if(h.scene.objets!==sauvegarde.objets){e.preventDefault();e.returnValue=true}
  });
  clic('copieAtelier',ajouterPiece);
  clic('ajoutScene',()=>{
    const menu=$('typeScene');ajouter(primitiveScene(menu.value),menu.selectedOptions[0].textContent);
  });
  clic('dupScene',()=>{
    const o=actif(),id=unique(),d=bornes(o.base.pos,true).size[0]+5;
    const translater=p=>[p[0]+d,p[1],p[2]];
    const copie={...o,id,nom:o.nom.slice(0,69)+' · copie',visible:true,p:translater(o.p),
      cles:o.cles.map(c=>({...c,p:translater(c.p)}))};
    delete copie.generateur;
    basculer(false);appliquer([...h.scene.objets,copie],id,true);
  });
  clic('supprScene',()=>{
    if(actif().generateur)throw Error('Détacher le graphe avant suppression.');
    const id=h.scene.actif;
    const objets=h.scene.objets.filter(o=>o.id!==id).map(o=>o.parent===id?{...o,parent:0}:o);
    edition=false;selection=[];appliquer(objets,objets[0]?.id||0);
  });
  clic('joindreScene',()=>{
    if(h.scene.objets.some(o=>o.visible&&o.matieres))throw Error('Retirer les matières par face avant de joindre.');
    if(h.scene.objets.some(o=>o.visible&&o.pilotes))throw Error('Retirer les pilotes avant de joindre les objets.');
    if(h.scene.objets.some(o=>o.visible&&(o.squelette||o.formes||o.mouvement)))throw Error('Retirer les liaisons, les formes et le mixage avant de joindre.');
    if(h.scene.objets.some(o=>o.generateur))throw Error('Détacher les graphes avant la jointure.');
    if(h.scene.objets.some(o=>o.visible&&o.base.attributs))throw Error('Joindre mélangerait les identifiants des attributs des objets visibles.');
    if(h.scene.objets.some(o=>o.visible&&o.base.epingles))throw Error('Libérer les épingles UV des objets visibles avant de les joindre.');
    const visibles=h.evaluer(t),avecUV=visibles.some(m=>m.uv);
    if(visibles.some(m=>m.texture!==visibles[0].texture))
      throw Error('Joindre demande la même texture sur toutes les pièces. Réutiliser ou retirer les textures avant de joindre.');
    if(visibles.some(m=>m.carteNormale!==visibles[0].carteNormale))throw Error('Joindre demande la même carte de normales.');
    if(visibles.some(m=>m.carteRugosite!==visibles[0].carteRugosite||m.carteRugosite&&m.rough!==visibles[0].rough))
      throw Error('Joindre demande la même carte de rugosité et le même réglage de rugosité.');
    const m=reunirScene(visibles.map(m=>avecUV&&!m.uv?projeterUV(m,'boite'):m));
    const id=unique(),o=objetScene(id,'Assemblage',m);
    if(visibles.some(m=>(m.opacite??1)!==(visibles[0].opacite??1)))throw Error('Joindre demande la même opacité.');
    if(visibles.some(m=>m.carteMetal!==visibles[0].carteMetal||m.carteMetal&&m.metal!==visibles[0].metal||
      m.carteEmission!==visibles[0].carteEmission||JSON.stringify(m.emission)!==JSON.stringify(visibles[0].emission)))
      throw Error('Joindre demande les mêmes réglages d’émission et de carte métal.');
    for(const k of ['emission','carteEmission','carteMetal'])if(visibles[0][k])o[k]=visibles[0][k];
    if(o.carteMetal)o.metal=visibles[0].metal;
    if(visibles[0].opacite!==undefined)o.opacite=visibles[0].opacite;
    if(avecUV)o.damier=visibles.every(m=>m.damier);
    if(visibles[0].texture)o.texture=visibles[0].texture;
    if(visibles[0].carteNormale)o.carteNormale=visibles[0].carteNormale;
    if(visibles[0].carteRugosite){o.carteRugosite=visibles[0].carteRugosite;o.rough=visibles[0].rough}
    const autres=h.scene.objets.filter(x=>!x.visible).map(x=>h.scene.objets.some(y=>y.visible&&y.id===x.parent)?{...x,parent:0}:x);
    edition=false;selection=[];appliquer([...autres,o],id,true);
    if(avecUV)msg('UV conservés. Projection boîte pour les pièces sans carte. Une matière commune pour l’ensemble.');
  });
  function historique(fn){
    const o=actif();fn();
    if(edition==='faces'&&actif()?.id===o.id&&actif().base.faces===o.base.faces)return majScene();
    if(elements()&&actif()?.id===o.id){
      if(actif().base.faces!==o.base.faces){
        selection=[];$('ordreElements').value='';$('numeroElement').value=0;
      }
      return majScene();
    }
    edition=false;selection=[];deplacer=false;
    if(h.scene.vue)restaurerVue(h.scene.vue);
    else majScene(true);
  }
  clic('undoScene',()=>historique(h.annuler));
  clic('redoScene',()=>historique(h.retablir));
  clic('objetScene',()=>basculer(false));
  for(const mode of ['faces','sommets','aretes'])clic(mode+'Scene',()=>basculer(mode));
  clic('translationScene',()=>{deplacer=!deplacer;majScene()});
  clic('filScene',()=>{fil=!fil;majScene()});
  clic('fitScene',()=>majScene(true));
  clic('focusScene',()=>{
    const m=geom.palette.find(x=>x.id===h.scene.actif),b=bornes(m.pos,true);
    baseVue={...baseVue,mid:b.mid,diam:Math.hypot(...b.size),pan:[0,0],zoom:.86};
    dessiner();
  });
  const nombreElements=()=>edition==='sommets'?topo.nombre:edition==='aretes'?topo.aretes.length/2:actif().base.faces.length/3;
  clic('toutScene',()=>{selection=Array.from({length:nombreElements()},(_,i)=>i);actualiser()});
  clic('rienScene',()=>{selection=[];actualiser()});
  clic('inverseScene',()=>{
    const set=new Set(selection);
    selection=Array.from({length:nombreElements()},(_,i)=>i).filter(i=>!set.has(i));actualiser();
  });
  for(const b of boite.querySelectorAll('[data-opscene]'))b.onclick=()=>faire(()=>{
    const op=b.dataset.opscene;
    if(!selection.length)throw Error('Choisis au moins une face.');
    if(op==='separer'){
      const {scene}=construireScene(sceneCourante(),{action:'construire',etapes:[
        {action:op,objet:h.scene.actif,faces:selection}
      ]});
      h.changer(scene);edition=false;selection=[];deplacer=false;majScene();
      return;
    }
    const n=$(op==='extruder'?'distanceScene':'degresScene');
    if(!n.checkValidity()||!Number.isFinite(n.valueAsNumber))throw Error('Réglage hors limites.');
    const m=editerFaces(actif().base,selection,op,n.valueAsNumber);
    if(['extruder','inverser','supprimer'].includes(op))modifier({base:baseScene(m)},false,m.correspondance);
    selection=m.selection;actualiser();
  });

  const valeursDelta=Array.from('XYZ',k=>$('delta'+k));
  const lireDelta=()=>valeursDelta.map(n=>n.valueAsNumber);
  const afficherDelta=d=>valeursDelta.forEach((n,i)=>n.value=d[i]);
  function ciblePolygones(valeurs){
    const ids=new Set(selection.map(i=>valeurs[i])),triangles=[];
    for(let i=0;i<valeurs.length;i++)if(ids.has(valeurs[i]))triangles.push(i);
    return {polygones:[...ids].sort((a,b)=>a-b),triangles};
  }
  function afficherPolygones(){
    const champ=actif().base.attributs?.champs.find(c=>c.nom==='OBJ:face'&&c.mode==='faces'&&c.type==='nombre');
    $('outilsPolygones').hidden=!champ;
    if(!champ)return;
    const cible=selection.length?ciblePolygones(champ.valeurs):null;
    $('deplacerPolygones').disabled=!cible;
    $('extruderPolygone').disabled=cible?.polygones.length!==1;
    let etat='Choisis un triangle pour désigner son polygone.';
    if(cible){
      const {polygones,triangles}=cible;
      etat=(polygones.length>1?'Polygones':'Polygone')+' OBJ nº '+polygones.slice(0,8).join(', ')+
        (polygones.length>8?'… ('+fr(polygones.length)+' au total)':'')+
        ' · '+fr(triangles.length)+' triangle'+(triangles.length>1?'s':'')+' à déplacer';
    }
    $('etatPolygones').textContent=etat;
  }
  for(const action of ['deplacerPolygones','extruderPolygone'])clic(action,()=>{
    const {polygones,triangles}=ciblePolygones(champAttribut(actif().base,'OBJ:face','faces').valeurs);
    const extrusion=action==='extruderPolygone';
    if(extrusion&&polygones.length!==1)throw Error('Choisis un seul polygone OBJ à extruder.');
    const delta=Array.from('XYZ',k=>$('polygone'+k).valueAsNumber);
    if(!delta.every(Number.isFinite)||!delta.some(v=>v))throw Error('Indique un déplacement non nul en millimètres.');
    const etape={action,objet:h.scene.actif,delta,...(extrusion?{polygone:polygones[0]}:{polygones})};
    const {scene,rapport}=construireScene(sceneCourante(),{action:'construire',etapes:[etape]});
    const r=rapport.etapes[0];
    h.changer(scene);selection=triangles;majScene();
    const xyz='XYZ '+r.delta.map(fr).join(' / ')+' mm · ';
    if(extrusion)return msg(xyz+'Polygone OBJ nº '+r.polygone+' extrudé · '+fr(r.flancs.length)+' flancs créés');
    msg(xyz+fr(r.sommets)+' sommets déplacés · '+
      fr(r.voisins)+' polygone'+(r.voisins===1?' voisin':'s voisins')+
      (r.retriangules?' · '+fr(r.retriangules)+' retriangulé'+(r.retriangules>1?'s':''):''));
  });
  function libelleSelection(){
    return fr(selection.length)+' '+(edition==='aretes'?'arête':'sommet')+(selection.length>1?'s':'')+' / '+fr(nombreElements());
  }
  function afficherElements(){
    if(!edition)return;
    const n=$('numeroElement');
    n.max=nombreElements()-1;
    if(selection.length)n.value=selection.at(-1);
    if(edition==='faces')return afficherPolygones();
    const o=actif();
    let detail='Objet '+o.id+' · '+libelleSelection();
    if(selection.length===1){
      const i=selection[0];
      detail+='\n#'+i+' · '+(edition==='aretes'?'#'+topo.aretes[2*i]+' ↔ #'+topo.aretes[2*i+1]:
        Array.from(o.base.pos.subarray(3*i,3*i+3),fr).join(' / ')+' mm');
    }
    $('etatElements').textContent=detail;
    $('outilsAretes').hidden=edition!=='aretes';
    if(edition==='aretes')reglerAretes();
    $('validerDelta').disabled=$('genererOrdre').disabled=!selection.length;
    $('testerSoudure').disabled=$('souderScene').disabled=selection.length<(edition==='aretes'?1:2);
  }
  for(const id of ['choisirElement','ajouterElement'])clic(id,()=>{
    const champ=$('numeroElement'),i=champ.valueAsNumber;
    if(!champ.checkValidity()||!Number.isInteger(i))throw Error('Indice attendu de 0 à '+champ.max+'.');
    selection=id==='choisirElement'?[i]:[...new Set([...selection,i])];actualiser();
  });
  $('axeElement').onchange=()=>faire(()=>dessiner());
  function appliquerDelta(delta){
    if(!selection.length||!delta.every(Number.isFinite)||!delta.some(v=>v))throw Error('Sélection et déplacement non nul requis.');
    const ids=sommetsElements(topo,edition,selection);
    modifier({base:translaterElements(actif().base,ids,delta)});
  }
  clic('validerDelta',()=>appliquerDelta(lireDelta()));
  const typeSoudure=$('typeSoudure'),seuil=$('seuilSoudure');
  typeSoudure.onchange=()=>{seuil.disabled=typeSoudure.value==='centre'};
  const ordre=options=>({action:'simuler',objet:h.scene.actif,mode:edition,indices:selection,attendu:selection.length,...options});
  for(const action of ['aplatir','circulariser','inserer'])clic(action+'Scene',()=>{
    if(!selection.length)throw Error('Choisis les éléments à modifier.');
    const req=ordre({action});
    if(action==='circulariser'){
      const rayon=$('rayonCercle');
      if(!rayon.checkValidity())throw Error('Indique un rayon positif ou laisse le champ vide.');
      if(rayon.value!=='')req.rayon=rayon.valueAsNumber;
    }else if(action==='inserer'){
      req.largeur=$('largeurContour').valueAsNumber;
      req.profondeur=$('profondeurContour').valueAsNumber;
    }
    const {scene,rapport}=commandeMaillage(sceneCourante(),req);
    appliquer(scene.objets);
    msg(action==='inserer'?fr(rapport.trianglesBordure)+' triangles de bordure. Fond sélectionné.':
      'Déplacement maximal de '+fr(rapport.deplacementMaxMm)+' mm.');
  });
  const operationAretes=$('outilAretes'),nombreCoupes=$('nombreCoupes'),positionCoupe=$('positionCoupe');
  const actionsAretes={biseauter:['Biseau','Biseauter'],couper:['Coupe','Couper'],glisser:['Glisser','Glisser'],relier:['Pont','Relier'],
    extruderBord:['Extrusion','Extruder le bord'],remplirGrille:['Grille','Remplir par grille'],tournerArete:[null,'Changer la diagonale'],decouper:['Couteau','Découper'],coutures:['Coutures','Marquer']};
  const colonnesGrille=$('colonnesGrille'),decalageGrille=$('decalageGrille');
  const deltaBord=Array.from('XYZ',k=>$('bord'+k));
  const facteur=$('facteurGlissement'),curseur=$('curseurGlissement'),calque=$('traitCouteau');
  const accrochage=$('accrocherCouteau'),actionCoutures=$('actionCoutures');
  let trait;
  function finTrait(){
    if(!trait)return;
    trait=null;calque.hidden=true;surface.removeAttribute('data-couteau');
    surface.removeAttribute('aria-describedby');
    reglerAretes();
  }
  function debutTrait(){
    const axes=axesElements(h.scene,t),o=geom.palette.find(m=>m.id===h.scene.actif);
    // Exprimer la projection de la base en mm dans le repère du tracé, indépendamment du zoom.
    const plan=[camScene.droite,camScene.haut].map(d=>axes.map(a=>a.reduce((s,x,k)=>s+x*d[k],0)));
    const origine=[0,1,2].map(j=>o.pos[j]-axes.reduce((s,a,k)=>s+a[j]*o.base.pos[k],0));
    trait={plan,origine,points:[]};
    surface.setAttribute('data-couteau','');surface.setAttribute('aria-describedby','aideAretes etatCouteau');
    $('ordreElements').value='';dessinerTrait();reglerAretes();
    surface.focus({preventScroll:true});
    msg('Clique ou dessine sur la pièce · Entrée pour prévisualiser · Échap pour annuler');
  }
  function dessinerTrait(souris,cible){
    const {points,origine}=trait,[x,y]=camScene.projeter(origine),u=camScene.unit;
    calque.hidden=false;
    if(calque.width!==surface.width||calque.height!==surface.height){calque.width=surface.width;calque.height=surface.height}
    const c=calque.getContext('2d'),dpi=surface.width/surface.clientWidth;
    c.clearRect(0,0,calque.width,calque.height);
    const nom=cible?(cible.type==='sommet'?'Sommet':'Arête')+' #'+cible.indice:'';
    const etat=points.length+' / 64 points'+(nom?' · '+nom:'');
    if($('etatCouteau').textContent!==etat)$('etatCouteau').textContent=etat;
    if(souris){
      c.setLineDash([]);c.beginPath();c.arc(...souris,(cible?7:4)*dpi,0,2*Math.PI);
      c.lineWidth=4*dpi;c.strokeStyle='#201118';c.stroke();
      c.lineWidth=2*dpi;c.strokeStyle=cible?'#74ffdf':'#fff4d8';c.stroke();
    }
    if(!points.length)return;
    c.beginPath();c.setLineDash([]);
    for(const [a,b] of points)c.lineTo(x+a*u,y-b*u);
    c.strokeStyle='#201118';c.lineWidth=4*dpi;c.stroke();
    c.strokeStyle='#ffae52';c.lineWidth=2*dpi;c.stroke();
    if(souris){
      const [a,b]=points.at(-1);
      c.beginPath();c.moveTo(x+a*u,y-b*u);c.lineTo(...souris);c.setLineDash([5*dpi,4*dpi]);c.stroke();
    }
    c.fillStyle='#fff4d8';
    for(const [a,b] of points){c.beginPath();c.arc(x+a*u,y-b*u,3*dpi,0,Math.PI*2);c.fill()}
  }
  function pointTrait(p,distance){
    const {points,origine,plan}=trait,[x,y]=camScene.projeter(origine),u=camScene.unit;
    const brut=[(p[0]-x)/u,(y-p[1])/u],pixel=surface.width/surface.clientWidth/u;
    trait.viseur=p;
    let cible;
    if(accrochage.checked)try{
      trait.accrocher??=preparerAccrochage(actif().base,plan,topo);
      cible=trait.accrocher(brut,Math.min(1e6,10*pixel));
    }catch(err){annulerGeste();msg(err.message);return}
    const [a,b]=cible?.point||brut,dernier=points.at(-1);
    if(distance&&(!dernier||Math.hypot(a-dernier[0],b-dernier[1])>=distance*pixel)){
      if(points.length>=64){msg('64 points atteints. Valide ou raccourcis le tracé.');return}
      points.push([a,b]);reglerAretes();
    }
    dessinerTrait([x+a*u,y-b*u],cible);
  }
  accrochage.onchange=()=>{if(trait?.viseur)pointTrait(trait.viseur)};
  function terminerTrait(){
    // Retirer les échantillons de la main levée à moins d’un pixel du trait, jamais les clics précédents.
    const {points,debut}=trait,tolerance=surface.width/surface.clientWidth/camScene.unit;
    function reduire(i,j){
      if(j-i<2)return;
      const [x,y]=points[i],a=points[j][0]-x,b=points[j][1]-y;
      let loin=tolerance,indice;
      for(let k=i+1;k<j;k++){
        const u=points[k][0]-x,v=points[k][1]-y;
        const t=Math.max(0,Math.min(1,(a*u+b*v)/(a*a+b*b||1))),d=Math.hypot(u-t*a,v-t*b);
        if(d>loin){loin=d;indice=k}
      }
      if(indice===undefined)points.splice(i+1,j-i-1);
      else{reduire(indice,j);reduire(i,indice)}
    }
    reduire(debut,points.length-1);
    delete trait.id;dessinerTrait();reglerAretes();
  }
  clic('tracerCouteau',debutTrait);
  clic('effacerCouteau',()=>surface.focus());
  $('retirerCouteau').onclick=()=>{
    if(!trait?.origine)return;
    trait.points.pop();dessinerTrait();reglerAretes();msg('');surface.focus({preventScroll:true});
  };
  function reglerAretes(){
    const op=operationAretes.value,n=trait?.points.length||0;
    for(const [action,[id]] of Object.entries(actionsAretes))if(id)$('reglage'+id).hidden=op!==action;
    $('boucleScene').disabled=$('anneauScene').disabled=selection.length!==1;
    $('testerAretes').disabled=$('validerAretes').disabled=op==='decouper'?n<2:
      op==='tournerArete'?selection.length!==1:selection.length<(op==='remplirGrille'?4:op==='relier'?2:1);
    const sansCarte=!actif()?.base.uv;
    $('couturesScene').disabled=$('limitesUVScene').disabled=actionCoutures.disabled=sansCarte;
    if(op==='coutures'&&sansCarte)$('testerAretes').disabled=$('validerAretes').disabled=true;
    $('validerAretes').textContent=op==='coutures'&&actionCoutures.value==='effacer'?'Effacer':actionsAretes[op][1];
    $('retirerCouteau').disabled=!n||!trait.origine;
    $('effacerCouteau').disabled=!trait;
    $('tracerCouteau').textContent=trait?'Retracer':'Tracer';
    $('etatCouteau').textContent=trait?n+' / 64 points':'';
    positionCoupe.disabled=nombreCoupes.valueAsNumber>1;
    if(positionCoupe.disabled)positionCoupe.value=50;
    let aide='Une arête vive ou plusieurs. Un segment crée un chanfrein. Les diagonales planes sont exclues.';
    if(op==='extruderBord')aide='Choisis une chaîne d’arêtes libres ou un contour fermé. Indique le déplacement sur les axes locaux. Le nouveau bord restera sélectionné.';
    if(op==='remplirGrille'){
      const m=selection.length;
      aide='Choisis une boucle d’au moins quatre arêtes libres en nombre pair. Les côtés opposés doivent avoir autant de segments.';
      if(m>=4&&m%2===0)aide+=' De 1 à '+fr(m/2-1)+' colonnes (auto : '+fr(Math.floor(m/4))+'). Décale le premier coin d’un pas par arête depuis le sommet de plus petit indice.';
    }
    if(op==='tournerArete')aide='Choisir une seule diagonale entre deux triangles formant un quadrilatère plan et convexe. Les UV doivent être continus, sans couture sur la diagonale.';
    if(op==='glisser')aide='Tirer une arête dans la vue ou déplacer le curseur. Le signe choisit le côté. Entrée valide l’aperçu, Échap annule. G revient au déplacement libre.';
    if(op==='relier')aide='Maj + clic sur une arête par contour, ou choisir les deux contours. La torsion décale la jonction. Le pont est contrôlé sur la base de cet objet.';
    if(op==='decouper')aide='Cliquer ou dessiner sur l’objet actif. Flèches pour viser, Maj pour accélérer, Espace pour poser. Accrochage à 10 px sur la base visible. Retour arrière retire un point. Entrée prévisualise puis valide. Échap annule.';
    if(op==='coutures')aide=sansCarte?'Créer une carte avec UV → Projeter, puis revenir aux arêtes.':
      'Coutures sélectionne les marques existantes. Limites des îlots choisit les arêtes entre deux faces dont les UV se séparent. Marquer ou effacer laisse les coordonnées UV intactes.';
    if(op==='couper'){
      aide='Choisir une arête ou un anneau complet. Plusieurs coupes sont réparties à intervalles égaux.';
      if(!positionCoupe.disabled&&selection.length){
        const e=selection.reduce((a,b)=>Math.min(a,b));
        aide='Position depuis le sommet #'+topo.aretes[2*e]+' de l’arête #'+e+'. La coupe traverse les quadrilatères reconnus.';
      }
    }
    $('aideAretes').textContent=aide;
  }
  function quitterApercu(){
    if(!apercuAretes)return;
    const depliage=apercuUV();
    apercuAretes=null;$('finApercu').hidden=true;msg('');dessiner();
    if(depliage)afficherUV();
  }
  function voirAretes(scene,rapport,req){
    operationAretes.value=rapport.operation;
    if(rapport.operation==='biseauter'){
      $('largeurBiseau').value=rapport.largeur;$('segmentsBiseau').value=rapport.segments;
    }else if(rapport.operation==='couper'){
      nombreCoupes.value=rapport.nombre;positionCoupe.value=rapport.position*100;
    }else if(rapport.operation==='glisser'){
      curseur.value=facteur.value=rapport.facteur*100;
    }else if(rapport.operation==='extruderBord'){
      deltaBord.forEach((champ,i)=>champ.value=rapport.delta[i]);
    }else if(rapport.operation==='remplirGrille'){
      colonnesGrille.value=req.colonnes??'';decalageGrille.value=rapport.decalage;
    }else if(rapport.operation==='relier'){
      $('segmentsPont').value=rapport.segments;$('torsionPont').value=rapport.torsion;
    }else if(rapport.operation==='coutures'){
      actionCoutures.value=rapport.marquer?'marquer':'effacer';
    }else if(rapport.operation==='decouper'){
      finTrait();trait={points:rapport.points,plan:rapport.plan};
      $('traverserCouteau').checked=rapport.traverser;
    }
    const id=h.scene.actif,elements=evaluerScene(scene,t,id);
    const topologie=topologieElements(elements.find(m=>m.id===id).base);
    const marques=new Uint8Array(topologie.aretes.length/2);
    for(const i of rapport.indices)marques[i]=1;
    apercuAretes={geom:reunirScene(elements,id),topo:topologie,choisis:marques,scene,rapport};
    $('finApercu').hidden=false;
    const ilots=rapport.ilotsAvant!==rapport.ilotsApres?' · Îlots UV '+rapport.ilotsAvant+' → '+rapport.ilotsApres:'';
    msg(rapport.operation==='coutures'?'Simulation · '+bilanCoutures(rapport):
      rapport.bordsAvant!==undefined?'Simulation · '+bilanBord(rapport)+ilots:
      rapport.operation==='tournerArete'?'Simulation · '+bilanDiagonale(rapport):
      rapport.operation==='glisser'?'Glissement · '+fr(rapport.facteur*100)+' % · '+fr(rapport.sommets)+' sommets':
      'Simulation · +'+fr(rapport.sommetsAjoutes)+' sommets · +'+fr(rapport.trianglesAjoutes)+' triangles'+ilots);
  }
  function bilanBord(r){
    const titre=r.operation==='remplirGrille'?'Grille '+fr(r.colonnes)+' × '+fr(r.lignes):r.boucle?'Boucle':'Chaîne';
    return titre+' · +'+fr(r.trianglesAjoutes)+' triangles · Arêtes libres '+fr(r.bordsAvant)+' → '+fr(r.bordsApres);
  }
  function bilanDiagonale(r){
    return 'Diagonale '+r.diagonaleAvant.join('–')+' → '+r.diagonaleApres.join('–')+' · Arête #'+r.indices[0];
  }
  function bilanCoutures(r){
    return 'Coutures '+fr(r.couturesAvant)+' → '+fr(r.couturesApres)+' · Îlots UV '+fr(r.ilotsAvant)+' → '+fr(r.ilotsApres);
  }
  function choisirAretes(type,indice=selection[0]){
    const req={action:'selectionner',objet:h.scene.actif,mode:'aretes',type};
    if(type==='boucle'||type==='anneau')req.indices=[indice];
    simulerOrdre(req);$('ordreElements').value=JSON.stringify(req);
    surface.focus({preventScroll:true});
  }
  for(const type of ['boucle','anneau','vives','bords','coutures','limitesUV'])clic(type+'Scene',()=>choisirAretes(type));
  function ordreAretes(){
    const operation=operationAretes.value;
    if(operation==='decouper')return {action:'simuler',operation,objet:h.scene.actif,mode:'aretes',
      plan:trait.plan,points:trait.points,traverser:$('traverserCouteau').checked};
    if(operation==='glisser')return ordre({operation,facteur:facteur.valueAsNumber/100});
    if(operation==='relier')return ordre({operation,segments:$('segmentsPont').valueAsNumber,torsion:$('torsionPont').valueAsNumber});
    if(operation==='coutures')return ordre({operation,marquer:actionCoutures.value==='marquer'});
    if(operation==='extruderBord')return ordre({operation,delta:deltaBord.map(champ=>champ.valueAsNumber)});
    if(operation==='remplirGrille'){
      if(!colonnesGrille.checkValidity()||!decalageGrille.checkValidity())throw Error('Indique un nombre entier de colonnes ou laisse ce champ vide. Le décalage doit être entier.');
      return ordre({operation,colonnes:colonnesGrille.value===''?undefined:colonnesGrille.valueAsNumber,decalage:decalageGrille.valueAsNumber});
    }
    if(operation==='tournerArete')return ordre({operation});
    return operation==='biseauter'?ordre({operation,largeur:$('largeurBiseau').valueAsNumber,segments:$('segmentsBiseau').valueAsNumber}):
      ordre({operation,nombre:nombreCoupes.valueAsNumber,position:positionCoupe.valueAsNumber/100});
  }
  $('modeElements').addEventListener('input',quitterApercu,true);
  nombreCoupes.oninput=reglerAretes;
  actionCoutures.onchange=reglerAretes;
  operationAretes.onchange=()=>faire(()=>operationAretes.value==='decouper'?debutTrait():reglerAretes());
  facteur.oninput=()=>{curseur.value=facteur.value};
  curseur.oninput=()=>{facteur.value=curseur.value;$('testerAretes').click()};
  $('inverseGlissement').onclick=()=>{facteur.value=-facteur.valueAsNumber;facteur.oninput();$('testerAretes').click()};
  clic('finApercu',()=>surface.focus());
  $('testerAretes').onclick=()=>faire(()=>{
    const req=ordreAretes();
    simulerOrdre(req);$('ordreElements').value=JSON.stringify(req);
  },true);
  $('validerAretes').onclick=()=>{
    // Garder le résultat simulé, notamment la position avant conversion en pourcentage.
    const essai=apercuAretes;
    faire(()=>{
      const {operation,...req}=ordreAretes();
      const {scene,rapport}=essai||commandeMaillage(sceneCourante(),{...req,action:operation});
      finTrait();appliquer(scene.objets);
      selection=rapport.indices;$('ordreElements').value='';actualiser();
      msg(operation==='coutures'?bilanCoutures(rapport):
        operation==='extruderBord'?bilanBord(rapport)+' · Nouveau bord sélectionné.':
        operation==='remplirGrille'?bilanBord(rapport)+' · Contour sélectionné.':
        operation==='tournerArete'?bilanDiagonale(rapport)+' sélectionnée.':
        actionsAretes[operation][0]+' · '+fr(selection.length)+' arêtes sélectionnées · +'+fr(rapport.trianglesAjoutes)+' triangles');
      surface.focus({preventScroll:true});
    },true);
  };
  function ordreSoudure(){
    if(typeSoudure.value==='centre')return ordre({soudure:'centre'});
    if(!seuil.checkValidity())throw Error('Indique un seuil de 0 à 1 000 000 mm.');
    return ordre({soudure:'distance',distance:seuil.valueAsNumber});
  }
  function bilanSoudure(sommets,triangles){
    return fr(sommets)+' sommet'+(sommets>1?'s':'')+' et '+fr(triangles)+' triangle'+(triangles>1?'s':'')+' en moins.';
  }
  clic('souderScene',()=>{
    const {soudure,distance}=ordreSoudure(),avant=actif().base;
    const base=souderElements(avant,sommetsElements(topo,edition,selection),soudure,distance);
    modifier({base});
    msg('Soudure · '+bilanSoudure((avant.pos.length-base.pos.length)/3,(avant.faces.length-base.faces.length)/3));
    $('choisirElement').focus();
  });
  clic('genererOrdre',()=>{
    const delta=lireDelta();
    if(!delta.every(Number.isFinite)||!delta.some(v=>v))throw Error('Indique le déplacement local en mm.');
    $('ordreElements').value=JSON.stringify(ordre({delta}));
    $('ordreElements').select();
  });
  function simulerOrdre(req){
    if(!['simuler','deplacer','souder','selectionner','deplier','epingler','texturer','aplatir','circulariser','inserer',...Object.keys(actionsAretes)].includes(req?.action)||req.objet!==h.scene.actif)
      throw Error('Commande de maillage attendue pour l’objet actif '+h.scene.actif+'.');
    const {selection:choix,rapport,apercu}=commandeMaillage(sceneCourante(),req);
    if(['aplatir','circulariser','inserer'].includes(rapport.operation)){
      const mesure=rapport.operation==='inserer'?fr(rapport.trianglesBordure)+' triangles de bordure':
        'déplacement maximal de '+fr(rapport.deplacementMaxMm)+' mm';
      return msg('Simulation · '+mesure+' · Pour appliquer, ajouter la commande aux étapes de Construction JSON.');
    }
    if(['deplier','epingler','texturer'].includes(rapport.operation))return voirDepliage(apercu,rapport,req);
    if(req.mode==='faces'&&rapport.action==='selectionner'){
      edition='faces';deplacer=false;selection=choix;
      majScene();msg(fr(choix.length)+' triangles sélectionnés.');return;
    }
    if(req.mode==='coins'&&rapport.action==='selectionner'){
      edition='faces';deplacer=false;selection=[...new Set(choix.map(i=>i/3|0))];
      majScene();msg((rapport.type==='epingles'?'Coins épinglés':'Coins choisis')+' · '+fr(choix.length)+' · Faces choisies · '+fr(selection.length));
      $('coinsUV').scrollIntoView({block:'center'});return;
    }
    if(rapport.operation!=='decouper'||edition!=='aretes')selection=choix;
    edition=req.mode;deplacer=false;
    if(apercu&&rapport.indices)voirAretes(apercu,rapport,req);
    else if(rapport.action==='selectionner'&&req.mode==='sommets')msg(fr(choix.length)+' sommets sélectionnés.');
    else if(rapport.action==='selectionner'){
      msg(choix.length===1?(req.type==='boucle'||req.type==='anneau'?'Pas de prolongement univoque. Essayer un anneau ou une autre arête.':'1 arête sélectionnée.'):
        fr(choix.length)+' arêtes sélectionnées.');
    }else if(rapport.soudure){
      typeSoudure.value=rapport.soudure;typeSoudure.onchange();
      if(!seuil.disabled)seuil.value=rapport.distance;
      msg('Simulation · '+bilanSoudure(rapport.sommetsRetires,rapport.trianglesRetires)+' Cliquer sur Souder pour appliquer.');
    }else{
      afficherDelta(req.delta);
      msg('Simulation · '+fr(rapport.sommets)+(rapport.sommets>1?' sommets':' sommet')+' · Cliquer sur Déplacer la sélection pour appliquer.');
    }
    majScene();
  }
  clic('testerSoudure',()=>{
    const req=ordreSoudure();
    $('ordreElements').value=JSON.stringify(req);
    simulerOrdre(req);
  });
  clic('simulerOrdre',()=>simulerOrdre(JSON.parse($('ordreElements').value)));
  let baseUV,ilots,choixUV,repereUV,imageUV,canalUV;
  const carte=$('carteUV'),localUV=$('localUV'),viserCoin=$('viserCoinUV'),numeroCoin=$('numeroCoinUV');
  const ordreDepliage=()=>({action:'simuler',operation:'deplier',objet:h.scene.actif,mode:'aretes',
    marge:$('margeUV').valueAsNumber/100,...(localUV.checked?{faces:selection}:{})});
  const bilanUV=r=>r.operation==='texturer'?(r.canal==='metal'?'Métal':r.canal==='emission'?'Émission':r.canal==='normale'?'Normales':r.canal==='rugosite'?'Rugosité':'Texture')+
    (r.largeur?' · '+r.largeur+' × '+r.hauteur+' px':' · Retrait'):
    r.operation==='epingler'?'Épingles '+fr(r.epinglesAvant)+' → '+fr(r.epinglesApres):bilanCoutures(r);
  function voirDepliage(scene,rapport,req){
    if(edition!=='faces')selection=rapport.faces||[];
    edition='faces';deplacer=false;
    const id=h.scene.actif;
    apercuAretes={scene,rapport,geom:reunirScene(evaluerScene(scene,t,id),id,selection)};
    if(rapport.operation==='deplier'){
      $('margeUV').value=rapport.marge*100;
      localUV.checked=!!rapport.faces;
    }
    $('ordreDepliage').value=JSON.stringify({...req,action:'simuler',operation:rapport.operation});
    majScene();$('zoneDepliage').scrollIntoView({block:'start'});
    surface.focus({preventScroll:true});
    msg('Entrée pour valider · Échap pour revenir');
  }
  $('margeUV').oninput=localUV.onchange=quitterApercu;
  clic('testerDepliage',()=>simulerOrdre(ordreDepliage()));
  clic('finDepliage',()=>surface.focus({preventScroll:true}));
  $('deplierUV').onclick=()=>{
    const essai=apercuUV();
    faire(()=>{
      const {operation,...req}=ordreDepliage();
      const resultat=essai||commandeMaillage(sceneCourante(),{...req,action:operation});
      appliquer(resultat.scene.objets);
      msg((resultat.rapport.operation==='deplier'?'Carte dépliée · ':'')+bilanUV(resultat.rapport));
    });
  };
  function afficherUV(){
    const essai=apercuUV();
    const o=essai?essai.scene.objets.find(o=>o.id===h.scene.actif):actif();
    const base=edition==='faces'?o?.base:null;
    $('finDepliage').hidden=$('jsonDepliage').hidden=!essai;
    $('editionUV').toggleAttribute('data-apercu',!!essai);
    $('deplierUV').textContent=essai?.rapport.operation==='texturer'?'Valider':
      essai?.rapport.operation==='epingler'?(essai.rapport.marquer?'Épingler':'Libérer'):'Déplier';
    $('bilanDepliage').textContent=essai?'Aperçu · '+bilanUV(essai.rapport):'';
    $('outilsUV').hidden=!base;
    if(!base){localUV.checked=viserCoin.checked=false;numeroCoin.value=1}
    if(base)$('numeroFace').max=base.faces.length/3;
    if(!base?.uv){
      baseUV=ilots=choixUV=repereUV=imageUV=null;
      $('editionUV').hidden=true;$('aideUV').hidden=false;
      return;
    }
    $('editionUV').hidden=false;$('aideUV').hidden=true;
    presser($('damierUV'),o.damier);
    const cle=essai?.rapport.operation==='texturer'?(essai.rapport.canal==='metal'?'carteMetal':essai.rapport.canal==='emission'?'carteEmission':essai.rapport.canal==='normale'?'carteNormale':essai.rapport.canal==='rugosite'?'carteRugosite':'texture'):canalTexture.value;
    const fond=o.damier?null:o[cle];
    if(base===baseUV&&choixUV===selection&&fond===imageUV&&canalUV===cle)return;
    imageUV=fond;canalUV=cle;
    if(base!==baseUV){ilots=ilotsUV(base);baseUV=base}
    choixUV=selection;
    const {ids,nombre,marques,aplatis}=ilots;
    $('numeroIlot').max=nombre;
    $('numeroIlot').value=(ids[selection[0]]??0)+1;
    const compte=(n,mot)=>fr(n)+' '+mot+(n>1?'s':'');
    $('etatUV').textContent=compte(nombre,'îlot')+' · '+compte(marques,'couture')+' · '+compte(selection.length,'face')+
      (selection.length>1?' choisies':' choisie')+(aplatis?' · '+compte(aplatis,'triangle')+(aplatis>1?' aplatis':' aplati'):'');
    for(const id of ['etendreUV','marquerUV','effacerUV','aucunUV'])$(id).disabled=!selection.length;

    const {uv,coutures,epingles}=base,c=carte.getContext('2d'),w=carte.width;
    numeroCoin.max=base.faces.length;
    const coin=numeroCoin.checkValidity()?numeroCoin.valueAsNumber-1:-1;
    $('epinglerUV').disabled=coin<0||!!epingles?.[coin];
    $('libererUV').disabled=!epingles?.[coin];
    $('facesEpingleesUV').disabled=$('libererToutUV').disabled=$('suivanteUV').disabled=!epingles;
    const total=epingles?.reduce((a,b)=>a+b,0)||0;
    $('etatCoinUV').textContent=coin<0?'Coin attendu de 1 à '+numeroCoin.max:
      'Face '+fr((coin/3|0)+1)+' · U '+(+uv[2*coin].toFixed(5))+' · V '+(+uv[2*coin+1].toFixed(5))+
      (epingles?.[coin]?' · fixé':' · libre')+' · '+compte(total,'épingle');
    let u=0,v=0,U=1,V=1;
    for(let i=0;i<uv.length;i+=2){
      u=Math.min(u,uv[i]);U=Math.max(U,uv[i]);v=Math.min(v,uv[i+1]);V=Math.max(V,uv[i+1]);
    }
    const e=(w-24)/Math.max(U-u,V-v),x=(w-e*(u+U))/2,y=(w+e*(v+V))/2;
    repereUV={x,y,e};
    c.fillStyle='#11151b';c.fillRect(0,0,w,w);
    if(fond){
      c.save();c.translate(x,y-e);c.scale(e/fond.largeur,e/fond.hauteur);
      c.fillStyle=c.createPattern(imageTexture(fond,cle),'repeat');
      c.fillRect(u*fond.largeur,(1-V)*fond.hauteur,(U-u)*fond.largeur,(V-v)*fond.hauteur);c.restore();
      c.fillStyle='#11151b36';c.fillRect(0,0,w,w);
    }else for(let a=0;a<8;a++)for(let b=0;b<8;b++){
      c.fillStyle=(a+b)%2?'#252d37':'#38434e';
      c.fillRect(x+e*a/8,y-e*(b+1)/8,e/8,e/8);
    }
    const retenues=new Set(selection);
    for(const [style,largeur,mode] of [['#c6def2',1.5,0],['#ffb353',7,1],['#ff6994',3,2]]){
      if(mode===1&&!selection.length||mode===2&&!marques)continue;
      c.strokeStyle=style;c.lineWidth=largeur;c.beginPath();
      for(let i=0;i<coutures.length;i++){
        if(i&&i%6000===0){c.stroke();c.beginPath()}
        if(mode===2&&!coutures[i]||mode===1&&!retenues.has(i/3|0))continue;
        const j=suivantUV(i);
        c.moveTo(x+uv[2*i]*e,y-uv[2*i+1]*e);
        c.lineTo(x+uv[2*j]*e,y-uv[2*j+1]*e);
      }
      c.stroke();
    }
    if(epingles){
      c.fillStyle='#72ffcc';
      for(let i=0;i<epingles.length;i++)if(epingles[i])c.fillRect(x+uv[2*i]*e-5,y-uv[2*i+1]*e-5,10,10);
    }
    if(viserCoin.checked&&coin>=0&&!essai){
      c.lineWidth=4;c.strokeStyle='#fff';c.beginPath();
      c.arc(x+uv[2*coin]*e,y-uv[2*coin+1]*e,10,0,Math.PI*2);c.stroke();
    }
  }
  function montrerCoin(){
    choixUV=null;afficherUV();
  }
  viserCoin.onchange=montrerCoin;
  numeroCoin.oninput=()=>{viserCoin.checked=true;montrerCoin()};
  clic('suivanteUV',()=>{
    const e=baseUV.epingles,i=e.indexOf(1,numeroCoin.valueAsNumber);
    numeroCoin.value=(i<0?e.indexOf(1):i)+1;numeroCoin.oninput();
  });
  clic('facesEpingleesUV',()=>simulerOrdre({action:'selectionner',objet:h.scene.actif,mode:'coins',type:'epingles'}));
  for(const id of ['epinglerUV','libererUV','libererToutUV'])clic(id,()=>{
    const indices=id==='libererToutUV'?indicesEpinglesUV(baseUV):[numero('numeroCoinUV')];
    const {scene,rapport}=commandeMaillage(sceneCourante(),{action:'epingler',objet:h.scene.actif,mode:'coins',indices,marquer:id==='epinglerUV'});
    appliquer(scene.objets);msg(bilanUV(rapport));numeroCoin.focus({preventScroll:true});
  });
  clic('ouvrirUV',()=>{
    if(edition!=='faces')basculer('faces');
    $('projectionUV').focus();$('outilsUV').scrollIntoView({block:'start'});
  });
  function numero(id){
    const champ=$(id);
    if(!champ.checkValidity()||!Number.isInteger(champ.valueAsNumber))throw Error('Numéro attendu de 1 à '+champ.max+'.');
    return champ.valueAsNumber-1;
  }
  for(const id of ['choisirFace','ajouterFace'])clic(id,()=>{
    const i=numero('numeroFace');
    selection=id==='choisirFace'?[i]:[...new Set([...selection,i])];actualiser();
  });
  clic('projeterUV',()=>{
    const o=actif();
    modifier({base:projeterUV(o.base,$('projectionUV').value,selection),damier:o.damier??!(o.texture||o.carteRugosite||o.carteNormale||o.carteMetal||o.carteEmission)});
  });
  clic('damierUV',()=>modifier({damier:!actif().damier}));
  clic('supprimerUV',()=>{
    if(actif().texture||actif().carteRugosite||actif().carteNormale||actif().carteMetal||actif().carteEmission)throw Error('Dans Matière, retirer la texture de couleur et les cartes de rugosité, de normales, de métal et d’émission avant de supprimer la carte UV.');
    const {pos,faces}=actif().base;
    modifier({base:{pos,faces},damier:undefined});
  });
  clic('choisirIlot',()=>{
    selection=choisirIlots(ilots,[ilots.ids.indexOf(numero('numeroIlot'))]);actualiser();
  });
  clic('etendreUV',()=>{selection=choisirIlots(ilots,selection);actualiser()});
  clic('aucunUV',()=>{selection=[];actualiser()});
  clic('marquerUV',()=>modifier({base:contourUV(baseUV,selection,true)}));
  clic('effacerUV',()=>modifier({base:contourUV(baseUV,selection,false)}));
  clic('rangerUV',()=>modifier({base:rangerUV(baseUV,ilots)}));
  clic('transformerUV',()=>{
    const valeurs=['deltaU','deltaV','angleUV','tailleUV'].map(id=>$(id).valueAsNumber);
    modifier({base:transformerUV(baseUV,selection,...valeurs)});
  });
  carte.onclick=event=>faire(()=>{
    const {x,y,e}=repereUV;
    const u=(event.offsetX*carte.width/carte.clientWidth-x)/e;
    const v=(y-event.offsetY*carte.height/carte.clientHeight)/e;
    if(viserCoin.checked){
      const {uv}=baseUV,depart=numeroCoin.checkValidity()?numeroCoin.valueAsNumber:0;
      let meilleur=-1,distance=(12*carte.width/carte.clientWidth/e)**2;
      for(let j=0;j<uv.length/2;j++){
        const i=(depart+j)%(uv.length/2),d=(uv[2*i]-u)**2+(uv[2*i+1]-v)**2;
        if(d<distance){meilleur=i;distance=d}
      }
      if(meilleur<0)throw Error('Viser un coin du triangle ou saisir son numéro.');
      numeroCoin.value=meilleur+1;montrerCoin();return;
    }
    const t=faceUV(baseUV.uv,u,v);
    selection=t<0?[]:choisirIlots(ilots,[t]);actualiser();
  });
  function allerScene(v){
    const ancien=t;t=v;
    try{actualiser(false,lectureScene)}catch(e){t=ancien;reglerTemps();throw e}
    installerPose();
  }
  function imageSuivante(sens){
    allerScene(Math.max(0,Math.min(300,Math.round(t*30)+sens))/30);
  }
  clic('precedenteScene',()=>imageSuivante(-1));
  clic('suivanteScene',()=>imageSuivante(1));
  $('axeTemps').oninput=e=>faire(()=>allerScene(Math.round(+e.target.value*30)/30));
  clic('ajoutCle',()=>{
    const o=actif();
    if(o.cles.length)changerPose({});
    else modifier({cles:[{t,p:o.p,r:o.r,s:o.s}]});
  });
  clic('retirerCle',()=>{
    const o=actif(),cles=o.cles.filter(c=>Math.abs(c.t-t)>.00001),{p,r,s}=poseScene(o,t);
    modifier(cles.length?{cles}:{cles,p,r,s});
  });
  $('playScene').onclick=()=>{
    if(lectureScene)return stop();
    quitterApercu();finTrait();
    invalider();lectureScene=true;$('playScene').textContent='Ⅱ Pause';
    const debut=performance.now()-(t>=10?0:t*1000);
    function pas(now){
      if(!lectureScene)return;
      try{
        const v=Math.max(0,Math.min(300,Math.round((now-debut)*.03)))/30;
        if(t!==v)allerScene(v);
        if(t===10){stop();dessiner()}else rappel=requestAnimationFrame(pas);
      }catch(e){stop();msg(e.message)}
    }
    rappel=requestAnimationFrame(pas);
  };
  function fichier(b,ext){
    const lien=creer('a',{href:URL.createObjectURL(b),download:'Galbe-scene.'+ext});
    lien.click();setTimeout(()=>URL.revokeObjectURL(lien.href),60000);
  }
  function sceneCourante(){
    const vue={...baseVue,t,soleil:+$('soleilScene').value,fond:$('fondScene').value,largeur:+$('tailleScene').value};
    return {...h.scene,vue};
  }
  clic('sauverScene',()=>{
    fichier(new Blob([ecrireScene(sceneCourante())],{type:'application/json'}),'galbescene');sauvegarde=h.scene;
  });
  clic('plyScene',()=>fichier(new Blob([ecrirePLY(h.evaluer(t))],{type:'application/octet-stream'}),'ply'));
  clic('glbScene',()=>fichier(new Blob([exporterGLB(h.evaluer(t),undefined,h.scene.plateau)],{type:'model/gltf-binary'}),'glb'));
  clic('glbAnime',()=>fichier(new Blob([exporterSceneAnimee(h.scene)],{type:'model/gltf-binary'}),'anime.glb'));
  function restaurer(texte){
    const s=typeof texte==='string'?lireScene(texte):texte,v=s.vue;
    if(h.scene.objets!==sauvegarde.objets&&!confirm('Remplacer la scène modifiée ? Tu pourras annuler cette action.'))return;
    h.changer(s);edition=false;selection=[];objetsGroupe.replaceChildren();restaurerVue(v);sauvegarde=s;return true;
  }
  function restaurerVue(v){
    t=v?.t||0;
    if(v){
      baseVue={az:v.az,el:v.el,pan:v.pan,mid:v.mid,zoom:v.zoom,diam:v.diam};
      $('soleilScene').value=v.soleil;$('fondScene').value=v.fond;$('tailleScene').value=v.largeur;
    }
    majScene(!v);
  }
  function construireLot(simuler,req=JSON.parse($('lotScene').value),vide=$('videScene').checked){
    $('bilanLot').textContent='';
    if(req?.action==='simuler'&&req.operation==='construire'&&!simuler)
      throw Error('Pour appliquer, utiliser l’action construire et retirer operation.');
    const depart=vide?{galbeScene:1,actif:0,objets:[]}:sceneCourante();
    const ordre=simuler&&req?.action==='construire'&&!Object.hasOwn(req,'operation')?
      {...req,action:'simuler',operation:'construire'}:req;
    const {scene,rapport}=construireScene(depart,ordre);
    if(rapport.applique){
      if(vide&&h.scene.objets!==sauvegarde.objets&&!confirm('Remplacer la scène modifiée ? Tu pourras annuler cette action.'))return;
      h.changer(scene);edition=false;selection=[];
      if(vide)objetsGroupe.replaceChildren();
      if(vide||req.vue)restaurerVue(req.vue);else majScene(true);
    }
    const bras=rapport.etapes.find(e=>e.action==='cinematique');
    const liaison=rapport.etapes.find(e=>e.action==='lier');
    $('bilanLot').textContent=(rapport.applique?'Construction':'Simulation')+' · '+rapport.etapes.length+' étapes · '+rapport.trianglesEvalues+' triangles'+
      (liaison?' · '+liaison.os+' os · '+liaison.chaines+' chaînes IK':'')+
      (bras?' · Bras · '+bras.cles+' clés · écart maximal aux clés '+bras.erreurAuxClesMm.toFixed(4)+' mm':'');
    return rapport.applique;
  }
  function chargerModele(modele){
    if(!construireLot(false,modele,true))return false;
    $('lotScene').value=JSON.stringify(modele,null,2);$('videScene').checked=true;
    return true;
  }
  clic('essaiLot',()=>construireLot(true));
  clic('validerLot',()=>construireLot(false));
  clic('ouvrirOrion',()=>chargerModele(/*ORION*/{}));
  clic('mesurerScene',()=>{
    const {rapport:r}=commandeMaillage(h.scene,{action:'mesurer',temps:t});
    const lignes=r.objets.map(m=>{
      const volume=m.volumeSigneMm3===null?'surface ouverte ou incohérente':fr(m.volumeSigneMm3)+' mm³';
      return creer('p',{},m.nom+' · '+fr(m.triangles)+' triangles · '+fr(m.aireMm2)+' mm² · '+volume);
    });
    $('mesuresScene').replaceChildren('À '+fr(t)+' s · '+fr(r.triangles)+' triangles',...lignes);
  });
  $('lotScene').oninput=$('videScene').onchange=()=>{$('bilanLot').textContent=''};
  clic('ouvrirAster',()=>restaurer($('aster').textContent));
  clic('ouvrirDepliage',()=>{
    if(!restaurer($('patronUV').textContent))return;
    fil=false;selection=[];$('margeUV').value=1;
    simulerOrdre(ordreDepliage());
  });
  clic('ouvrirTopologie',()=>{
    if(!restaurer($('topologie').textContent))return;
    fil=true;operationAretes.value='relier';$('segmentsPont').value=3;$('torsionPont').value=0;
    basculer('aretes');choisirAretes('bords');
    msg('Deux contours sélectionnés · P pour voir le pont · Relier pour le créer');
  });
  clic('ouvrirScene',()=>$('fichierScene').click());
  $('fichierScene').onchange=async e=>{
    const f=e.target.files[0];e.target.value='';if(!f)return;
    try{
      if(/\.glb$/i.test(f.name)){
        if(f.size>96*1024*1024)throw Error('GLB limité à 96 Mio.');
        const scene=await lireGLB(new Uint8Array(await f.arrayBuffer()));
        return faire(()=>restaurer(scene));
      }
      if(f.size>48*1024*1024)throw Error('Fichier limité à 48 Mio.');
      if(/\.ply$/i.test(f.name)){
        const {base,source}=piecePLY(new Uint8Array(await f.arrayBuffer()));
        return faire(()=>ajouter(base,f.name,source));
      }
      const stl=/\.stl$/i.test(f.name);
      const texte=stl?new Uint8Array(await f.arrayBuffer()):await f.text();
      faire(()=>{
        if(stl)return ajouter(lireSTL(texte),f.name);
        if(/\.obj$/i.test(f.name))return ajouter(lireOBJ(texte,true),f.name);
        if(/\.json$/i.test(f.name)){
          if(f.size>17*1024*1024)throw Error('Construction limitée à 17 Mio.');
          $('lotScene').value=texte;$('videScene').checked=true;$('lotScene').closest('details').open=true;
          const req=JSON.parse(texte);
          return construireLot(req?.action==='simuler',req);
        }
        if(/\.galbe$/i.test(f.name))return ajouter(fabriquer(texte,36),f.name);
        if(/\.galbe3d$/i.test(f.name)){
          const a=lireProjet(texte),m=transformer(a.mesh,a.pose,a.factors);
          return ajouter(m,a.name,{rgb:a.material.rgb,metal:a.material.metal,rough:a.material.rough});
        }
        restaurer(texte);
      });
    }catch(err){msg(err.message)}
  };
  clic('versAtelier',()=>{
    const m=h.evaluer(t).find(x=>x.id===h.scene.actif);
    if(!chargerMaillage(m.nom+'.obj',preparer(m.pos,m.faces,true)))return;
    regler('metal',m.metal*100);regler('rough',m.rough*100);teinter(m.rgb);changerMode('sculpt');boite.close();
  });
  clic('filmerScene',()=>{
    video=reunirScene(h.evaluer(t));
    const cadre=$('plateauFilm');
    const charger=()=>{if(video)cadre.contentWindow.importerDepuisScene(video)};
    if(cadre.contentWindow.importerDepuisScene)charger();else cadre.addEventListener('load',charger,{once:true});
    $('cinema').click();
  });
  $('imageScene').onclick=invalider;
  $('photoScene').onclick=()=>{
    if($('photoScene').textContent==='Annuler'){invalider();msg('Calcul annulé');return}
    faire(()=>{
      const m=reunirScene(h.evaluer(t)),w=+$('tailleScene').value,y=Math.round(w*.75);
      const recul=Math.hypot(...m.size)+Math.hypot(...m.mid.map((x,k)=>x-baseVue.mid[k]))+baseVue.diam;
      const {plateau}=h.scene;
      const cam=plateau?.camera?cameraPerspective(w,y,cameraAuTemps(plateau.camera,t)):projection(w,y,baseVue,baseVue.mid,baseVue.diam,recul);
      const tracer=creerRendu(m,cam,{plateau,light:+$('soleilScene').value*Math.PI/180,background:$('fondScene').value,samples:4});
      const c=creer('canvas',{width:w,height:y}),ctx=c.getContext('2d'),numero=++enCours;
      let j=0;
      $('photoScene').textContent='Annuler';
      function calcul(){
        if(enCours!==numero)return;
        try{
          const fin=Math.min(y,j+6);
          ctx.putImageData(new ImageData(tracer(j,fin),w,fin-j),0,j);j=fin;
          msg('Rendu · '+Math.round(100*j/y)+' %');
          if(j<y)return requestAnimationFrame(calcul);
          c.toBlob(b=>{
            if(enCours!==numero)return;
            $('photoScene').textContent='Rendu PNG';
            if(!b)return msg('Échec de l’encodage PNG.');
            const url=URL.createObjectURL(b);
            $('imageScene').onload=()=>URL.revokeObjectURL(url);
            $('imageScene').src=url;$('imageScene').hidden=false;fichier(b,'png');
            msg('Image calculée · Clique dessus pour revenir.');
          });
        }catch(e){invalider();msg(e.message)}
      }
      requestAnimationFrame(calcul);
    });
  };
  for(const id of ['soleilScene','fondScene','tailleScene'])$(id).onchange=()=>faire(()=>{});
  function pointer(e){
    const r=surface.getBoundingClientRect();
    return [(e.clientX-r.left)*surface.width/r.width,(e.clientY-r.top)*surface.height/r.height];
  }
  function elementPointe(e){
    const [x,y]=pointer(e),w=surface.width,r=Math.ceil((e.pointerType==='touch'?12:6)*outil.dpi);
    let id=-1,distance=r*r;
    for(let j=Math.max(0,Math.floor(y-r));j<=Math.min(surface.height-1,y+r);j++)
      for(let i=Math.max(0,Math.floor(x-r));i<=Math.min(w-1,x+r);i++){
        const d=(x-i)**2+(y-j)**2,cible=outil.cibles[j*w+i];
        if(cible&&d<=distance){distance=d;id=cible-1}
      }
    return id;
  }
  function annulerGeste(){
    if(trait?.id!==undefined){
      trait.points.length=trait.debut;
      delete trait.id;dessinerTrait();reglerAretes();
    }
    if(!appui)return;
    const a=appui;appui=null;
    if(a.avant)selection=a.avant;
    baseVue=a.origine;
    if(surface.hasPointerCapture(a.id))surface.releasePointerCapture(a.id);
    actualiser();
  }
  surface.onpointerdown=e=>{
    if(!geom||appui||!e.isPrimary)return;
    stop();invalider();if(!apercuAretes)msg('');surface.focus({preventScroll:true});surface.setPointerCapture(e.pointerId);
    if(trait?.origine){
      if(e.button===0){trait.id=e.pointerId;trait.debut=trait.points.length;pointTrait(pointer(e),2)}
      return;
    }
    const rail=edition==='aretes'&&operationAretes.value==='glisser'&&!deplacer&&!e.shiftKey&&!e.altKey;
    const i=elements()&&(!apercuAretes||rail)&&e.button===0?elementPointe(e):-1;
    const glisser=elements()&&!apercuAretes&&e.button===0&&!e.shiftKey&&!e.altKey&&(i>=0||deplacer&&selection.length);
    appui={id:e.pointerId,x:e.clientX,y:e.clientY,origine:baseVue,pan:e.shiftKey||e.button===2,
      rail:rail&&i>=0&&(!apercuAretes||selection.includes(i)),
      deplace:false,glisser,i,cam:camScene,sx:surface.width/surface.clientWidth,sy:surface.height/surface.clientHeight};
  };
  surface.oncontextmenu=e=>e.preventDefault();
  function suivreArete(a,dx,dy){
    if(!a.directions){
      a.avant=selection;
      if(!selection.includes(a.i))selection=[a.i];
      const initial=apercuAretes?.rapport.facteur||0;
      quitterApercu();
      const ctx=quadsBoucles(actif().base),p=a.source=geom.palette.find(m=>m.id===h.scene.actif).pos;
      const A=topo.aretes[2*a.i],B=topo.aretes[2*a.i+1];
      const milieu=(i,j)=>a.cam.projeter([0,1,2].map(k=>(p[3*i+k]+p[3*j+k])/2));
      const [x,y]=milieu(A,B);
      a.directions=[];a.depart=[0,0];
      for(const signe of [1,-1]){
        let rails;
        try{rails=railsGlissement(ctx,selection,signe).rails}
        catch(err){if(signe===-1&&!a.directions.length)throw err;continue}
        const cible=new Map(rails),[u,v]=milieu(cible.get(A),cible.get(B));
        if(signe*initial>0)a.depart=[(u-x)*Math.abs(initial),(v-y)*Math.abs(initial)];
        a.directions.push({rails,signe,x:u-x,y:v-y});
      }
    }
    // Projeter le déplacement depuis la base sur les deux côtés possibles du milieu de l’arête.
    const u=a.depart[0]+dx*a.sx,v=a.depart[1]+dy*a.sy;
    let meilleur=Infinity,choix;
    for(const d of a.directions){
      const {x,y}=d,n=x*x+y*y;
      if(n<4)continue;
      const f=Math.min(.99,Math.max(0,(x*u+y*v)/n)),ecart=(u-x*f)**2+(v-y*f)**2;
      if(ecart<meilleur){meilleur=ecart;choix=d;a.course=d.signe*Math.round(f*100)}
    }
    if(!choix)throw Error('Glissement vu de bout. Tourner la vue ou utiliser le curseur.');
    for(const [i,j] of choix.rails)for(let k=0;k<3;k++){
      const p=a.source[3*i+k];
      geom.pos[outil.offset+3*i+k]=p+(a.source[3*j+k]-p)*Math.abs(a.course)/100;
    }
    msg('Glissement · '+a.course+' % · Relâcher pour prévisualiser');
  }
  function glissement(a,dx,dy){
    if(!a.avant){
      a.avant=selection;
      if(a.i>=0&&!selection.includes(a.i))selection=[a.i];
      a.ids=sommetsElements(topo,edition,selection);
      a.axes=axesElements(h.scene,t);
      a.source=geom.palette.find(m=>m.id===h.scene.actif).pos;
    }
    const d=deltaElements(h.scene,t,a.cam,dx*a.sx,dy*a.sy,$('axeElement').value,a.axes);
    const monde=[0,1,2].map(j=>d[0]*a.axes[0][j]+d[1]*a.axes[1][j]+d[2]*a.axes[2][j]);
    // Seule la copie de dessin change en cours de glissement. La base reste intacte jusqu'au relâchement.
    for(const i of a.ids)for(let k=0;k<3;k++){
      const j=3*i+k;
      geom.pos[outil.offset+j]=a.source[j]+monde[k];
    }
    a.delta=d;a.dx=dx;a.dy=dy;
    msg('Δ XYZ · '+d.map(fr).join(' / ')+' mm · Échap pour annuler');
  }
  surface.onpointermove=e=>{
    if(trait?.origine){
      if(e.isPrimary)pointTrait(pointer(e),trait.id===e.pointerId?16:0);
      return;
    }
    const a=appui;
    if(!a||e.pointerId!==a.id)return;
    const dx=e.clientX-a.x,dy=e.clientY-a.y;
    if(Math.hypot(dx,dy)<3&&!a.deplace)return;
    a.deplace=true;
    const v=a.origine,k=a.sx/a.cam.unit;
    if(a.pan)baseVue={...v,pan:[v.pan[0]+dx*k,v.pan[1]+dy*k]};
    else if(a.rail){
      try{suivreArete(a,dx,dy)}catch(err){annulerGeste();msg(err.message);return}
    }else if(a.glisser){
      try{glissement(a,dx,dy)}catch(err){annulerGeste();msg(err.message);return}
    }else if(deplacer&&!elements()){
      const o=actif();
      if(!o?.visible||o.parent){msg('Pour le glissement, sélectionner un objet racine visible.');return}
      const p=poseScene(o,t).p.map((x,i)=>x+k*(dx*a.cam.droite[i]-dy*a.cam.haut[i]));
      try{
        const objets=h.scene.objets.map(x=>x.id===o.id?{...o,p,cles:[]}:x);
        geom=reunirScene(evaluerScene({...h.scene,objets},t,edition?o.id:0),o.id,selection);
        a.p=p;
      }catch(err){annulerGeste();msg(err.message);return}
    }else baseVue={...v,az:v.az-dx*.008,el:Math.max(-Math.PI/2,Math.min(Math.PI/2,v.el+dy*.008))};
    dessiner(true);
  };
  surface.onpointerup=e=>{
    if(trait?.id===e.pointerId){pointTrait(pointer(e),4);terminerTrait();return}
    const a=appui;
    if(!a||e.pointerId!==a.id||!geom)return;
    appui=null;
    if(a.rail&&a.deplace){
      actualiser();
      if(!a.course){msg('Glissement nul. Tirer vers l’autre côté.');return}
      curseur.value=facteur.value=a.course;$('testerAretes').click();return;
    }
    if(a.delta){
      msg('');
      try{
        if(a.delta.some(v=>v))appliquerDelta(a.delta);
        else actualiser();
      }catch(err){selection=a.avant;actualiser();msg(err.message)}
      return;
    }
    if(a.p)return faire(()=>changerPose({p:a.p}));
    if(a.deplace)return dessiner();
    if(e.button!==0||apercuAretes)return;
    if(elements()){
      if(edition==='aretes'&&a.i>=0&&e.altKey)return faire(()=>choisirAretes(e.shiftKey?'anneau':'boucle',a.i));
      if(a.i<0){if(!e.shiftKey)selection=[]}
      else selection=e.shiftKey?(selection.includes(a.i)?selection.filter(i=>i!==a.i):[...selection,a.i]):[a.i];
      actualiser();return;
    }
    const [x,y]=pointer(e),hit=piquer(geom,camScene.rayon(x,y));
    if(!hit){if(edition){selection=[];actualiser()}return}
    const k=geom.indices[hit.face],o=geom.palette[k];
    if(!edition||o.id!==h.scene.actif)return faire(()=>choisir(o.id));
    const i=hit.face-geom.debuts[k];
    selection=e.shiftKey?(selection.includes(i)?selection.filter(j=>j!==i):[...selection,i]):[i];
    actualiser();
  };
  surface.onpointercancel=surface.onlostpointercapture=e=>{if(e.pointerId===appui?.id||e.pointerId===trait?.id)annulerGeste()};
  addEventListener('blur',annulerGeste);
  surface.onwheel=e=>{
    e.preventDefault();if(appui)return;
    invalider();baseVue={...baseVue,zoom:Math.min(30,Math.max(.04,baseVue.zoom*Math.exp(-e.deltaY*.001)))};
    dessiner();
  };
  addEventListener('resize',()=>{if(boite.open)dessiner()});
  boite.addEventListener('keydown',e=>{
    e.stopPropagation();
    const mod=e.ctrlKey||e.metaKey,k=e.key.toLowerCase();
    if(appui&&k==='escape'){e.preventDefault();annulerGeste();msg('Déplacement annulé.');return}
    if((apercuAretes||trait)&&k==='escape'){e.preventDefault();quitterApercu();finTrait();msg('');return}
    if(elements()&&!appui?.rail&&!mod&&'xyz'.includes(k)&&k.length===1&&!e.target.matches('input,select,textarea')){
      e.preventDefault();
      const axe=$('axeElement');
      axe.value=axe.value===k?'':k;
      if(appui?.glisser&&appui.deplace){
        try{glissement(appui,appui.dx,appui.dy);dessiner(true)}catch(err){annulerGeste();msg(err.message)}
      }else dessiner();
      return;
    }
    if(appui){e.preventDefault();return}
    if(mod&&k==='s'){e.preventDefault();$('sauverScene').click();return}
    if(e.target.matches('input:not(#axeTemps),select,textarea'))return;
    if(!mod&&!e.altKey&&k==='u'&&actif()?.visible){
      e.preventDefault();$('testerDepliage').click();return;
    }
    if(trait?.origine&&e.target===surface&&!mod&&(k.startsWith('arrow')||k===' ')){
      e.preventDefault();
      const {width:w,height:h}=surface,[x,y]=trait.viseur||[w/2,h/2],pas=(e.shiftKey?10:1)*w/surface.clientWidth;
      const dx=(k==='arrowright')-(k==='arrowleft'),dy=(k==='arrowdown')-(k==='arrowup');
      pointTrait([Math.max(0,Math.min(w,x+dx*pas)),Math.max(0,Math.min(h,y+dy*pas))],k===' '?2:0);
      return;
    }
    if(trait?.origine&&!mod&&(k==='backspace'||k==='enter')){
      e.preventDefault();$(k==='backspace'?'retirerCouteau':'testerAretes').click();return;
    }
    const raccourci={b:'biseauter',r:'couper',s:'glisser',p:'relier',k:'decouper'}[k];
    if(edition==='aretes'&&!mod&&!e.altKey&&raccourci){
      e.preventDefault();operationAretes.value=raccourci;operationAretes.onchange();
      if(k==='k')return;
      surface.focus({preventScroll:true});
      if(!$('testerAretes').disabled)$('testerAretes').click();
      else msg(k==='p'?'Choisis une arête de chaque bord.':'Choisis d’abord une arête.');
      return;
    }
    if(apercuAretes&&e.target===surface&&k==='enter'){
      e.preventDefault();$(apercuUV()?'deplierUV':'validerAretes').click();return;
    }
    if(!mod&&k.startsWith('arrow')){
      e.preventDefault();
      return faire(()=>{
        if(k==='arrowleft'||k==='arrowright'){
          const sens=k==='arrowright'?1:-1;
          return e.shiftKey?allerScene(sens>0?10:0):imageSuivante(sens);
        }
        const cles=actif()?.cles||[];
        const cle=k==='arrowup'?cles.find(c=>c.t>t+.00001):cles.findLast(c=>c.t<t-.00001);
        if(cle)allerScene(cle.t);
      });
    }
    if(!mod&&k==='escape'&&lectureScene){e.preventDefault();stop();return}
    if(!mod&&k==='escape'&&deplacer){e.preventDefault();$('translationScene').click();return}
    const id=mod?({z:e.shiftKey?'redoScene':'undoScene',y:'redoScene',d:'dupScene'})[k]:
      ({0:'objetScene',1:'sommetsScene',2:'aretesScene',3:'facesScene','.':'focusScene',g:'translationScene',z:'filScene',home:'fitScene',delete:edition?null:'supprScene',a:edition?'toutScene':null})[k];
    if(id){e.preventDefault();$(id).click()}
  });
}
