// SVG planaire en millimètres. La scène utilise Y vers le haut et Z pour l'épaisseur.
function extruderSVG(etape,compter,champs){
  champs(etape,['action','nom','svg','hauteur','toleranceMm'],'le profil SVG');
  const {svg,hauteur,toleranceMm=.1}=etape;
  const refus=raison=>{throw Error('Profil SVG — '+raison+'.')};
  if(typeof svg!=='string'||!svg.length||svg.length>65536)refus('texte limité à 64 Kio');
  if(!Number.isFinite(hauteur)||hauteur<=0||hauteur>10000)refus('hauteur positive de 10 000 mm maximum attendue');
  if(!Number.isFinite(toleranceMm)||toleranceMm<.001||toleranceMm>10)refus('tolérance de 0,001 à 10 mm attendue');
  const espaces='[ \\t\\n\\r]';
  const attribut=new RegExp(espaces+'+([a-zA-Z][a-zA-Z-]*)'+espaces+'*='+espaces+'*(["\'])([^"\'<>&]*)\\2','y');
  function attributs(texte,autorises){
    const valeurs=Object.create(null);
    let i=0;
    while(i<texte.length){
      attribut.lastIndex=i;
      const m=attribut.exec(texte);
      if(!m){
        if(/^[ \t\r\n]*$/.test(texte.slice(i)))break;
        refus('attribut mal formé');
      }
      if(!autorises.includes(m[1])||Object.hasOwn(valeurs,m[1]))refus('attribut inconnu ou répété « '+m[1]+' »');
      valeurs[m[1]]=m[3];i=attribut.lastIndex;
    }
    return valeurs;
  }
  const doc=/^[ \t\r\n]*<svg\b([^<>]*)>([\s\S]*)<\/svg>[ \t\r\n]*$/.exec(svg);
  if(!doc)refus('racine svg unique attendue');
  const racine=attributs(doc[1],['xmlns','fill-rule','viewBox']);
  if(racine.xmlns!==undefined&&racine.xmlns!=='http://www.w3.org/2000/svg')refus('espace de noms inconnu');
  const regle=r=>{
    if(r!=='evenodd'&&r!=='nonzero')refus('fill-rule doit valoir evenodd ou nonzero');
    return r;
  };
  const defaut=regle(racine['fill-rule']??'nonzero');
  const nombre='[+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][+-]?\\d+)?';
  const lexeme=new RegExp(nombre+'|[a-zA-Z]|[,]|[ \\t\\r\\n]+','y');
  function lire(texte){
    let i=0,virgule=false;
    const tokens=[];
    while(i<texte.length){
      lexeme.lastIndex=i;
      const m=lexeme.exec(texte);
      if(!m)refus('caractère non pris en charge dans les données');
      i=lexeme.lastIndex;
      if(/^[ \t\r\n]/.test(m[0]))continue;
      if(m[0]===','){
        if(virgule||typeof tokens.at(-1)!=='number')refus('virgule mal placée');
        virgule=true;continue;
      }
      if(/^[a-zA-Z]$/.test(m[0])){
        if(virgule)refus('nombre manquant après la virgule');
        tokens.push(m[0]);
      }else{
        const n=Number(m[0]);
        if(!Number.isFinite(n)||Math.abs(n)>20000)refus('nombre hors limites');
        tokens.push(n);
      }
      virgule=false;
    }
    if(virgule)refus('virgule finale');
    return tokens;
  }
  const boite=racine.viewBox===undefined?[0,0,1,1]:lire(racine.viewBox);
  if(boite.length!==4||!boite.every(Number.isFinite)||boite[2]<=0||boite[3]<=0)refus('viewBox invalide');
  let points=0,contours=0;
  function chemin(d){
    const t=lire(d),anneaux=[];
    let i=0,cmd='',p=[0,0],anneau=null,ctrl=null,precedent='';
    // Une commande relative peut finir à 0,9999999999999999 au lieu de 1.
    // Arrondir dans le repère du profil avant la fermeture et la découpe en bandes.
    const mm=x=>Math.round(x*1e9)/1e9;
    const egal=(a,b)=>a[0]===b[0]&&a[1]===b[1];
    const ajouter=v=>{
      if(++points>512)refus('512 points aplatis maximum');
      anneau.push([mm(v[0]-boite[0]),mm(boite[1]-v[1])]);
    };
    const milieu=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
    function courbe(poles,niveau){
      const a=poles[0],b=poles.at(-1),dx=b[0]-a[0],dy=b[1]-a[1],l=dx*dx+dy*dy;
      // Le tube de tolérance du segment est convexe et contient la courbe
      // dès qu'il contient chacun des points de contrôle de Bézier.
      if(poles.slice(1,-1).every(([x,y])=>{
        const f=l?Math.min(1,Math.max(0,((x-a[0])*dx+(y-a[1])*dy)/l)):0;
        return Math.hypot(x-a[0]-f*dx,y-a[1]-f*dy)<=toleranceMm;
      })){ajouter(b);return}
      if(niveau===18)refus('limite de subdivision des courbes');
      let ligne=poles;
      const gauche=[a],droite=[b];
      while(ligne.length>1){
        ligne=ligne.slice(1).map((v,j)=>milieu(ligne[j],v));
        gauche.push(ligne[0]);droite.push(ligne.at(-1));
      }
      courbe(gauche,niveau+1);courbe(droite.reverse(),niveau+1);
    }
    while(i<t.length){
      if(typeof t[i]==='string')cmd=t[i++];
      const k=cmd.toUpperCase(),rel=cmd!==k;
      if(!['M','L','H','V','C','Q','S','T','Z'].includes(k))refus('commande de chemin non prise en charge');
      if(!anneau&&k!=='M')refus('M attendu au début de chaque contour');
      const coord=()=>{
        if(typeof t[i]!=='number')refus('coordonnées manquantes');
        return t[i++];
      };
      const xy=()=>[coord()+(rel?p[0]:0),coord()+(rel?p[1]:0)];
      if(k==='M'){
        if(anneau)refus('contour ouvert avant M');
        if(++contours>64)refus('64 contours maximum');
        p=xy();anneau=[];ajouter(p);cmd=rel?'l':'L';
      }else if(k==='Z'){
        if(egal(anneau[0],anneau.at(-1))&&anneau.length>1){anneau.pop();points--}
        if(anneau.length<3)refus('contour fermé de trois points minimum attendu');
        p=[anneau[0][0]+boite[0],boite[1]-anneau[0][1]];anneaux.push(anneau);anneau=null;cmd='';
      }else if(k==='H'||k==='V'||k==='L'){
        p=k==='L'?xy():k==='H'?[coord()+(rel?p[0]:0),p[1]]:[p[0],coord()+(rel?p[1]:0)];
        ajouter(p);
      }else{
        const cubic=k==='C'||k==='S';
        const reflechir=(cubic?['C','S']:['Q','T']).includes(precedent);
        const a=k==='S'||k==='T'?(reflechir?[2*p[0]-ctrl[0],2*p[1]-ctrl[1]]:p):xy();
        ctrl=cubic?xy():a;
        const fin=xy();
        courbe(cubic?[p,a,ctrl,fin]:[p,ctrl,fin],0);p=fin;
      }
      precedent=k;
    }
    if(anneau||!anneaux.length)refus('chaque contour doit se terminer par Z');
    return anneaux;
  }
  const chemins=[],corps=doc[2],balise=/<path\b([^<>]*?)(?:\/>|>[ \t\n\r]*<\/path>)/y;
  let i=0;
  while(i<corps.length){
    if(/[ \n\t\r]/.test(corps[i])){i++;continue}
    balise.lastIndex=i;
    const m=balise.exec(corps);
    if(!m)refus('seuls les éléments path sont admis');
    i=balise.lastIndex;
    if(chemins.length===32)refus('32 chemins maximum');
    const a=attributs(m[1],['d','fill-rule']);
    if(!a.d)refus('attribut d manquant');
    const anneaux=chemin(a.d),partie=[regle(a['fill-rule']??defaut),anneaux.length];
    for(const anneau of anneaux){
      partie.push(anneau.length);
      for(const [x,y] of anneau)partie.push(x,y);
    }
    chemins.push(partie.join(' '));
  }
  if(!chemins.length)refus('aucun chemin');
  compter(svg.length+points*points);
  const base=fabriquer(['@ ajour',hauteur,chemins.length,...chemins].join(' '),36);
  // Les faces supérieures portent l'aire remplie, y compris les îlots et les trous.
  const {faces,pos}=base;
  let aireMm2=0;
  for(let f=0;f<faces.length;f+=3){
    const [a,b,c]=[faces[f]*3,faces[f+1]*3,faces[f+2]*3];
    if(pos[a+2]===hauteur&&pos[b+2]===hauteur&&pos[c+2]===hauteur)
      aireMm2+=((pos[b]-pos[a])*(pos[c+1]-pos[a+1])-(pos[b+1]-pos[a+1])*(pos[c]-pos[a]))/2;
  }
  compter(faces.length+pos.length);
  return {base,rapport:{chemins:chemins.length,contours,points,hauteur,toleranceMm,aireMm2,volumeMm3:aireMm2*hauteur,triangles:faces.length/3}};
}
