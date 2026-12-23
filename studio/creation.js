// Les outils partagent une géométrie au repos et une unique caméra orthographique.
let mode='model', baseMesh, version=0, modifie=false;
let cles=[], temps=0, lecture=false, horloge=0, depart=0;
let objet=identite(), job=null, attente=0, pngFinal=null;
let posesPassees=[], posesFutures=[];
let etats=[], indexEtat=0, trait=null, tourner=false, outil='relief';
const rad=Math.PI/180;
function identite(){return {rot:[0,0,0],pos:[0,0,0],scale:1};}
function poseCourante(){return {az,el,zoom,pan:[...pan],rot:[...objet.rot],pos:[...objet.pos],scale:objet.scale};}
function poseVue(){return mode==='anim'||mode==='render'?poseCourante():{az,el,zoom,pan,...identite()};}
function cameraPour(w,h,p,m){
  const distance=Math.hypot(...m.mid.map((v,k)=>v-cam.mid[k]))+Math.hypot(...m.size)+cam.size[0];
  return projection(w,h,p,cam.mid,cam.size[0],distance);
}
function sculpte(){return !!mesh&&mesh!==baseMesh;}
function boutonsHistorique(){
  const boutons=(avant,apres)=>{$('undo').disabled=!avant;$('redo').disabled=!apres;};
  if(mode==='sculpt') boutons(indexEtat,indexEtat+1<etats.length);
  else if(mode==='anim') boutons(posesPassees.length,posesFutures.length);
  else if(mode==='model'&&!sculpte()) boutons(externe||at,!externe&&at<hist.length-1);
  else boutons(false,false);
}
function interfaceMode(){
  const model=mode==='model', sc=mode==='sculpt', lock=sculpte();
  for(const b of document.querySelectorAll('[data-mode]')) presser(b,b.dataset.mode===mode);
  for(const box of document.querySelectorAll('[data-panel]')) box.hidden=box.dataset.panel!==mode;
  $('modelLeft').hidden=!model;$('modelRight').hidden=!model;
  $('toolbox').hidden=model;$('inspector').hidden=model;
  $('construction').inert=$('modelRight').inert=lock;
  $('locked').hidden=!lock;
  $('timeline').hidden=mode!=='anim';
  $('move').hidden=!model||lock;$('wire').hidden=mode==='render';
  $('move').disabled=!deplacementPossible()||lock;
  $('brushCursor').hidden=true;
  view.style.cursor=sc&&!tourner?'crosshair':'';
  $('aide').textContent={
    model:'Glisser pour tourner · Maj pour décaler la vue · G pour déplacer le solide',
    sculpt:tourner?'Glisser pour tourner':'Glisser pour sculpter · Alt pour tourner · Maj pour déplacer la vue',
    anim:'Espace pour lire · Glisser pour régler la caméra',
    render:'Glisser pour orienter la caméra'
  }[mode];
  boutonsHistorique();
}
function changerMode(next){
  arreter();finTrait();annulerCalcul();
  drag=null;doigts.clear();mode=next;mouvement(false);
  if(mode==='render') {wire=false;presser($('wire'),false);}
  $('preview').hidden=true;
  interfaceMode();actualiserPiste();redraw();
}
for(const b of document.querySelectorAll('[data-mode]')) b.onclick=()=>changerMode(b.dataset.mode);
function remplacerProjet(){
  if(modifie&&!confirm('Ouvrir une autre pièce abandonnera les modifications du projet. Continuer ?')) return false;
  changerMode('model');modifie=false;cles=[];temps=0;objet=identite();
  posesPassees=[];posesFutures=[];baseMesh=mesh;
  interfaceMode();return true;
}
addEventListener('beforeunload',e=>{
  if(modifie){e.preventDefault();e.returnValue=true;}
});
function initialiserMaillage(base,actif=base){
  baseMesh=base;mesh=actif;mesh.version=++version;
  etats=[{pos:base.pos,faces:base.faces}];indexEtat=0;
  if(actif!==base) memoriser();
  interfaceMode();densite();
}
function avertir(err){$('error').textContent=err.message||String(err);}
function curseur(e){
  const r=view.getBoundingClientRect(), c=$('brushCursor');
  c.hidden=tourner||e.altKey||e.shiftKey||!!e.button&&e.button>0||!!drag&&drag!=='brosse';
  c.style.left=e.clientX-r.left+'px';c.style.top=e.clientY-r.top+'px';
  c.style.width=c.style.height=2*+$('radius').value+'px';
}
view.onpointerleave=()=>$('brushCursor').hidden=true;
function plage(id,titre,min,max,pas,initial,unite,callback){
  const out=creer('output',{});
  const input=creer('input',{id,type:'range',min,max,step:pas,value:initial,'aria-label':titre});
  const afficher=()=>out.value=fr(input.valueAsNumber)+unite;
  input.oninput=()=>{afficher();callback?.();};afficher();
  return creer('label',{className:'range'},titre,out,input);
}
function choix(titre,ligne){
  return creer('button',{},creer('span',{},creer('b',{textContent:titre}),creer('small',{textContent:ligne})));
}
const brosses=[
  ['relief','Relief','Faire ressortir la surface','M1 18C7 18 7 11 13 11S19 18 25 18M13 8V1M9 5L13 1L17 5'],
  ['creux','Creux','Enfoncer la matière','M1 14C7 14 7 21 13 21S19 14 25 14M13 2V12M9 8L13 12L17 8'],
  ['lisser','Lisser','Adoucir les aspérités','M1 9L6 4L11 10L16 4L21 8L25 5M1 18Q7 15 13 18T25 18'],
  ['pincer','Pincer','Resserrer les détails','M1 12H10M6 8L10 12L6 16M25 12H16M20 8L16 12L20 16M13 5V19'],
  ['gonfler','Gonfler','Augmenter le volume en suivant la courbure','M2 19C2 4 24 4 24 19M13 8V1M5 11L1 6M21 11L25 6'],
  ['pli','Pli','Creuser un sillon et rapprocher ses bords','M1 10Q8 7 11 12L13 22L15 12Q18 7 25 10M13 1V9'],
  ['aplatir','Aplatir','Former une zone plane','M1 20L7 13H19L25 20M4 9H22M13 1V7']
];
for(const [id,titre,texte,path] of brosses){
  const b=choix(titre,texte);
  const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
  icon.setAttribute('viewBox','0 0 26 26');icon.setAttribute('aria-hidden','true');
  const traitIcone=document.createElementNS(icon.namespaceURI,'path');traitIcone.setAttribute('d',path);
  icon.append(traitIcone);b.prepend(icon);b.dataset.brush=id;
  b.onclick=()=>{
    outil=id;if(tourner)$('rotateTool').click();
    for(const n of $('brushes').children) presser(n,n===b);
    $('brushNote').textContent='';
  };
  presser(b,id===outil);$('brushes').append(b);
}
$('brushSettings').append(plage('radius','Rayon',8,160,1,55,' px'),plage('strength','Intensité',1,100,1,38,' %'));
$('rotateTool').onclick=()=>{tourner=!tourner;presser($('rotateTool'),tourner);interfaceMode();};
function densite(){
  const n=mesh.faces.length/3;
  $('density').textContent=fr(n)+' triangles. '+(n>50000?'Subdivision limitée à 200 000 triangles.':'Après subdivision, '+fr(n*4)+' triangles.');
  $('subdivide').disabled=n>50000;
  $('resetSculpt').disabled=!sculpte();
}
function memoriser(){
  etats.splice(indexEtat+1,Infinity,{pos:mesh.pos,faces:mesh.faces});
  // Les coups partagent les indices. Le budget borne aussi le coût de plusieurs subdivisions.
  let octets=0;
  for(let i=etats.length-1;i>=0;i--){
    octets+=etats[i].pos.byteLength+etats[i].faces.byteLength;
    if((octets>64*1024*1024||etats.length-i>40)&&i<etats.length-2){etats.splice(0,i+1);break;}
  }
  indexEtat=etats.length-1;
}
function remplacerSurface(m){
  mesh=m;mesh.version=++version;modifie=true;
  $('error').textContent='';mesurer();densite();
}
function historiqueSculpt(n){
  finTrait();
  const cible=etats[indexEtat+n];if(!cible)return;
  indexEtat+=n;
  remplacerSurface(cible.pos===baseMesh.pos?baseMesh:preparer(cible.pos,cible.faces,true));
  interfaceMode();
}
function debutTrait(e){
  $('brushNote').textContent='';
  if(mesh.faces.length>600000||mesh.pos.length>900000){
    $('brushNote').textContent='Réduis le maillage avant sculpture (200 000 triangles maximum).';return;
  }
  trait={version:mesh.version};peindre(e);
}
function peindre(e){
  if(!trait)return;
  curseur(e);
  const r=view.getBoundingClientRect(), x=e.clientX-r.left, y=e.clientY-r.top;
  const px=+$('radius').value, dx=x-(trait.x??x), dy=y-(trait.y??y), distance=Math.hypot(dx,dy);
  if(trait.x!==undefined&&distance<Math.max(2,px*.13))return;
  trait.x=x;trait.y=y;
  try{
    const pose=poseVue(), monde=transformer(mesh,pose,facteurs), p=cameraPour(r.width,r.height,pose,monde);
    const force=+$('strength').value/100*(e.pointerType==='pen'&&e.pressure?e.pressure:1);
    // Interpoler les événements espacés, avec un budget borné sur les grandes pièces.
    const pas=Math.max(1,Math.min(mesh.faces.length>150000?2:8,Math.ceil(distance/(px*.42))));
    const surface={pos:monde.pos,faces:monde.faces,mid:monde.mid};
    let contact=false;
    for(let i=pas-1;i>=0;i--){
      const impact=piquer(surface,p.rayon(x-dx*i/pas,y-dy*i/pas));
      if(!impact)continue;
      contact=true;
      surface.pos=sculpter(surface,impact,px/p.unit,force,outil,$('mirror').checked)??surface.pos;
    }
    if(surface.pos===monde.pos){
      $('brushNote').textContent=contact?'Agrandis le pinceau ou subdivise pour obtenir plus de sommets.':'Place le pinceau sur la surface.';
      return;
    }
    // Annuler l'échelle autour du nouveau centre garde le pinceau rond même sur une pièce étirée.
    const pos=surface.pos;
    if(monde!==mesh){
      const {mid}=bornes(pos,true);
      for(let i=0;i<pos.length;i++){const k=i%3;pos[i]=mid[k]+(pos[i]-mid[k])/facteurs[k];}
    }
    if(pos.some(v=>!Number.isFinite(v)||Math.abs(v)>1e6)) throw Error('Déformation hors limites.');
    remplacerSurface(preparer(pos,mesh.faces,true));$('brushNote').textContent='';
  }catch(err){$('brushNote').textContent=err.message;}
}
function finTrait(){
  if(trait&&trait.version!==mesh.version){memoriser();interfaceMode();}
  trait=null;
}
$('subdivide').onclick=()=>{
  try{
    const {pos,faces}=subdiviser(mesh);
    remplacerSurface(preparer(pos,faces,true));memoriser();interfaceMode();$('brushNote').textContent='';
  }catch(err){avertir(err);}
};
$('resetSculpt').onclick=()=>{remplacerSurface(baseMesh);memoriser();interfaceMode();};

// Une piste pour la pièce entière. L'édition d'une pose ne touche la piste qu'à la pose d'une clé.
const duree=()=>Math.min(8,Math.max(1,Math.round(+$('duration').value||1)));
const poseChamps=[];
for(const [type,nom,coef,min,max] of [['rot','Rotation (°)',1/rad,-3600,3600],['pos','Position (mm)',1,-1e6,1e6],['scale','Échelle (%)',100,5,1000]]){
  const groupe=creer('div',{className:type==='scale'?'':'grid'});
  for(let k=0;k<(type==='scale'?1:3);k++){
    const axis=type==='scale'?'':'XYZ'[k];
    const input=creer('input',{id:type+axis,type:'number',step:'any',min,max,'aria-label':nom+' '+axis});
    const lire=()=>input.value=Math.round((axis?objet[type][k]:objet.scale)*coef*100)/100;
    input.oninput=()=>{
      if(!input.value||!input.validity.valid)return;
      arreter();modifie=true;
      if(axis) objet[type][k]=input.valueAsNumber/coef;else objet.scale=input.valueAsNumber/coef;
      redraw();
    };
    input.onchange=lire;poseChamps.push(lire);
    groupe.append(creer('label',{},axis||nom,input));
  }
  if(type!=='scale') $('poseFields').append(creer('h2',{textContent:nom}));
  $('poseFields').append(groupe);
}
function afficherTemps(){
  $('time').value=temps;$('timeText').textContent=fr(temps)+' / '+duree()+' s';
  const surCle=cles.some(k=>Math.abs(k.t-temps)<.00001);
  $('removeKey').disabled=!surCle;
  $('setKey').textContent=surCle?'Mettre à jour la clé':'Ajouter une clé';
  for(const n of document.querySelectorAll('[data-t]')) presser(n,Math.abs(+n.dataset.t-temps)<.00001);
  for(const lire of poseChamps)lire();
}
function actualiserPiste(){
  $('time').max=duree();$('keys').replaceChildren();$('keylist').replaceChildren();
  cles.forEach((c,i)=>{
    const label='Clé '+(i+1)+' · '+fr(c.t)+' s',go=()=>{arreter();allerTemps(c.t);};
    const b=creer('button',{title:label,'aria-label':label,textContent:'◆',onclick:go});
    b.dataset.t=c.t;b.style.left=c.t/duree()*100+'%';$('keys').append(b);
    const ligne=creer('button',{onclick:go},'◆  '+(i+1),creer('span',{textContent:fr(c.t)+' s'}));
    ligne.dataset.t=c.t;$('keylist').append(ligne);
  });
  if(!cles.length)$('keylist').append(creer('p',{className:'hint',textContent:'Ajoute une clé au début et une autre à la fin, ou choisis un mouvement.'}));
  $('play').disabled=$('movie').disabled=cles.length<2;
  $('clearKeys').disabled=!cles.length;
  $('movieInfo').textContent=(duree()*+$('fps').value)+' images · '+($('movieQuality').value==='ray'?'Lancer de rayons, calcul plus long.':'Aperçu sur fond transparent.');
  afficherTemps();boutonsHistorique();
}
function appliquerPose(p){
  if(!p)return;
  az=p.az;el=p.el;pan=[...p.pan];zoom=p.zoom;
  objet={rot:[...p.rot],pos:[...p.pos],scale:p.scale};
}
function allerTemps(t){
  temps=Math.min(duree(),Math.max(0,t));
  appliquerPose(interpoler(cles,temps,$('easing').value));
  afficherTemps();redraw();
}
function arreter(){
  if(!lecture)return;
  lecture=false;clearTimeout(horloge);$('play').textContent='Lecture';redraw();
}
function jouer(){
  if(lecture)return arreter();
  if(cles.length<2||job)return;
  if(temps>=duree())temps=0;
  lecture=true;depart=performance.now()-temps*1000;$('play').textContent='Pause';
  function tick(){
    if(!lecture)return;
    const t=(performance.now()-depart)/1000;
    if(t>=duree()&&!$('loop').checked){arreter();allerTemps(duree());return;}
    allerTemps(t%duree());horloge=setTimeout(tick,1000/30);
  }
  tick();
}
function piste(){return {cles,temps,pose:poseCourante(),duree:+$('time').max,easing:$('easing').value};}
function retenirPiste(){
  arreter();posesPassees.push(piste());if(posesPassees.length>50) posesPassees.shift();
  posesFutures=[];modifie=true;
}
function historiqueAnim(n){
  arreter();
  const etat=(n===-1?posesPassees:posesFutures).pop();if(!etat)return;
  (n===-1?posesFutures:posesPassees).push(piste());
  cles=etat.cles;temps=etat.temps;$('duration').value=etat.duree;$('easing').value=etat.easing;
  appliquerPose(etat.pose);modifie=true;actualiserPiste();redraw();
}
$('play').onclick=jouer;
$('start').onclick=()=>{arreter();allerTemps(0);};
$('time').oninput=()=>{arreter();allerTemps(+$('time').value);};
$('setKey').onclick=$('recordKey').onclick=()=>{
  arreter();
  const t=cles.find(k=>Math.abs(k.t-temps)<.00001)?.t??Math.round(temps*100)/100;
  const autres=cles.filter(k=>Math.abs(k.t-t)>.00001);
  if(autres.length>=128)return avertir(Error('128 clés maximum.'));
  retenirPiste();temps=t;cles=[...autres,{t,...poseCourante()}].sort((a,b)=>a.t-b.t);
  actualiserPiste();
};
$('removeKey').onclick=()=>{retenirPiste();cles=cles.filter(k=>Math.abs(k.t-temps)>.00001);allerTemps(temps);actualiserPiste();};
$('clearKeys').onclick=()=>{retenirPiste();cles=[];temps=0;actualiserPiste();};
$('resetPose').onclick=()=>{arreter();objet=identite();modifie=true;afficherTemps();redraw();};
$('duration').onchange=()=>{
  const avant=+$('time').max, apres=duree();$('duration').value=apres;
  if(avant===apres)return;
  retenirPiste();cles=cles.map(k=>({...k,t:k.t*apres/avant}));temps=temps*apres/avant;
  actualiserPiste();
};
$('easing').onchange=()=>{arreter();modifie=true;allerTemps(temps);};
$('fps').onchange=$('movieQuality').onchange=$('movieWidth').onchange=$('loop').onchange=()=>{
  modifie=true;actualiserPiste();
};
function mouvementAuto(tour){
  retenirPiste();
  const p=poseCourante(), base=p.rot[2]%(Math.PI*2);
  $('easing').value=tour?'linear':'smooth';
  cles=(tour?[0,1]:[0,.5,1]).map(u=>{
    const f=u===.5?1:0;
    return {...p,t:u*duree(),rot:[p.rot[0]+f*.22,p.rot[1]-f*.16,base+(tour?2*Math.PI*u:0)],
      pos:[p.pos[0],p.pos[1],p.pos[2]+f*cam.size[0]*.15]};
  });
  allerTemps(0);actualiserPiste();
}
$('turntable').onclick=()=>mouvementAuto(true);
$('float').onclick=()=>mouvementAuto(false);

// Rendu par bandes. Chaque tâche garde sa propre image jusqu'à la fin du calcul.
const matieres=[
  ['Terre cuite',[212,94,58],0,65],['Porcelaine',[233,232,218],0,22],
  ['Cuivre',[219,127,78],95,21],['Titane',[164,183,198],90,32],
  ['Émail céladon',[73,182,156],15,17],['Obsidienne',[46,54,69],68,14]
];
const htmlColor=rgb=>'#'+rgb.map(v=>v.toString(16).padStart(2,'0')).join('');
function teinter(rgb){
  color=rgb.slice();$('tint').value=htmlColor(color);
  Array.from($('swatches').children,(b,i)=>presser(b,htmlColor(paint[i][1])===$('tint').value));
  indiquerMatiere();
}
function indiquerMatiere(){
  Array.from($('materials').children,(b,i)=>{
    const [,rgb,metal,rough]=matieres[i];
    presser(b,htmlColor(rgb)===$('tint').value&&metal===+$('metal').value&&rough===+$('rough').value);
  });
}
function regler(id,v){
  const n=$(id);n.value=v;
  if(n.type==='range')n.parentElement.querySelector('output').value=fr(+n.value)+n.parentElement.dataset.unite;
}
function param(parent,id,texte,min,max,defaut,unite){
  const item=plage(id,texte,min,max,1,defaut,unite,()=>{indiquerMatiere();modifie=true;redraw();});
  item.dataset.unite=unite;$(parent).append(item);
}
param('surface','metal','Métal',0,100,10,' %');
param('surface','rough','Rugosité',5,100,28,' %');
param('lights','light','Direction',-180,180,-35,'°');
param('lights','soft','Diffusion',0,100,55,' %');
const expo=plage('exposure','Exposition',-2,2,.1,0,' IL',()=>{modifie=true;redraw();});
expo.dataset.unite=' IL';$('lights').append(expo);
for(const [nom,rgb,metal,rough] of matieres){
  const b=choix(nom,'Métal '+metal+' % · Rugosité '+rough+' %');
  const boule=creer('span',{className:'sample'});boule.style.setProperty('--paint',htmlColor(rgb));b.prepend(boule);
  b.onclick=()=>{regler('metal',metal);regler('rough',rough);teinter(rgb);modifie=true;redraw();};
  $('materials').append(b);
}
$('tint').oninput=()=>{teinter($('tint').value.slice(1).match(/../g).map(s=>parseInt(s,16)));modifie=true;redraw();};
for(const id of ['backdrop','ratio','resolution','samples'])$(id).onchange=()=>{modifie=true;redraw();};
function matiere(){
  return {rgb:color.slice(),metal:+$('metal').value/100,rough:+$('rough').value/100,
    soft:+$('soft').value/100,light:+$('light').value*rad,exposure:+$('exposure').value,background:$('backdrop').value};
}
function optionsSortie(){
  return {ratio:+$('ratio').value,width:+$('resolution').value,samples:+$('samples').value,
    fps:+$('fps').value,movieWidth:+$('movieWidth').value,quality:$('movieQuality').value};
}
function bloquerFilm(oui){
  for(const n of document.querySelectorAll('header,#modes,nav,#timeline,#inspector [data-panel],.tools')) n.inert=oui;
  document.body.classList.toggle('busy',oui);
}
function annulerCalcul(){
  clearTimeout(attente);
  if(job?.movie)bloquerFilm(false);
  job=null;$('progressBox').hidden=true;$('renderNow').disabled=false;
}
$('cancel').onclick=()=>{annulerCalcul();$('renderNote').textContent='Calcul annulé.';};
function programmerApercu(){
  annulerCalcul();$('preview').hidden=true;pngFinal=null;$('png').disabled=true;
  $('renderNote').textContent='Aperçu en préparation…';
  if(!drag&&mesh&&valide)attente=setTimeout(()=>calcul(false,true),280);
}
const pauseCalcul=()=>new Promise(resolve=>setTimeout(resolve,0));
const enPNG=c=>new Promise((resolve,reject)=>c.toBlob(blob=>blob?resolve(blob):reject(Error('Encodage PNG impossible.')),'image/png'));
async function calcul(movie,apercu=false){
  if(!valide||!mesh||(movie?mode!=='anim'||cles.length<2:mode!=='render'))return;
  arreter();annulerCalcul();
  const tache=job={movie}, o=optionsSortie(), options=matiere();
  const w=movie?o.movieWidth:apercu?Math.min(o.width,380):o.width, h=Math.round(w/o.ratio);
  const boucle=$('loop').checked, nombre=movie?duree()*o.fps:1;
  const film=movie?creerAPNG(nombre,o.fps,boucle):null;
  const echantillons=apercu?1:movie?Math.min(4,o.samples):o.samples;
  const cadre=creer('canvas',{width:w,height:h}), c=cadre.getContext('2d');
  if(movie)bloquerFilm(true);
  $('error').textContent='';$('progressBox').hidden=apercu;$('progress').value=0;
  $('renderNow').disabled=!apercu;
  $('jobNote').textContent='Préparation de la scène…';
  try{
    await pauseCalcul();
    for(let i=0;i<nombre;i++){
      if(tache!==job)return;
      const p=movie?interpoler(cles,boucle?i/o.fps:i*duree()/(nombre-1),$('easing').value):poseCourante();
      const m=transformer(mesh,p,facteurs),projectionImage=cameraPour(w,h,p,m);
      if(movie&&o.quality==='fast'){
        c.putImageData(new ImageData(rendre(m,projectionImage,options.rgb,false,true),w,h),0,0);
      }else{
        const bande=creerRendu(m,projectionImage,{...options,samples:echantillons});
        let dernierePause=performance.now();
        for(let y=0;y<h;){
          const fin=Math.min(h,y+Math.max(1,Math.floor(6000/(w*echantillons))));
          c.putImageData(new ImageData(bande(y,fin),w,fin-y),0,y);
          y=fin;
          if(performance.now()-dernierePause>18){
            $('progress').value=(i+y/h)/nombre;
            $('jobNote').textContent=(movie?'Image '+(i+1)+' / '+nombre:'Rendu '+w+' × '+h)+' · '+Math.floor($('progress').value*100)+' %';
            await pauseCalcul();if(tache!==job)return;
            dernierePause=performance.now();
          }
        }
      }
      const blob=await enPNG(cadre);
      if(tache!==job)return;
      if(movie){
        film.ajouter(new Uint8Array(await blob.arrayBuffer()));
        $('progress').value=(i+1)/nombre;
        $('jobNote').textContent='Image '+(i+1)+' / '+nombre;
      }else{
        const image=$('preview');
        if(image.src)URL.revokeObjectURL(image.src);
        image.src=URL.createObjectURL(blob);image.hidden=false;
        image.classList.toggle('alpha',options.background==='transparent');
        $('renderNote').textContent=(apercu?'Aperçu':'Image prête')+' · '+w+' × '+h+' px';
        if(!apercu){pngFinal=blob;$('png').disabled=false;}
      }
    }
    if(movie&&tache===job)download(film.finir(),'apng');
  }catch(err){
    if(tache===job){avertir(err);$('renderNote').textContent='Calcul interrompu.';}
  }finally{if(tache===job)annulerCalcul();}
}
$('movie').onclick=()=>calcul(true);
$('renderNow').onclick=()=>calcul(false);
$('png').onclick=()=>{if(pngFinal)download(pngFinal,'png');};

// Une recette reste un texte de construction. Le fichier .galbe3d garde aussi la surface modifiée.
function maillageBrut(m){
  if(m.pos.length>900000||m.faces.length>600000)throw Error('Projet limité à 300 000 sommets et 200 000 triangles.');
  return {pos:Array.from(m.pos),faces:Array.from(m.faces)};
}
$('project').onclick=()=>{
  if(!valide)return;
  try{
    arreter();finTrait();
    const donnees={galbe:1,mode,name:$('name').value,source:etat(),external:externe,
      base:externe?maillageBrut(baseMesh):null,sculpt:sculpte()?maillageBrut(mesh):null,
      factors:facteurs,camera:{mid:cam.mid,diam:cam.size[0]},pose:poseCourante(),material:matiere(),
      animation:{duration:duree(),time:temps,keys:cles,easing:$('easing').value,loop:$('loop').checked},
      output:optionsSortie()};
    if(new TextEncoder().encode(donnees.source.t).length>16384)throw Error('Recette du projet limitée à 16 Kio.');
    const blob=new Blob([JSON.stringify(donnees)],{type:'application/json'});
    if(blob.size>48*1024*1024)throw Error('Projet trop volumineux. Utilise un export OBJ.');
    download(blob,'galbe3d');modifie=false;
  }catch(err){avertir(err);}
};
function ouvrirProjet(s){
  if(!remplacerProjet())return;
  clearTimeout(timer);
  hist=[{t:s.source.t,d:s.source.d}];at=0;sel=0;cle=null;$('name').value=s.name;
  externe=s.external;echelleRecette=[1,1,1];reglerEchelle(s.factors);
  maj();clearTimeout(timer);
  cam={mid:s.camera.mid,size:Array(3).fill(s.camera.diam)};recadrer=false;
  const mat=s.material, o=s.output, a=s.animation;
  for(const [id,v] of Object.entries({metal:mat.metal*100,rough:mat.rough*100,soft:mat.soft*100,
      light:mat.light/rad,exposure:mat.exposure,backdrop:mat.background,ratio:o.ratio,
      resolution:o.width,samples:o.samples,fps:o.fps,movieWidth:o.movieWidth,movieQuality:o.quality,
      duration:a.duration,easing:a.easing})) regler(id,v);
  teinter(mat.rgb);$('loop').checked=a.loop;
  cles=s.keys;temps=a.time;appliquerPose(s.pose);
  initialiserMaillage(s.base,s.mesh);
  valide=true;actualiserExport();$('error').textContent='';
  changerMode(s.mode);mesurer();modifie=false;
}
teinter(color);
