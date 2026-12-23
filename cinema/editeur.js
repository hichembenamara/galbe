const ui=id=>document.getElementById(id),vue=ui('ecran');
const erreur=e=>ui('status').textContent=e.message||String(e);
let params={...reglages},image=348,lecture=false,depart=0,raf=0,dessin,drag,priseVideo,calcul;
const temps=()=>image/24;
const limites=(k,x)=>Math.max(bornesFilm[k][0],Math.min(bornesFilm[k][1],x));
const dernier=()=>params.cles.findIndex(c=>Math.round(c.t*24)===image);
const horloge=i=>[Math.floor(i/24),i%24].map(x=>String(x).padStart(2,'0')).join(' · ');
function actualiser(){
  const q=cameraAnimee(params,temps());
  for(const k of Object.keys(bornesFilm)){
    ui(k).value=q[k];
    if(k!=='finition')ui(k+'V').value=+q[k].toFixed(2)+ui(k).dataset.unite;
  }
  ui('timeline').value=image;ui('horloge').value=horloge(image)+' / 32 · 00';
  ui('retirer').disabled=dernier()<0;
  ui('film').setAttribute('aria-pressed',!params.objet);
  ui('titreMat').textContent=params.objet?'Matière':'Prothèse';
  ui('finition').options[2].textContent=params.objet?'Cuivre':'Émeraude';
  ui('rig').hidden=!!params.objet;
  const plans=ui('plans').children;
  for(let i=0;i<3;i++){
    const actif=temps()>=+plans[i].dataset.t&&(i===2||temps()<+plans[i+1].dataset.t);
    plans[i].setAttribute('aria-pressed',actif);
    plans[i].textContent=params.objet?['Face','Profil','Retour'][i]:['01　Signal','02　Prise','03　Contact'][i];
    if(actif)ui('shot').textContent=params.objet?'Plateau tournant':'Le Passage  /  '+plans[i].textContent;
  }
  ui('cles').replaceChildren(...q.cles.map(c=>{
    const b=document.createElement('button'),i=Math.round(24*c.t);
    b.textContent='◆ '+horloge(i);b.setAttribute('aria-pressed',i===image);
    b.onclick=()=>aller(i);return b;
  }));
}
function afficher(){
  actualiser();
  if(!dessin)return;
  try{
    const n=dessin(temps(),params);
    ui('stats').textContent=n.toLocaleString('fr-FR')+' triangles · 24 i/s';
  }catch(e){pause();erreur(e)}
}
function tick(now){
  if(!lecture)return;
  const i=Math.max(0,Math.min(768,Math.floor((now-depart)*.024)));
  if(i!==image){image=i;afficher()}
  if(i>=768)pause();
  else if(lecture)raf=requestAnimationFrame(tick);
}
function pause(){
  cancelAnimationFrame(raf);lecture=false;ui('lecture').textContent='▶ Lecture';
  if(priseVideo?.state==='recording')priseVideo.stop();
}
function jouer(){
  if(lecture)return pause();
  if(image>=768)image=0;
  depart=performance.now()-image*1000/24;lecture=true;ui('lecture').textContent='Ⅱ Pause';
  raf=requestAnimationFrame(tick);
}
function aller(i){pause();image=Math.max(0,Math.min(768,i));afficher()}
function changer(q){
  pause();
  const cle=dernier();
  if(params.cles.length&&Object.keys(q).some(k=>optique.includes(k))){
    const c={t:temps()},val={...cameraAnimee(params,temps()),...q};
    for(const k of optique)c[k]=val[k];
    if(cle>=0)params.cles[cle]=c;
    else if(params.cles.length<128)params.cles.push(c);
    else return erreur('Limite de 128 clés atteinte');
    params.cles.sort((a,b)=>a.t-b.t);
  }
  Object.assign(params,q);afficher();
}
function curseur(g,k,nom,pas=1,unite=''){
  const l=document.createElement('label'),v=document.createElement('input'),o=document.createElement('output');
  l.textContent=nom;v.id=k;v.type='range';[v.min,v.max]=bornesFilm[k];v.step=pas;
  v.dataset.unite=unite;o.id=k+'V';v.oninput=()=>changer({[k]:+v.value});l.append(v,o);ui(g).append(l);
}
for(const k of [['cam','angle','Orbite',1,'°'],['cam','site','Hauteur',1,'°'],['cam','focale','Focale',.01,'×'],
  ['cam','point','Mise au point',1,' mm'],['cam','iris','Flou',.01],['lum','soleil','Soleil',1,'°'],
  ['lum','chaleur','Chaleur',.01],['lum','expo','Exposition',.05,' EV'],['rig','course','Trajet',1,' mm'],
  ['rig','levee','Levée',1,' mm'],['rig','eau','Eau',1,' mm'],['rig','retard','Saisie',.05,' s']])curseur(...k);
[...ui('finition').options].forEach((o,i)=>o.value=i);
ui('finition').onchange=e=>changer({finition:+e.target.value});
ui('cle').onclick=()=>{
  const q=cameraAnimee(params,temps());
  if(!params.cles.length)params.cles=[{t:temps(),...Object.fromEntries(optique.map(k=>[k,q[k]]))}];
  changer({angle:q.angle});
};
ui('retirer').onclick=()=>{pause();if(dernier()>=0)params.cles.splice(dernier(),1);afficher()};
ui('timeline').oninput=e=>aller(+e.target.value);
ui('lecture').onclick=jouer;ui('prev').onclick=()=>aller(image-1);ui('next').onclick=()=>aller(image+1);
for(const b of ui('plans').children)b.onclick=()=>aller(+b.dataset.t*24);
function taille(w){vue.width=w;vue.height=w*9/16;afficher()}
ui('taille').onchange=e=>{pause();taille(+e.target.value)};
vue.onpointerdown=e=>{
  pause();vue.setPointerCapture(e.pointerId);const q=cameraAnimee(params,temps());
  drag={x:e.clientX,y:e.clientY,a:q.angle,b:q.site};
};
vue.onlostpointercapture=()=>drag=null;
vue.onpointermove=e=>{
  if(drag)changer({angle:limites('angle',Math.round(drag.a+(e.clientX-drag.x)*.24)),
    site:limites('site',Math.round(drag.b+(e.clientY-drag.y)*.18))});
};
vue.onwheel=e=>{
  e.preventDefault();changer({focale:limites('focale',cameraAnimee(params,temps()).focale*Math.exp(-e.deltaY*.001))});
};
function enregistrer(blob,nom){
  if(!blob)return erreur('Export vide');
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='Galbe-'+nom;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
ui('sauver').onclick=()=>enregistrer(new Blob([JSON.stringify({version:1,...params})],{type:'application/json'}),'scene.galbecine');
ui('png').onclick=()=>{
  pause();const w=vue.width,i=image;
  ui('png').disabled=true;ui('status').textContent='Calcul de l’image HD…';
  try{
    taille(1920);
    vue.toBlob(b=>{
      ui('png').disabled=false;ui('status').textContent='';
      enregistrer(b,'plan-'+i+'.png');
    });
  }catch(e){ui('png').disabled=false;erreur(e)}
  finally{taille(w)}
};
ui('video').onclick=async()=>{
  if(calcul)return calcul.abort();
  if(priseVideo?.state==='recording')return pause();
  pause();
  const config=await configFilm(vue);
  if(config){
    if(calcul)return;
    const avant=image;
    const boutons=[...document.querySelectorAll('header button:not(:disabled)')].filter(b=>b!==ui('video'));
    calcul=new AbortController();
    document.querySelector('main').inert=true;
    for(const b of boutons)b.disabled=true;
    ui('video').textContent='Annuler le calcul';
    try{
      const film=await calculerFilm(config,vue,i=>{
        ui('status').textContent='Export MP4 muet · image '+(i+1)+' / 768';
        dessin(i/24,params);
      },768,calcul.signal);
      ui('status').textContent=film?'MP4 prêt · 768 images':'Calcul annulé';
      if(film)enregistrer(film,'film.mp4');
    }catch(e){erreur(e)}
    finally{
      calcul=null;document.querySelector('main').inert=false;
      for(const b of boutons)b.disabled=false;
      ui('video').textContent='Vidéo ↓';aller(avant);
    }
    return;
  }
  let flux;
  try{
    aller(0);
    flux=vue.captureStream(24);
    const mimeType=['video/mp4;codecs=avc1.42E028','video/webm;codecs=vp9','video/webm'].find(x=>MediaRecorder.isTypeSupported(x));
    if(!mimeType)throw Error('Enregistrement vidéo indisponible sur ce navigateur');
    const morceaux=[],rec=new MediaRecorder(flux,{mimeType,videoBitsPerSecond:11000000});
    rec.ondataavailable=e=>{if(e.data.size)morceaux.push(e.data)};
    rec.onerror=e=>erreur(e.error);
    rec.onstop=()=>{
      flux.getTracks().forEach(t=>t.stop());priseVideo=null;
      ui('video').textContent='Vidéo ↓';ui('status').textContent='';
      if(morceaux.length)enregistrer(new Blob(morceaux,{type:mimeType}),'prise.'+(mimeType.includes('mp4')?'mp4':'webm'));
      else erreur('Aucune image enregistrée');
    };
    rec.start();priseVideo=rec;ui('video').textContent='■ Terminer';
    ui('status').textContent='Capture muette en temps réel · garde cet onglet actif';jouer();
  }catch(e){flux?.getTracks().forEach(t=>t.stop());erreur(e)}
};
let dernierFilm=null;
function charge(p){
  pause();
  if(p.objet)preparer(p.objet.pos,p.objet.faces,true);
  if(!params.objet&&p.objet)dernierFilm=params;
  params=p;ui('status').textContent='';aller(p.objet?0:348);
}
ui('film').onclick=()=>{if(params.objet)charge(dernierFilm||{...reglages})};
ui('reset').onclick=()=>charge({...reglages,objet:params.objet});
const importer=m=>charge({...reglages,objet:modeleCinema({pos:Array.from(m.pos),faces:Array.from(m.faces)})});
ui('ouvrir').onclick=()=>ui('fichier').click();
ui('fichier').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  e.target.value='';
  try{
    if(file.size>25000000)throw Error('Fichier limité à 25 Mo');
    const s=await file.text();
    if(/\.obj$/i.test(file.name))importer(lireOBJ(s));
    else if(/\.galbe$/i.test(file.name))importer(fabriquer(s,36));
    else charge(validerFilm(JSON.parse(s)));
  }catch(e){erreur(e)}
};
ui('instruction').onsubmit=e=>{
  e.preventDefault();
  const texte=ui('guide').value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const q={};
  for(const [mot,val] of [[/gros plan|macro|rapproche/,{focale:1.42}],[/large|ensemble/,{focale:.74}],
    [/chaud|dore|ambre/,{chaleur:.88}],[/froid|bleu/,{chaleur:-.85}],[/plongee|dessus/,{site:27}],
    [/rasant|bas/,{site:-9}],[/net/,{iris:0}],[/flou|bokeh/,{iris:1.55}],
    [/sombre|nuit/,{expo:-.95}],[/clair|lumineux/,{expo:.55}],[/gauche/,{angle:-27}],[/droite/,{angle:27}]])
    if(mot.test(texte))Object.assign(q,val);
  if(!Object.keys(q).length)return erreur('Essaie « plan large, chaud et net »');
  ui('status').textContent='';changer(q);
};
function quitterCinema(){calcul?.abort();pause()}
if(parent!==window){
  window.importerDepuisScene=m=>{try{importer(m)}catch(e){erreur(e)}};
  ui('atelier').hidden=false;ui('atelier').onclick=()=>{pause();parent.document.getElementById('projectionFilm').close()};
  ui('piece').hidden=false;
  ui('piece').onclick=()=>{try{importer(parent.pieceCinema())}catch(e){erreur(e)}};
}
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&calcul){e.preventDefault();calcul.abort();return}
  if(calcul||e.target.matches('input,button,select,textarea'))return;
  if(e.code==='Space'){e.preventDefault();jouer()}
  if(e.code==='ArrowRight')aller(image+1);
  if(e.code==='ArrowLeft')aller(image-1);
});
try{dessin=plateauGL(vue,shaders,recettes);afficher()}
catch(e){erreur(e);ui('shot').textContent='Cinéma indisponible';for(const k of ['png','video','lecture'])ui(k).disabled=true}
