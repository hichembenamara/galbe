// Assemblage en millimètres. Les bases restent immuables, y compris dans l'historique.
function primitiveScene(type,n=32){
  if(type==='main'){
    if(!mainHumaine.repos)mainHumaine(0);
    const {repos,faces}=mainHumaine.repos;
    return {pos:new Float64Array(repos),faces:faces.slice()};
  }
  let p=[],f=[];
  const point=(x,y,z)=>{p.push(x,y,z);return p.length/3-1};
  const quad=(a,b,c,d)=>f.push(a,b,c,a,c,d);
  if(type==='cube'||type==='plan'){
    for(const z of type==='plan'?[0]:[-15,15])
      for(const [x,y] of [[-15,-15],[15,-15],[15,15],[-15,15]])point(x,y,z);
    if(type==='plan')quad(0,1,2,3);
    else{
      quad(3,2,1,0);quad(4,5,6,7);
      for(let j=0;j<4;j++){const k=(j+1)%4;quad(j,k,k+4,j+4)}
    }
  }else if(['sphere','tore','cylindre','cone','disque'].includes(type)){
    if(!Number.isInteger(n)||n<6||n>128)throw Error('Entre 6 et 128 segments.');
    const cercle=(r,z)=>Array.from({length:n},(_,i)=>point(r*Math.cos(i*2*Math.PI/n),r*Math.sin(i*2*Math.PI/n),z));
    const relier=(bas,haut)=>{
      for(let j=0;j<n;j++){
        const k=(j+1)%n;
        if(typeof bas==='number')f.push(bas,haut[k],haut[j]);
        else if(typeof haut==='number')f.push(bas[j],bas[k],haut);
        else quad(bas[j],bas[k],haut[k],haut[j]);
      }
    };
    if(type==='sphere'||type==='tore'){
      const m=Math.floor(n/2),tore=type==='tore';
      let dernier=tore?cercle(20,0):point(0,0,-15),premier=dernier;
      for(let j=1;j<m;j++){
        const a=tore?2*Math.PI*j/m:Math.PI*(j/m-.5);
        const rang=cercle((tore?15:0)+(tore?5:15)*Math.cos(a),(tore?5:15)*Math.sin(a));
        relier(dernier,rang);dernier=rang;
      }
      relier(dernier,tore?premier:point(0,0,15));
    }else if(type==='disque')relier(cercle(15,0),point(0,0,0));
    else{
      const bas=cercle(15,-15);relier(point(0,0,-15),bas);
      if(type==='cone')relier(bas,point(0,0,15));
      else{const haut=cercle(15,15);relier(bas,haut);relier(haut,point(0,0,15))}
    }
  }else throw Error('Primitive inconnue.');
  return {pos:new Float64Array(p),faces:new Uint32Array(f)};
}

function baseScene({pos,faces,uv,coutures,epingles,attributs}){
  verifierEpinglesUV({faces,uv,epingles});
  const base=uv?{pos,faces,uv,coutures}:{pos,faces};
  if(epingles!==undefined)base.epingles=epingles;
  if(attributs!==undefined)base.attributs=attributs;
  return base;
}

function objetScene(id,nom,mesh){
  return {id,nom,groupe:'Collection',parent:0,visible:true,p:[0,0,0],r:[0,0,0],s:[1,1,1],
    rgb:[236,157,86],metal:.12,rough:.36,pile:[],cles:[],base:baseScene(mesh)};
}

function pileAvancee(pile){
  return pile.some(m=>m?.actif&&(m.type==='catmullClark'||m.type==='solidifier'));
}

function modificateurAnime(o){
  return o.pile.find(m=>m.actif&&m.cles!==undefined);
}

function realiserBaseScene(o){
  return appliquerPileObjet(o).base;
}

function appliquerPileObjet(o){
  const anime=modificateurAnime(o);
  if(anime){
    if(pileComposee(o,anime))return cuirePileComposee(o,anime);
    return anime.type==='solidifier'?cuireEpaisseur(o):cuireDeformation(o,anime);
  }
  return realiserPileFixe(o);
}

function realiserPileFixe(o){
  if(pileAvancee(o.pile)){
    const {squelette,affectation,...base}=appliquerPile(o.base,o.pile,false,o.squelette,o.affectation);
    return {...o,base,pile:[],...squelette?{squelette}:{},...affectation?{affectation}:{}};
  }
  const base=o.base.attributs?realiserPileAttributs(o.base,o.pile):
    conserverEpinglesUV(o.base,baseScene(appliquerPile(o.base,o.pile)));
  return {...o,base,pile:[]};
}

function champsModificateur(m){
  const cles=['type','valeur','actif','axe'];
  if(m?.type==='catmullClark')cles.push('plis','poidsPlis','plisSommets','attendu');
  if(m?.type==='solidifier')cles.push('decalage','constant','cles');
  if(['torsion','courber','effiler'].includes(m?.type))cles.push('cles','limites','origine');
  return cles;
}

function pileComposee(o,anime){
  return o.pile.slice(o.pile.indexOf(anime)+1).some(m=>m?.actif);
}

function versionScene(objets,prochainObjet,plateau,actifs){
  if(objets.some(o=>Array.isArray(o?.pile)&&o.pile.some(m=>m?.plisSommets!==undefined||
     m?.origine!==undefined||m?.limites!==undefined||m?.actif&&m.cles!==undefined&&pileComposee(o,m)||
     o.squelette&&m?.cles===undefined&&['torsion','courber','effiler'].includes(m?.type))))return 21;
  if(objets.some(o=>Array.isArray(o?.pile)&&o.pile.some(m=>m?.poidsPlis!==undefined||m?.constant!==undefined||
     m?.cles!==undefined&&m.type!=='solidifier')))return 20;
  if(objets.some(o=>Array.isArray(o?.pile)&&o.pile.some(m=>m?.cles!==undefined)))return 19;
  if(objets.some(o=>o?.attache!==undefined||Array.isArray(o?.pile)&&o.pile.some(m=>m?.type==='catmullClark'||m?.type==='solidifier')))return 18;
  if(objets.some(o=>o?.carteMetal!==undefined||o?.carteEmission!==undefined||o?.emission!==undefined||
    Array.isArray(o?.matieres)&&o.matieres.some(m=>m?.emission!==undefined)))return 17;
  if(plateau?.camera?.cles!==undefined)return 16;
  if(objets.some(o=>o?.couleurActive!==undefined))return 15;
  if(objets.some(o=>o?.pilotes!==undefined))return 14;
  if(Array.isArray(actifs)&&actifs.length)return 13;
  if(plateau?.environnement?.hdr!==undefined||Array.isArray(plateau?.lumieres)&&plateau.lumieres.some(l=>l?.angle!==undefined||l?.rayon!==undefined)||
     objets.some(o=>o?.opacite!==undefined||Array.isArray(o?.matieres)&&o.matieres.some(m=>m?.opacite!==undefined)))return 12;
  if(plateau!==undefined||objets.some(o=>o?.matieres!==undefined))return 11;
  if(objets.some(o=>o?.mouvement!==undefined||o?.formes!==undefined))return 10;
  if(objets.some(o=>o?.squelette!==undefined))return 9;
  if(prochainObjet!==undefined||objets.some(o=>o?.generateur!==undefined))return 8;
  if(objets.some(o=>o?.base?.attributs!==undefined||o?.prochainElement!==undefined))return 7;
  if(objets.some(o=>o?.carteNormale!==undefined))return 6;
  if(objets.some(o=>o?.carteRugosite!==undefined))return 5;
  if(objets.some(o=>o?.texture!==undefined))return 4;
  if(objets.some(o=>o?.base?.epingles!==undefined))return 3;
  return objets.some(o=>o?.base?.uv!==undefined)?2:1;
}

function poseScene(o,t){
  return o.mouvement?evaluerCanaux(o,t):poseSansMouvement(o,t);
}
function poseSansMouvement(o,t){
  if(!o.cles.length)return o;
  const i=o.cles.findIndex(k=>k.t>=t);
  if(i<0)return o.cles.at(-1);
  if(!i)return o.cles[0];
  const a=o.cles[i-1],b=o.cles[i],u=(t-a.t)/(b.t-a.t),f=u*u*(3-2*u);
  const interp=k=>a[k].map((x,j)=>x+(b[k][j]-x)*f);
  return {p:interp('p'),r:interp('r'),s:interp('s')};
}

function verifierBaseScene({pos,faces,uv,coutures},json=false){
  const tableau=(v,T)=>json?Array.isArray(v):v instanceof T;
  if(!tableau(pos,Float64Array)||!tableau(faces,Uint32Array)||
     !pos.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e6)||!faces.every(i=>Number.isInteger(i)&&i>=0&&i<pos.length/3))
    throw Error('Coordonnée ou indice de scène invalide.');
  if(uv===undefined)return;
  if(!tableau(uv,Float32Array)||!tableau(coutures,Uint8Array)||
     !uv.every(x=>Number.isFinite(x)&&Math.abs(x)<=1024)||!coutures.every(x=>x===0||x===1))
    throw Error('Carte UV ou coutures invalides.');
  if(coutures.includes(1))verifierCoutures({faces,coutures});
}

const champsSurchargeActif=['nom','rgb','metal','rough','opacite','emission','visible','p','r','s'];
function nomSourceActif(nom){
  return typeof nom==='string'&&/^[a-z0-9_-]{1,100}\.(galbescene|glb)$/i.test(nom)&&
    !/^(con|prn|aux|nul|com\d|lpt\d)\./i.test(nom);
}

function verifierActifs(actifs,ids,ok){
  const champs=(o,cles)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===cles.length&&cles.every(k=>Object.hasOwn(o,k));
  const sha=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
  ok(Array.isArray(actifs)&&actifs.length>0&&actifs.length<=64,'liste des actifs');
  const utilises=new Set();
  for(const a of actifs){
    ok(champs(a,['id','source','empreinte','etat','version','liens'])&&nomSourceActif(a.source)&&
      sha(a.empreinte)&&sha(a.etat)&&(/\.glb$/i.test(a.source)?a.version===0:Number.isInteger(a.version)&&a.version>=1&&a.version<=21&&a.version!==13),
      'source, version ou empreinte d’actif');
    ok(Array.isArray(a.liens)&&a.liens.length>0&&a.liens.length<=64&&a.id===a.liens[0]?.objet,'liens de l’actif');
    const origines=new Set();
    for(const l of a.liens){
      ok(champs(l,['origine','objet','propres'])&&Number.isSafeInteger(l.origine)&&l.origine>0&&l.origine<=1e9&&
        !origines.has(l.origine)&&!utilises.has(l.objet),'lien d’actif invalide ou dupliqué');
      ok(ids.has(l.objet),'objet lié manquant, détacher l’actif avant suppression');
      ok(Array.isArray(l.propres)&&l.propres.length<=champsSurchargeActif.length&&new Set(l.propres).size===l.propres.length&&
        l.propres.every(k=>champsSurchargeActif.includes(k)),'surcharges de l’actif');
      origines.add(l.origine);utilises.add(l.objet);
    }
  }
}

function verifierScene(s,json=false,profond=json){
  const ok=(b,msg)=>{if(!b)throw Error('Scène invalide — '+msg)};
  const nombre=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b;
  const vec=(v,a,b)=>Array.isArray(v)&&v.length===3&&v.every(x=>nombre(x,a,b));
  const pose=o=>ok(vec(o?.p,-1e6,1e6)&&vec(o.r,-36000,36000)&&vec(o.s,.001,1000),'transformation');
  ok(Array.isArray(s?.objets)&&s.objets.length<=64&&s.galbeScene===versionScene(s.objets,s.prochainObjet,s.plateau,s.actifs),'format ou nombre d’objets');
  if(s.galbeScene>=8)ok(Number.isSafeInteger(s.prochainObjet)&&s.prochainObjet>=1&&s.prochainObjet<=1e9+1,'compteur de scène');
  if(s.plateau!==undefined)verifierPlateau(s.plateau);
  if(s.vue!==undefined){
    const v=s.vue;
    ok(nombre(v?.az,-1e6,1e6)&&nombre(v.el,-Math.PI/2,Math.PI/2)&&nombre(v.zoom,.04,30)&&
      vec(v.mid,-1e6,1e6)&&nombre(v.diam,1e-10,4e6)&&Array.isArray(v.pan)&&v.pan.length===2&&
      v.pan.every(x=>nombre(x,-1e8,1e8))&&nombre(v.t,0,10)&&nombre(v.soleil,-180,180)&&
      ['studio','dark','transparent'].includes(v.fond)&&[512,960,1600].includes(v.largeur),'vue');
  }
  const ids=new Map(),textures=new Set(),membres=new Set();
  let nv=0,nf=0,octets=0,donnees=0,graphes=0,os=0,formes=0;
  for(const o of s.objets){
    ok(Number.isSafeInteger(o?.id)&&o.id>0&&o.id<=1e9&&!ids.has(o.id),'identifiant');
    if(s.galbeScene>=8)ok(o.id<s.prochainObjet,'identifiant supérieur au compteur');
    ids.set(o.id,o);
    if(o.generateur!==undefined){
      const g=o.generateur;
      ok(g&&Object.keys(g).every(k=>['source','ids','propres'].includes(k))&&typeof g.source==='string'&&
        g.source.length<=65536&&Array.isArray(g.ids)&&g.ids.length<=64&&g.ids[0]===o.id&&
        g.ids.every(id=>Number.isSafeInteger(id)&&id>0),'générateur');
      if(g.propres!==undefined)ok(Array.isArray(g.propres)&&g.propres.length===g.ids.length&&
        g.propres.every(a=>Array.isArray(a)&&a.length<=6&&new Set(a).size===a.length&&
          a.every(k=>['nom','rgb','metal','rough','opacite','emission'].includes(k))),'réglage propre à une instance');
      ok((graphes+=g.source.length)<=524288,'définitions de graphes trop volumineuses');
      for(const id of g.ids){
        ok(!membres.has(id),'instance de plusieurs graphes');
        membres.add(id);
      }
      if(profond)ok(new TextEncoder().encode(g.source).length<=65536&&
        analyserGraphe(JSON.parse(g.source)).instances===g.ids.length,'définition du graphe');
    }
    if(o.prochainElement!==undefined)ok(!o.base?.attributs&&Number.isInteger(o.prochainElement)&&
      o.prochainElement>=2&&o.prochainElement<=1e9,'compteur d’éléments');
    ok([o.nom,o.groupe].every(n=>typeof n==='string'&&n.trim()&&n.length<=80)&&typeof o.visible==='boolean','nom ou visibilité');
    ok(vec(o.rgb,0,255)&&o.rgb.every(Number.isInteger)&&nombre(o.metal,0,1)&&nombre(o.rough,.05,1)&&
      (o.opacite===undefined||nombre(o.opacite,0,1)),'matière');
    ok(o.emission===undefined||vec(o.emission,0,64),'émission RVB linéaire de 0 à 64');
    if(o.carteMetal&&o.carteRugosite)ok(o.carteMetal.largeur===o.carteRugosite.largeur&&
      o.carteMetal.hauteur===o.carteRugosite.hauteur,'dimensions métal et rugosité différentes');
    pose(o);
    ok(Array.isArray(o.cles)&&o.cles.length<=301,'clés');
    o.cles.forEach((c,i)=>{pose(c);ok(nombre(c.t,0,10)&&(!i||c.t>o.cles[i-1].t),'ordre des clés')});
    const {pos,faces,uv,coutures,epingles}=o.base||{};
    ok(pos?.length>=9&&faces?.length>=3&&pos.length%3===0&&faces.length%3===0,'géométrie');
    nv+=pos.length;nf+=faces.length;
    ok(nv<=900000&&nf<=600000,'300 000 sommets et 200 000 triangles maximum');
    if(profond)verifierBaseScene(o.base,json);
    if(o.base.attributs!==undefined){
      donnees+=verifierAttributs(o.base,json,profond);
      ok(donnees<=16*1024*1024,'attributs limités à 16 Mio par scène');
    }
    if(o.couleurActive!==undefined){
      const c=o.base.attributs?.champs.find(c=>c.nom===o.couleurActive);
      ok(c?.type==='vecteur'&&['sommets','coins'].includes(c.mode)&&!c.nom.startsWith('UV:')&&
        c.valeurs.every(v=>nombre(v,0,1)),'couleur active absente ou hors de [0,1]');
    }
    if(uv!==undefined){
      ok(uv?.length===2*faces.length&&coutures?.length===faces.length,'carte UV');
      ok(o.damier===undefined||typeof o.damier==='boolean','damier');
    }else ok(coutures===undefined&&o.damier===undefined,'carte UV manquante');
    for(const image of [o.texture,o.carteRugosite,o.carteNormale,o.carteMetal,o.carteEmission])if(image!==undefined){
      ok(uv!==undefined,'texture sans carte UV');
      if(!textures.has(image)){
        const n=tailleTexture(image);
        ok(image.pixels instanceof Uint8Array&&image.pixels.length===n,'pixels de texture');
        textures.add(image);
        octets+=n;
        ok(octets<=24*1024*1024,'textures limitées à 24 Mio par scène');
      }
    }
    verifierEpinglesUV({faces,uv,epingles},json);
    ok(Array.isArray(o.pile)&&o.pile.length<=16,'pile');
    let animee=false,coqueAnimee=false;
    for(const m of o.pile){
      if(m?.limites!==undefined||m?.origine!==undefined)verifierZonePile(m);
      if(m?.plisSommets!==undefined&&profond)verifierPlisSommets(m.plisSommets);
      if(m?.actif&&(animee||m.cles!==undefined)){
        animee=true;
        if(m.type==='solidifier'){
          ok(!coqueAnimee,'une seule solidification après le début de l’animation');
          coqueAnimee=true;
        }else ok(['torsion','courber','effiler'].includes(m.type),'seules les déformations et une coque peuvent suivre le premier modificateur animé');
      }
      if(m?.cles===undefined)continue;
      const epaisseur=m.type==='solidifier',effiler=m.type==='effiler';
      ok((epaisseur||effiler||m.type==='torsion'||m.type==='courber')&&Array.isArray(m.cles)&&m.cles.length>=1&&m.cles.length<=300,
        'un modificateur animé demande 1 à 300 clés');
      const valide=v=>epaisseur?Number.isFinite(v)&&v>0:effiler?nombre(v,-90,200):nombre(v,-360,360);
      ok(valide(m.valeur)&&typeof m.actif==='boolean'&&['x','y','z'].includes(m.axe),'valeur ou axe initial du modificateur animé');
      let t=0;
      for(const c of m.cles){
        ok(c&&Object.keys(c).every(k=>k==='t'||k==='valeur')&&nombre(c.t,0,10)&&Math.fround(c.t)>t&&
           valide(c.valeur),'valeur hors plage ou temps non croissants entre 0 exclu et 10 s pour '+m.type);
        t=Math.fround(c.t);
      }
    }
    if(pileAvancee(o.pile))
      ok(!o.base.epingles&&!o.formes,'Catmull-Clark et solidification exigent une base sans épingles ni formes');
    if(o.matieres!==undefined||o.affectation!==undefined)verifierMatieres(o,json,profond);
    if(o.formes!==undefined)ok((formes+=verifierFormes(o,json,profond))<=600000,'600 000 décalages de forme au maximum');
    if(o.squelette!==undefined){
      verifierSquelette(o,json,profond);
      ok((os+=o.squelette.os.length)<=256,'256 os par scène au maximum');
    }
    if(o.mouvement!==undefined){
      if(!o.mouvement||o.generateur)throw Error('Mixage absent ou graphe actif.');
      if(profond){
        verifierMouvement(o);
        instantsMouvement(o);
      }
    }
  }
  if(Object.hasOwn(s,'actifs'))verifierActifs(s.actifs,ids,ok);
  for(const id of membres){
    const o=ids.get(id);
    ok(!o?.squelette&&!o?.formes&&!o?.mouvement&&!o?.pilotes,'détacher le graphe avant liaison ou animation');
    ok(!o?.pile.some(m=>m?.actif&&(m.cles||m.type==='catmullClark'||m.type==='solidifier')),'détacher le graphe avant Catmull-Clark, solidification ou animation de pile');
  }
  for(const id of membres)ok(ids.has(id),'instance manquante, détacher le graphe avant suppression');
  for(const o of s.objets){
    let p=o,h=0;
    while(p.parent!==0){
      p=ids.get(p.parent);
      ok(p&&++h<=16,'parent absent, cycle ou plus de 16 niveaux');
    }
  }
  ok(s.objets.length?ids.has(s.actif):s.actif===0,'objet actif');
  if(s.objets.some(o=>o.attache!==undefined))verifierAttaches(s);
  if(s.objets.some(o=>o.pilotes!==undefined)){
    const lecture=compilerPilotes(s.objets);
    if(s.actifs){
      const proprietaire=new Map();
      for(const a of s.actifs)for(const l of a.liens)proprietaire.set(l.objet,a.id);
      for(const o of s.objets)for(const p of o.pilotes??[])
        ok(proprietaire.get(o.id)===proprietaire.get(p.source),'détacher l’actif avant de piloter entre deux assemblages');
    }
    if(profond)lecture(0);
    return lecture;
  }
}

function lireScene(texte){
  if(typeof texte!=='string'||texte.length>48*1024*1024)throw Error('Scène limitée à 48 Mio.');
  const s=JSON.parse(texte);
  if([4,5,6].includes(s?.galbeScene)||[7,8,9,10,11,12,13,14,15,16,17,18,19,20,21].includes(s?.galbeScene)&&s.textures!==undefined)decoderTextures(s);
  if(s?.galbeScene>=8){
    if(!Array.isArray(s.objets)||s.objets.length>64||!Array.isArray(s.bases)||s.bases.length>s.objets.length)
      throw Error('Table des bases invalide.');
    const usages=new Set();
    for(const o of s.objets){
      const i=o?.base;
      if(!Number.isInteger(i)||i<0||i>=s.bases.length)throw Error('Référence de base invalide.');
      usages.add(i);o.base=s.bases[i];
    }
    if(usages.size!==s.bases.length)throw Error('Base sans instance.');
    delete s.bases;
  }
  verifierScene(s,true);
  const champs=(o,noms)=>{
    if(Object.keys(o).some(k=>!noms.includes(k)))throw Error('Champ de scène inconnu.');
  };
  champs(s,['galbeScene','actif','objets','vue','prochainObjet','plateau','actifs']);
  if(s.vue)champs(s.vue,['az','el','pan','mid','zoom','diam','t','soleil','largeur','fond']);
  const converties=new Map();
  for(const o of s.objets){
    champs(o,['id','parent','visible','nom','groupe','rgb','metal','rough','opacite','emission','p','r','s','base','cles','pile','damier','texture','carteRugosite','carteNormale','carteMetal','carteEmission','prochainElement','generateur','squelette','formes','mouvement','pilotes','matieres','affectation','couleurActive','attache']);
    champs(o.base,['pos','faces','uv','coutures','epingles','attributs']);
    o.cles.forEach(k=>champs(k,['t','p','r','s']));
    o.pile.forEach(m=>champs(m,champsModificateur(m)));
    if(o.matieres)o.affectation=new Uint8Array(o.affectation);
    if(o.formes)for(const f of o.formes){
      f.indices=new Uint32Array(f.indices);
      f.delta=new Float64Array(f.delta);
    }
    if(o.squelette){
      o.squelette.indices=new Uint8Array(o.squelette.indices);
      o.squelette.poids=new Float32Array(o.squelette.poids);
    }
    if(converties.has(o.base)){o.base=converties.get(o.base);continue}
    const brut=o.base;
    const {pos,faces,uv,coutures,epingles,attributs}=brut;
    o.base={pos:new Float64Array(pos),faces:new Uint32Array(faces)};
    converties.set(brut,o.base);
    if(uv!==undefined){
      o.base.uv=new Float32Array(uv);o.base.coutures=new Uint8Array(coutures);
    }
    if(epingles!==undefined)o.base.epingles=new Uint8Array(epingles);
    if(attributs!==undefined)o.base.attributs=lireAttributs(attributs);
    if(o.pile.length)preparer(o.base.pos,o.base.faces,true);
  }
  evaluerScene(s,s.vue?.t||0);
  return s;
}
function ecrireScene(s){
  verifierScene(s,false,true);
  const images=s.objets.some(o=>o.texture||o.carteRugosite||o.carteNormale||o.carteMetal||o.carteEmission);
  let fichier=images?encoderTextures(s):s;
  if(s.galbeScene>=8){
    const bases=[...new Set(s.objets.map(o=>o.base))];
    fichier={...fichier,bases,objets:fichier.objets.map(o=>({...o,base:bases.indexOf(o.base)}))};
  }
  const texte=JSON.stringify(fichier,(_,v)=>ArrayBuffer.isView(v)?Array.from(v):v);
  if(new TextEncoder().encode(texte).length>48*1024*1024)throw Error('Fichier trop volumineux.');
  return texte;
}

// L’épaisseur varie linéairement. Les déformations angulaires sont calculées à la demande, sauf à l’export.
function cuirePilesScene(s,edition=0,cache,t=0,lectures){
  verifierScene(s);
  let nv=0,nf=0,donnees=0;
  const objets=s.objets.map(o=>{
    const anime=modificateurAnime(o);
    if(o.id===edition||!anime)return o;
    const composee=pileComposee(o,anime);
    if(cache&&!composee&&anime.type!=='solidifier')return o;
    const ancien=cache?.get(o.id),meme=ancien?.sourceAnimee===o;
    let piece;
    if(composee&&cache){
      const lire=meme?ancien.lirePile:preparerPileComposee(o,anime);
      lectures.set(o.id,lire);
      piece=meme&&ancien.tempsPile===t?ancien.cuite:lire(t);
    }else piece=meme?ancien.cuite:appliquerPileObjet(o);
    nv+=piece.base.pos.length;nf+=piece.base.faces.length;
    if(nv>900000||nf>600000)throw Error('Après modificateurs, limite de 200 000 triangles ou 300 000 sommets dépassée.');
    if(piece.base.attributs&&(donnees+=verifierAttributs(piece.base,false,false))>16*1024*1024)
      throw Error('Attributs limités à 16 Mio par scène.');
    return piece;
  });
  return {...s,objets,galbeScene:versionScene(objets,s.prochainObjet,s.plateau,s.actifs)};
}

function evaluerScene(s,t=0,edition=0,cache=new Map(),repos=false){
  const originales=s.galbeScene>=19?s.objets:null;
  const lectures=originales&&new Map();
  if(originales)s=cuirePilesScene(s,edition,cache,t,lectures);
  const lecture=verifierScene(s),poses=!repos&&lecture?lecture(t):null;
  const ids=new Map(s.objets.map(o=>[o.id,o])),elements=[];
  const prochain=new Map();
  let nf=0,nv=0;
  for(const [i,o] of s.objets.entries()){
    const pile=o.id===edition?null:o.pile;
    const liaison=o.squelette&&pile?.length?o.squelette:undefined;
    let entree=cache.get(o.id);
    if(!entree||entree.base!==o.base||entree.pile!==pile||entree.couleurActive!==o.couleurActive||entree.liaison!==liaison||entree.palette!==o.affectation){
      const anime=pile&&modificateurAnime(o),fixe=anime?pile.filter(m=>m!==anime):pile;
      const topologie=o.couleurActive&&fixe?.some(m=>m.actif&&['subdiviser','reseau','miroir'].includes(m.type));
      // Les épingles restent sur la base éditable. Le rendu ne modifie pas cette base.
      const b=topologie&&!pileAvancee(fixe)?realiserPileAttributs({...o.base,epingles:undefined},fixe):
        fixe?appliquerPile(o.base,fixe,false,liaison,o.affectation):o.base;
      entree={base:o.base,pile,mesh:anime?null:preparer(b.pos,b.faces,true),uv:b.uv,coutures:b.coutures,liaison,squelette:b.squelette,
        ...anime?{anime,reference:b.pos,triangles:b.faces}:{},
        palette:o.affectation,affectation:b.affectation};
      if(o.couleurActive){
        const c=(b.attributs||o.base.attributs).champs.find(c=>c.nom===o.couleurActive);
        entree.couleurActive=c.nom;
        if(c.mode==='coins')entree.couleurs=new Float32Array(c.valeurs);
        else{
          const valeurs=entree.couleurs=new Float32Array(3*b.faces.length);
          for(let j=0;j<b.faces.length;j++){
            const i=3*b.faces[j];
            for(let k=0;k<3;k++)valeurs[3*j+k]=c.valeurs[i+k];
          }
        }
      }
    }
    if(entree.anime&&(!entree.mesh||entree.instant!==t)){
      const pos=positionDeformee(entree.reference,entree.anime,valeurPile(entree.anime,t));
      entree={...entree,instant:t,mesh:preparer(pos,entree.triangles,true),monde:null};
    }
    prochain.set(o.id,{...entree,pose:null});
    if(originales&&originales[i]!==o)Object.assign(prochain.get(o.id),{sourceAnimee:originales[i],cuite:o,tempsPile:t,lirePile:lectures.get(o.id)});
    nv+=entree.mesh.pos.length;nf+=entree.mesh.faces.length;
    if(nv>900000||nf>600000)throw Error('Après modificateurs, limite de 200 000 triangles ou 300 000 sommets dépassée.');
  }
  // Le support peut venir après son accessoire. Résoudre sa géométrie avant la pose de l'attache.
  function pose(o){
    const entree=prochain.get(o.id);
    if(!entree.pose){
      const {p,r,s}=repos?o:o.attache?poseAttache(o,monde(ids.get(o.attache.cible))):poses?.get(o.id)??poseScene(o,t);
      entree.pose={p,r,s};
    }
    return entree.pose;
  }
  function monde(o){
    const entree=prochain.get(o.id),ancien=entree.monde;
    const peau=(o.squelette||o.formes)&&!repos&&edition!==o.id?o:null;
    const chaine=[],cle=[];
    for(let parent=o;parent;parent=ids.get(parent.parent)){
      const tr=pose(parent);
      chaine.push(tr);
      cle.push(...tr.p,...tr.r,...tr.s);
    }
    // Un même cache sert aussi à des scènes différentes de mêmes identifiants.
    if(ancien&&ancien.peau===peau&&(!peau||ancien.t===t)&&ancien.cle.length===cle.length&&
       cle.every((x,i)=>Object.is(x,ancien.cle[i])))return ancien.mesh;
    const local=entree.liaison?{...o,base:entree.mesh,squelette:entree.squelette}:o;
    let m=peau?preparer(poserPeau(local,t),entree.mesh.faces,true):entree.mesh;
    for(const tr of chaine)
      m=transformer({...m,mid:[0,0,0]},{scale:1,rot:tr.r.map(v=>v*Math.PI/180),pos:tr.p},tr.s);
    if(!m.pos.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e6))throw Error('Objet trop éloigné ou trop grand.');
    entree.monde={peau,t,cle,mesh:m};
    return m;
  }
  for(const o of s.objets){
    const m=monde(o),entree=prochain.get(o.id);
    if(o.visible)elements.push({...o,pos:m.pos,faces:m.faces,norm:m.norm,uv:entree.uv,coutures:entree.coutures,
      ...entree.liaison?{squelette:entree.squelette}:{},
      ...entree.affectation?{affectation:entree.affectation}:{},
      ...entree.couleurs?{couleurs:entree.couleurs}:{}});
  }
  cache.clear();for(const [id,v] of prochain)cache.set(id,v);
  return elements;
}

// Les masques de l’agent n’ont besoin que de la géométrie et de l’opacité.
function geometrieScene(elements){
  if(!elements.length)throw Error('La scène ne contient aucun objet visible.');
  const pos=new Float64Array(elements.reduce((n,m)=>n+m.pos.length,0));
  const faces=new Uint32Array(elements.reduce((n,m)=>n+m.faces.length,0));
  const indices=new Uint8Array(faces.length/3);
  const debuts=[],matieres=[];
  const indicesMatieres=elements.some(m=>m.matieres)?new Uint16Array(indices.length):null;
  let a=0,b=0;
  elements.forEach((m,k)=>{
    pos.set(m.pos,a);
    debuts.push(b/3);
    for(let j=0;j<m.faces.length;j++)faces[b+j]=m.faces[j]+a/3;
    indices.fill(k,b/3,(b+m.faces.length)/3);
    if(indicesMatieres){
      const debut=matieres.length;
      matieres.push(m,...m.matieres||[]);
      for(let f=0;f<m.faces.length/3;f++)indicesMatieres[b/3+f]=debut+(m.affectation?.[f]??0);
    }
    a+=m.pos.length;b+=m.faces.length;
  });
  return {pos,faces,indices,debuts,palette:elements,...indicesMatieres?{matieres,indicesMatieres}:{}};
}

function reunirScene(elements,actif=0,selection=[]){
  const geo=geometrieScene(elements),{faces,pos}=geo;
  const norm=new Float32Array(faces.length*3),marques=new Uint8Array(geo.indices.length);
  const uv=elements.some(m=>m.uv)?new Float32Array(2*faces.length):undefined;
  const coutures=uv&&new Uint8Array(faces.length);
  const couleurs=elements.some(m=>m.couleurs)?new Float32Array(3*faces.length).fill(1):null;
  elements.forEach((m,k)=>{
    const b=3*geo.debuts[k];
    norm.set(m.norm,3*b);
    if(m.couleurs)couleurs.set(m.couleurs,3*b);
    if(m.uv){uv.set(m.uv,2*b);coutures.set(m.coutures,b)}
    if(m.id===actif){
      marques.fill(1,b/3,(b+m.faces.length)/3);
      for(const i of selection)if(i>=0&&i<m.faces.length/3)marques[b/3+i]=2;
    }
  });
  return {...geo,norm,uv,coutures,...couleurs?{couleurs}:{},...bornes(pos,true),marques};
}

function historiqueScene(initial={galbeScene:1,actif:0,objets:[]}){
  const passe=[],futur=[],cache=new Map();
  let scene=initial;
  function borner(){
    const buffers=new Set();
    let mem=0;
    for(const s of [scene,...passe.slice().reverse()]){
      if(s.actifs&&!buffers.has(s.actifs)){buffers.add(s.actifs);mem+=2*JSON.stringify(s.actifs).length}
      const e=s.plateau?.environnement;
      if(e?.hdr&&!buffers.has(e)){
        const {largeur,hauteur}=lirePanorama(e);
        // Réserver la pyramide filtrée même si le premier rendu n’a pas encore eu lieu.
        mem+=2*e.hdr.length+20*largeur*hauteur+65536;
        buffers.add(e);
      }
      for(const {generateur:g} of s.objets)if(g&&!buffers.has(g)){buffers.add(g);mem+=2*g.source.length}
      for(const {squelette:r,mouvement,pilotes,matieres,attache,pile} of s.objets)for(const tab of [r?.os,r?.ik,mouvement,pilotes,matieres,attache,...pile.flatMap(m=>[m.plis,m.poidsPlis,m.plisSommets,m.limites,m.origine,m.cles])])if(tab){
        if(!buffers.has(tab)){buffers.add(tab);mem+=2*JSON.stringify(tab).length}
      }
      for(const {base,texture,carteRugosite,carteNormale,carteMetal,carteEmission,squelette:r,formes,affectation} of s.objets)for(const a of [affectation,base.pos,base.faces,base.uv,base.coutures,base.epingles,r?.indices,r?.poids,
        ...formes?formes.flatMap(f=>[f.indices,f.delta]):[],
        ...base.attributs?tableauxAttributs(base.attributs):[],texture?.pixels,carteRugosite?.pixels,carteNormale?.pixels,carteMetal?.pixels,carteEmission?.pixels]){
        if(a&&!buffers.has(a)){buffers.add(a);mem+=a.byteLength}
      }
      if(mem>67108864){passe.splice(0,passe.indexOf(s)+1);break}
    }
    if(passe.length>40)passe.shift();
  }
  return {
    get scene(){return scene},
    get peutAnnuler(){return !!passe.length},
    get peutRetablir(){return !!futur.length},
    pose:id=>cache.get(id)?.pose,
    evaluer:(t=0,id=0)=>evaluerScene(scene,t,id,cache),
    changer(s){
      evaluerScene(s,0,0,cache);
      passe.push(scene);scene=s;futur.length=0;borner();
    },
    choisir(id){
      if(!scene.objets.some(o=>o.id===id))throw Error('Objet introuvable.');
      scene={...scene,actif:id};
    },
    annuler(){if(passe.length){futur.push(scene);scene=passe.pop()}},
    retablir(){if(futur.length){passe.push(scene);scene=futur.pop()}}
  };
}

// Le maillage reste local. Un parent caché transmet son mouvement sans exporter sa surface.
function exporterSceneAnimee(s){
  if(s.galbeScene>=19)s=cuirePilesScene(s);
  if(s.objets.some(o=>o.attache))s=cuireAttaches(s);
  const pistes=verifierScene(s)?pistesPilotees(s.objets):null;
  const locaux=s.objets.map(o=>({...o,p:[0,0,0],r:[0,0,0],s:[1,1,1],cles:[],parent:0}));
  const meshes=evaluerScene({...s,objets:locaux},0,0,new Map(),true);
  const objets=new Map(s.objets.map(o=>[o.id,o]));
  const ordre=meshes.map(m=>objets.get(m.id));
  for(const [i,m] of meshes.entries())if(m.mouvement||m.formes){
    const {p,r,s,cles}=ordre[i];
    Object.assign(m,{p,r,s,cles});
  }
  for(const o of ordre)if(o.parent&&!ordre.includes(objets.get(o.parent)))ordre.push(objets.get(o.parent));
  function convertir(pose){
    const [x,y,z]=pose.r.map(a=>a*Math.PI/360);
    const cx=Math.cos(x),cy=Math.cos(y),cz=Math.cos(z),sx=Math.sin(x),sy=Math.sin(y),sz=Math.sin(z);
    return {
      translation:[pose.p[0]/1000,pose.p[2]/1000,-pose.p[1]/1000],
      scale:[pose.s[0],pose.s[2],pose.s[1]],
      // Même précision que les quaternions des pistes binaires.
      rotation:[sx*cy*cz-cx*sy*sz,cx*cy*sz-sx*sy*cz,-cx*sy*cz-sx*cy*sz,cx*cy*cz+sx*sy*sz].map(Math.fround)
    };
  }
  return exporterGLB(meshes,(doc,vue)=>{
    const animation={name:'Galbe',channels:[],samplers:[]};
    function acces(tab,type,taille){
      const f=Float32Array.from(tab);
      const a={componentType:5126,type,count:f.length/taille,bufferView:vue(f)};
      if(type==='SCALAR'){
        if(f.some((v,i)=>i&&v<=f[i-1]))throw Error('Clés trop rapprochées pour le GLB.');
        a.min=[f[0]];a.max=[f[f.length-1]];
      }
      return doc.accessors.push(a)-1;
    }
    doc.scenes[0].nodes=[];
    ordre.forEach((o,i)=>{
      const noeud=doc.nodes[i]??={name:o.nom};
      const piste=pistes?.get(o.id);
      Object.assign(noeud,convertir(piste?.poses[0]??poseScene(o,0)));
      const enfants=ordre.flatMap((e,j)=>e.parent===o.id?[j]:[]);
      if(enfants.length)noeud.children=enfants;
      if(!o.parent)doc.scenes[0].nodes.push(i);
      if(!piste&&!o.mouvement&&o.cles.length<2)return;
      const temps=piste?piste.temps:o.mouvement?instantsMouvement(o):[o.cles[0].t];
      if(!piste&&!o.mouvement)for(let j=1;j<o.cles.length;j++){
        const a=o.cles[j-1],b=o.cles[j],dt=b.t-a.t;
        const arc=a.r.reduce((d,x,k)=>d+Math.abs(x-b.r[k]),0);
        // Les tours complets demandent des poses intermédiaires même entre deux clés proches.
        const n=Math.max(4,Math.ceil(dt*30),Math.ceil(arc/60));
        if(temps.length+n>4096)throw Error('Trop de tours pour une piste GLB. Réduis les angles.');
        for(let k=1;k<=n;k++)temps.push(k===n?b.t:a.t+dt*k/n);
      }
      const valeurs=piste?piste.poses.map(convertir):temps.map(t=>convertir(poseScene(o,t)));
      let input;
      for(const [path,k] of [['translation','p'],['rotation','r'],['scale','s']]){
        if(piste||o.mouvement?!valeurs.some(v=>v[path].some((x,j)=>x!==valeurs[0][path][j])):
          !o.cles.some(c=>c[k].some((x,j)=>x!==o.cles[0][k][j])))continue;
        input??=acces(temps,'SCALAR',1);
        const taille=valeurs[0][path].length;
        const output=acces(valeurs.flatMap(v=>v[path]),'VEC'+taille,taille);
        const sampler=animation.samplers.push({input,output,interpolation:'LINEAR'})-1;
        animation.channels.push({sampler,target:{node:i,path}});
      }
    });
    if(animation.channels.length)doc.animations=[animation];
  },s.plateau);
}
