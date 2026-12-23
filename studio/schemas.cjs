// Contrats d'entrée embarqués. Les contraintes de géométrie restent vérifiées par la simulation.
function contratAgent(operation){
  const entier=(minimum,maximum)=>({type:'integer',minimum,maximum});
  const nombre=(minimum,maximum)=>({type:'number',minimum,maximum});
  const choix=(...valeurs)=>({enum:valeurs});
  const tableau=(items,minItems,maxItems=minItems)=>({type:'array',items,minItems,maxItems});
  const objetFerme=(properties,required=Object.keys(properties))=>({type:'object',properties,required,additionalProperties:false});
  const exclusifs=(...cles)=>({oneOf:cles.map(k=>({required:[k]}))});
  const texte={type:'string',minLength:1,maxLength:80,pattern:'\\S'},bool={type:'boolean'};
  const objet=entier(1,1e9),temps=nombre(0,10),xyz=tableau(nombre(-1e6,1e6),3);
  const pose={p:xyz,r:tableau(nombre(-36000,36000),3),s:tableau(nombre(.001,1000),3)};
  const indices={...tableau(entier(0,599999),1,600000),uniqueItems:true};
  const faces={...indices,items:entier(0,199999),maxItems:200000};
  const references={ids:{...indices,items:objet},selection:{...texte,maxLength:64},attendu:entier(1,600000)};
  const positif={type:'number',exclusiveMinimum:0,maximum:1e6};
  const rendu={largeur:entier(32,1600),echantillons:choix(1,4,12,96),
    vue:choix('face','dessus','droite','iso','camera','enregistree','planche')};
  const nomFichier=ext=>({type:'string',pattern:'^[a-zA-Z0-9_-]{1,100}\\.('+ext+')$'});
  const definitions=new Map();
  function definir(action,portee,champs,requis,exemple,contraintes={},condition=''){
    const schema={...objetFerme({action:{const:action},...champs},['action',...requis]),...contraintes};
    definitions.set(action,{portee,schema,exemple:{action,...exemple},condition});
  }
  const etape=(...args)=>definir(args.shift(),'etape',...args);
  const requete=(...args)=>definir(args.shift(),'requete',...args);
  const session=(...args)=>definir(args.shift(),'session',...args);
  const rondes=['sphere','cylindre','cone','tore','disque'];
  etape('ajouter',{forme:choix('cube','plan','main',...rondes),segments:entier(6,128),nom:texte},['forme'],{forme:'cube'},
    {if:{required:['segments']},then:{properties:{forme:choix(...rondes)}}});
  etape('fabriquer',{recette:{type:'string',minLength:1,maxLength:16384},detail:entier(12,96),nom:texte},
    ['recette'],{recette:'@ grille 7 5 42 28'});
  etape('dupliquer',{objet,nom:texte},['objet'],{objet:1,nom:'Copie'});
  for(const action of ['supprimer','appliquerPile','detacherGraphe','rangerUV','retirerMouvement','delier'])
    etape(action,{objet},['objet'],{objet:1});
  const poids=tableau(nombre(0,1),3),face=entier(0,199999),coin=entier(0,2);
  const ancrage={objet,cible:objet,face,faceCible:face,coin,coinCible:coin,poids,poidsCible:poids,
    jeuMm:nombre(-1e6,1e6),torsion:nombre(-36000,36000),duree:{...positif,maximum:10},fps:entier(1,30),
    toleranceMm:{type:'number',minimum:0}};
  const requis=['objet','face','cible','faceCible','duree'],exemple={objet:2,face:0,cible:1,faceCible:2,duree:1};
  for(const action of ['attacherFace','suivreFace'])
    etape(action,ancrage,requis,exemple,{},'Chaque triplet de poids a pour somme 1. attacherFace conserve la liaison, suivreFace enregistre le mouvement.');
  etape('detacherFace',{objet,temps},['objet'],{objet:2,temps:.5});
  etape('cuireAttache',{objet},['objet'],{objet:2});
  requete('mesurerAncrage',{...ancrage,toleranceDeg:{type:'number',minimum:0}},requis,exemple);
  const avance={actif:bool,axe:{const:'z'}},obligatoires=['type','actif','axe','valeur'];
  const aretesPli={plis:{...indices,minItems:0},poidsPlis:tableau(nombre(0,1),0,600000),
    plisSommets:tableau(objetFerme({sommet:entier(0,299999),poids:nombre(0,1)}),0,300000),attendu:entier(0,100000)};
  const modificateur={oneOf:[
    objetFerme({type:choix('miroir','reseau','lisser','subdiviser'),
      actif:bool,axe:choix('x','y','z'),valeur:{type:'number'}}),
    ...['torsion','courber','effiler'].map(type=>{
      const valeur=type==='effiler'?nombre(-90,200):nombre(-360,360);
      return objetFerme({type:{const:type},actif:bool,axe:choix('x','y','z'),valeur,
        origine:xyz,limites:tableau(nombre(0,1),2),cles:tableau(objetFerme({t:{...positif,maximum:10},valeur}),1,300)},obligatoires);
    }),
    objetFerme({type:{const:'catmullClark'},...avance,valeur:entier(1,3),...aretesPli},obligatoires),
    objetFerme({type:{const:'solidifier'},...avance,valeur:{type:'number',exclusiveMinimum:0},decalage:nombre(-1,1),constant:bool,
      cles:tableau(objetFerme({t:{...positif,maximum:10},valeur:{type:'number',exclusiveMinimum:0}}),1,300)},obligatoires)
  ]};
  etape('catmullClark',{objet,nom:texte,niveaux:entier(1,3),...aretesPli,
    masquerSource:bool,ecartMaxMm:{type:'number',minimum:0}},['objet'],{objet:1,niveaux:1,attendu:6},{},
    'Nouvelle pièce sur la cage locale au repos. poidsPlis donne un poids par indice de plis dans le même ordre. plisSommets désigne des sommets distincts de la cage. attendu compte les quadrangles, hors triangles et polygones de cinq côtés ou plus.');
  etape('solidifier',{objet,nom:texte,temps,epaisseur:{type:'number',exclusiveMinimum:0},decalage:nombre(-1,1),
    constant:bool,masquerSources:bool},['objet','epaisseur'],{objet:1,epaisseur:1,constant:true},{},
    'Crée une coque en repère monde. constant exige une distance identique à chaque plan incident.');
  const surface={rgb:tableau(entier(0,255),3),rough:nombre(.05,1),metal:nombre(0,1),opacite:nombre(0,1),
    emission:tableau(nombre(0,64),3)};
  etape('matiere',{objet,faces,...references,matiere:{oneOf:[{type:'null'},texte,
    objetFerme({nom:texte,...surface},['nom','rgb','rough','metal'])]}},['objet','matiere'],
    {objet:1,faces:[2,3],matiere:{nom:'Laque',rgb:[208,64,28],metal:.2,rough:.4}},
    {oneOf:[...exclusifs('faces','ids','selection').oneOf,{properties:{matiere:{type:'null'}},
      not:{anyOf:['faces','ids','selection','attendu'].map(k=>({required:[k]}))}}],
      if:{required:['attendu']},then:exclusifs('ids','selection')},'Sans sélection, null retire toutes les matières de face.');
  etape('regler',{objet,nom:texte,groupe:texte,visible:bool,parent:entier(0,1e9),...pose,...surface,
    damier:bool,cles:tableau(objetFerme({t:temps,...pose}),0,301),
    pile:tableau(modificateur,0,16)},['objet'],{objet:1,p:[0,0,12]},
    {minProperties:3},'Clés par temps strictement croissant. Le parent 0 désigne la racine. Après la première clé de pile, combiner les déformations avec une seule coque. Les limites croissent de 0 à 1. Origine locale en mm.');
  for(const [action,extra] of [['separer',{nom:texte}],['supprimerFaces',{}],['inverser',{}],
    ['extruder',{distance:{...nombre(-1e6,1e6),not:{const:0}}}]]){
    const extrusion=action==='extruder';
    etape(action,{objet,faces,...references,...extra},extrusion?['objet','distance']:['objet'],
      {objet:1,faces:[2,3],...extrusion?{distance:2}:{}},{...exclusifs('faces','ids','selection'),
        ...action==='separer'?{}:{if:{required:['faces']},then:{not:{required:['attendu']}}}},
      action==='separer'?'Sélection partielle. Appliquer la pile active et détacher les liaisons avant séparation.':'');
  }
  etape('projeterUV',{objet,mode:choix('xy','xz','yz','boite','cylindre','sphere'),faces:{...faces,minItems:0},...references},
    ['objet','mode'],{objet:1,mode:'boite'},{oneOf:[...exclusifs('faces','ids','selection').oneOf,{not:{anyOf:['faces','ids','selection'].map(k=>({required:[k]}))}}],
      if:{required:['attendu']},then:exclusifs('ids','selection')});
  const zone=objetFerme({min:xyz,max:xyz});
  const delta={...xyz,not:{const:[0,0,0]}};
  etape('definirOrigine',{objet,delta},['objet','delta'],{objet:1,delta:[0,0,-15]}, {},
    'Décalage local en mm sur base rigide sans pile active. Pose de l’objet et de ses enfants directs libre et statique.');
  etape('deplacerGroupe',{groupe:texte,objets:{...tableau(objet,1,64),uniqueItems:true},delta},['delta'],
    {groupe:'Collection',delta:[10,0,0]},exclusifs('groupe','objets'),
    'Déplacement monde en mm, objets masqués inclus. Les descendants suivent une seule fois. Racines choisies et parents statiques.');
  const aretes={const:'aretes'};
  function edition(action,mode,extra,obligatoires,exemple,condition=''){
    requete(action,{objet,mode,indices,zone,...references,...extra},['objet','mode',...obligatoires],{objet:1,...exemple},
      exclusifs('indices','ids','selection','zone'),condition);
  }
  edition('deplacer',choix('sommets','aretes'),{delta},['delta'],{mode:'sommets',indices:[0],delta:[0,0,1]});
  edition('tournerArete',aretes,{},[],{mode:'aretes',indices:[7]},'Une diagonale commune à deux triangles coplanaires convexes.');
  edition('extruderBord',aretes,{delta},['delta'],{mode:'aretes',indices:[0,1],delta:[0,0,5]},'Sur un plan, chaîne ou boucle de bord libre.');
  edition('remplirGrille',aretes,{colonnes:entier(1,99999),decalage:{type:'integer'}},[],
    {mode:'aretes',indices:[7,11,14,16],colonnes:1},'Sur un cube dont les faces 2 et 3 ont été retirées. Boucle libre paire.');
  edition('biseauter',aretes,{largeur:positif,segments:entier(1,8)},['largeur'],
    {mode:'aretes',indices:[0],largeur:1,segments:3});
  edition('relier',aretes,{segments:entier(1,8),torsion:entier(-Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER)},[],
    {mode:'aretes',indices:[0,5]},'Deux boucles de bord distinctes. Exemple sur un cube dont on a retiré les faces 4 à 11.');
  edition('couper',aretes,{nombre:entier(1,8),position:{type:'number',exclusiveMinimum:0,exclusiveMaximum:1}},[],
    {mode:'aretes',indices:[5],nombre:1,position:.5});
  const ajustement={facteur:{type:'number',exclusiveMinimum:0,maximum:1},centre:xyz,normale:delta,limiteMm:{type:'number',minimum:0}};
  edition('aplatir',choix('sommets','aretes','faces'),ajustement,[],{mode:'faces',indices:[2,3],normale:[0,0,1]});
  definitions.get('aplatir').schema.allOf=[{if:{properties:{mode:{const:'faces'}}},then:{not:{required:['zone']}}}];
  edition('circulariser',aretes,{...ajustement,rayon:positif,regulier:bool},[],
    {mode:'aretes',indices:[0,1,3,4],rayon:12},'Sur un plan, sélectionner un cycle simple.');
  edition('souder',choix('sommets','aretes'),{soudure:choix('centre','distance'),distance:nombre(0,1e6)},['soudure'],
    {mode:'sommets',indices:[0,1],soudure:'centre'});
  Object.assign(definitions.get('souder').schema,{if:{properties:{soudure:{const:'distance'}}},
    then:{required:['distance']},else:{not:{required:['distance']}}});
  edition('glisser',choix('sommets','aretes'),{facteur:{type:'number',exclusiveMinimum:-1,exclusiveMaximum:1,not:{const:0}},
    vers:entier(0,299999),corrigerUV:bool},['facteur'],{mode:'sommets',indices:[0],vers:1,facteur:.25});
  Object.assign(definitions.get('glisser').schema,{if:{properties:{mode:{const:'sommets'}}},
    then:{required:['vers'],properties:{facteur:{exclusiveMinimum:0},indices:{maxItems:1},ids:{maxItems:1}}},
    else:{not:{anyOf:[{required:['vers']},{required:['corrigerUV']}]}}});
  requete('inserer',{objet,mode:{const:'faces'},indices:faces,...references,largeur:positif,profondeur:nombre(-1e6,1e6)},
    ['objet','mode','largeur'],{objet:1,mode:'faces',indices:[2,3],largeur:2},exclusifs('indices','ids','selection'));
  edition('coutures',aretes,{marquer:bool},['marquer'],{mode:'aretes',indices:[0],marquer:true},'Carte UV requise.');
  requete('epingler',{objet,mode:{const:'coins'},indices,ids:references.ids,selection:texte,marquer:bool},['objet','mode','marquer'],
    {objet:1,mode:'coins',indices:[0],marquer:true},exclusifs('indices','ids','selection'),'Carte UV requise.');
  requete('deplier',{objet,mode:aretes,faces,marge:nombre(0,.1)},['objet','mode'],{objet:1,mode:'aretes',marge:.01},{},
    'Exemple sur un plan. Marquer des coutures pour ouvrir les îlots fermés.');
  const coord=nombre(-1e9,1e9);
  requete('decouper',{objet,mode:aretes,points:tableau(tableau(coord,2),2,64),plan:{oneOf:[choix('xy','xz','yz'),tableau(tableau(coord,3),2)]},
    traverser:bool,percer:bool,accrochage:nombre(0,1e6),pasAngle:choix(...Array.from({length:180},(_,i)=>i+1).filter(n=>360%n===0))},
    ['objet','mode','points'],{objet:1,mode:'aretes',points:[[-20,1],[20,1]]},
    {if:{required:['percer'],properties:{percer:{const:true}}},then:{required:['traverser'],properties:{traverser:{const:true}}}});
  const dimension=entier(1,2048);
  requete('texturer',{objet,canal:choix('couleur','rugosite','normale','metal','emission'),source:{anyOf:[objet,{type:'null'}]},
    image:objetFerme({largeur:dimension,hauteur:dimension,pixels:{type:'string',minLength:4,maxLength:16777216,pattern:'^[A-Za-z0-9+/]+$'}})},
    ['objet'],{objet:1,image:{largeur:1,hauteur:1,pixels:'////'}},exclusifs('image','source'),'RVB8 en base64, quatre caractères par pixel.');
  requete('inspecter',{objet,mode:choix('sommets','aretes','faces','coins'),debut:entier(0,600000),limite:entier(1,256),attribut:texte},
    [],{},{oneOf:[{maxProperties:1},{required:['objet','mode']}]});
  requete('mesurer',{objet,temps,entre:tableau(objet,2),maxTriangles:entier(0,200000),ferme:bool},[],{temps:0});
  const ajout=definitions.get('ajouter').exemple;
  const etapes=tableau({type:'object',required:['action'],properties:{action:{type:'string'}}},1,64);
  const vue=objetFerme({az:nombre(-1e6,1e6),el:nombre(-Math.PI/2,Math.PI/2),zoom:nombre(.04,30),mid:xyz,
    diam:nombre(1e-10,4e6),pan:tableau(nombre(-1e8,1e8),2),t:temps,soleil:nombre(-180,180),largeur:choix(512,960,1600),fond:choix('studio','dark','transparent')});
  requete('construire',{etapes,vue},['etapes'],{etapes:[ajout]}, {},
    'Valider chaque étape séparément. Utiliser simuler avec operation construire avant application.');
  // Les mêmes paramètres servent à la simulation et à la commande directe.
  const simulations=[...definitions].filter(([a,d])=>d.portee==='requete'&&!['inspecter','mesurer','mesurerAncrage'].includes(a));
  requete('simuler',{operation:choix(...simulations.map(([a])=>a))},['operation'],
    {operation:'construire',etapes:[ajout]},{},'Simulation sans écriture. Les étapes de construction peuvent être simulées en lot.');
  if(operation==='simuler'){
    const schema=definitions.get('simuler').schema;
    for(const [,{schema:s}] of simulations)for(const k of Object.keys(s.properties))schema.properties[k]??={};
    schema.oneOf=simulations.map(([a,{schema:s}])=>({...s,required:[...s.required,'operation'],
      properties:{...s.properties,action:{const:'simuler'},operation:{const:a}}}));
  }
  const sansIndices={not:{anyOf:['indices','selection','ids'].map(k=>({required:[k]}))}};
  const parType=(mode,type,choixIndices)=>({required:['type'],properties:{mode:{const:mode},type:choix(...type)},...choixIndices});
  const avecIndices=exclusifs('indices','ids','selection');
  requete('selectionner',{objet,mode:choix('sommets','aretes','faces','coins'),indices,...references,type:{type:'string'},angle:nombre(0,90)},
    ['objet','mode'],{objet:1,mode:'aretes',type:'vives'},
    {if:{required:['angle']},then:{required:['type'],properties:{type:{const:'coplanaires'}}},
      oneOf:[{not:{anyOf:[{required:['indices']},{required:['type']}]},...exclusifs('ids','selection')},
        parType('aretes',['vives','bords','coutures','limitesUV'],sansIndices),
        parType('aretes',['boucle','anneau'],avecIndices),parType('coins',['epingles'],sansIndices),
        parType('faces',['coplanaires','liees','etendre','reduire'],avecIndices)]});
  for(const action of ['etat','annuler','retablir'])session(action,{},[],{});
  session('outils',{filtre:{type:'string',maxLength:180}},[],{filtre:'bord'});
  session('contrat',{operation:texte},[],{operation:'separer'});
  const origine='Base locale issue d’un OBJ contenant au moins une face de 4 à 64 coins, avec ses attributs d’origine.';
  etape('deplacerPolygones',{objet,polygones:{...faces,items:entier(1,200000)},delta},
    ['objet','polygones','delta'],{objet:1,polygones:[2],delta:[0,0,2]}, {},
    origine+' Numéros de contours à partir de 1. Les voisins doivent rester plans et simples.');
  etape('extruderPolygone',{objet,polygone:entier(1,200000),delta},
    ['objet','polygone','delta'],{objet:1,polygone:2,delta:[0,0,2]}, {},
    origine+' Un seul contour par étape, déplacement hors du plan de la face. Base rigide sans pile active ni matières par face.');
  requete('polygones',{objet,debut:entier(0,200000),limite:entier(1,256)},['objet'],{objet:1,limite:8},{},origine);
  session('exporterPolygones',{objet,nom:nomFichier('obj')},['nom','objet'],{objet:1,nom:'contours.obj'},{},
    origine+' Hors session, remplacer nom par --sortie.');
  session('exporter',{nom:nomFichier('galbescene|glb|obj|stl|ply'),temps},['nom'],{nom:'piece.glb'},
    {if:{required:['temps']},then:{properties:{nom:nomFichier('obj|stl|ply')}}});
  session('instancier',{nom:nomFichier('glb'),objet,translations:tableau(xyz,1,10000),
    grille:objetFerme({nombre:tableau(entier(1,10000),3),pas:xyz}),maxTriangles:entier(1,50000000)},
    ['nom','objet'],{objet:1,nom:'grille.glb',grille:{nombre:[3,2,1],pas:[40,40,0]}},
    exclusifs('grille','translations'),'Racine visible et statique. 10 000 instances au total. Hors session, remplacer nom par --sortie.');
  const fps=entier(1,30);
  session('serie',{nom:{type:'string',pattern:'^[a-zA-Z0-9_-]{1,100}$'},debut:temps,images:entier(1,301),fps,...rendu,limite:entier(0,301),dureeMaxMs:entier(0,86400000)},
    ['nom','images','fps'],{nom:'Plan',images:3,fps:24,largeur:320,limite:1},{},'Reprendre dans le même dossier avec les mêmes réglages. Seules limite et dureeMaxMs peuvent varier.');
  session('rendre',{nom:nomFichier('png|apng|galbepasses'),temps,...rendu,debut:temps,fin:temps,fps,lineaire:{const:true},
    ouverture:nombre(.5,128),miseAuPoint:nombre(.01,1e7),miseAuPointFin:nombre(.01,1e7),obturateur:nombre(0,360),
    pasTemporels:entier(2,16),entraxe:nombre(0,1e6),convergence:nombre(.01,1e7)},['nom'],{nom:'vue.png',largeur:320},
    {dependencies:{entraxe:['convergence'],convergence:['entraxe'],ouverture:['miseAuPoint'],miseAuPoint:['ouverture'],miseAuPointFin:['miseAuPoint']},
     if:{properties:{nom:nomFichier('apng')}},then:{required:['debut','fin','fps'],not:{required:['temps']}},
     else:{not:{anyOf:['debut','fin','fps','obturateur','pasTemporels','miseAuPointFin'].map(k=>({required:[k]}))}}});
  const entete={action:'contrat',version:1,unites:{distance:'mm',rotation:'degrés',az:'radians',el:'radians',temps:'s',indices:'base 0'}};
  if(operation===undefined)return {...entete,operations:[...definitions.keys()].sort()};
  if(!definitions.has(operation))throw Object.assign(Error('Contrat inconnu. Consulter --contrat ou --outils.'),
    {diagnostic:{code:'CONTRAT_INCONNU',champ:'operation'}});
  return {...entete,operation,...definitions.get(operation)};
}
