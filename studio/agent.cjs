// Commande autonome assemblée par studio/assembler.py. Les entrées sont des données JSON.
'use strict';
const fs=require('node:fs');
/*CALCUL*/

function lireOctets(chemin,limite,local=false){
  const avant=local&&fs.lstatSync(chemin,{bigint:true});
  if(local&&!avant.isFile())throw Error('Fichier ordinaire requis pour un actif local.');
  const fd=chemin===undefined?0:fs.openSync(chemin,local?
    fs.constants.O_RDONLY|fs.constants.O_NONBLOCK|(fs.constants.O_NOFOLLOW??0):'r');
  try{
    if(local){
      const info=fs.fstatSync(fd,{bigint:true}),apres=fs.lstatSync(chemin,{bigint:true});
      if(![avant,apres].every(f=>f.isFile()&&f.dev===info.dev&&f.ino===info.ino)||!info.isFile())
        throw Error('Source de l’actif remplacée pendant l’ouverture.');
      if(Number(info.size)>limite*1024*1024)throw Error('Document limité à '+limite+' Mio.');
    }
    const morceaux=[];
    let taille=0;
    for(;;){
      const bloc=Buffer.allocUnsafe(65536),n=fs.readSync(fd,bloc,0,bloc.length,null);
      if(!n)break;
      if((taille+=n)>limite*1024*1024)throw Error('Document limité à '+limite+' Mio.');
      morceaux.push(bloc.subarray(0,n));
    }
    return Buffer.concat(morceaux);
  }finally{if(chemin!==undefined)fs.closeSync(fd)}
}
const lireDocument=(chemin,limite)=>new TextDecoder('utf-8',{fatal:true}).decode(lireOctets(chemin,limite));

async function agent([fichier,...args]){
  if(fichier==='--contrat'){
    if(args.length>1)throw Error('Usage --contrat [opération]');
    return contratAgent(args[0]);
  }
  if(fichier==='--outils'){
    if(args.length>1||args[0]?.length>180)throw Error('Indiquer au maximum un filtre de 180 caractères.');
    const resultats=outilsGalbe(args[0]);
    return {total:resultats.length,resultats};
  }
  if(fichier==='--aide'||fichier==='--help')return {
    polygones:'OBJ mixte, faces planes de 3 à 64 coins et quadrangles gauchis. polygones {objet,debut?,limite?} liste les contours et les diagonales. exporterPolygones {objet} écrit la base locale avec --sortie piece.obj, ou nom en session.',
    deplacerPolygones:'Étape de construction. Déplacer les faces OBJ par numéro de contour (à partir de 1), sommets communs compris une seule fois. objet, polygones et delta XYZ en mm locaux. Les voisins doivent rester plans.',
    extruderPolygone:'Étape de construction. Extruder un contour OBJ entier. objet, polygone (à partir de 1), delta XYZ en mm locaux hors du plan. Le dessus garde son numéro et ses UV. flancs donne les nouveaux numéros dans l’ordre du contour.',
    contrat:'--contrat liste les schémas JSON embarqués. --contrat separer décrit les paramètres et donne un exemple. En session, action contrat et operation facultative.',
    instancier:'Requête instancier sur une racine visible fixe. objet, translations XYZ ou grille {nombre,pas} en mm monde, maxTriangles facultatif. --sortie serie.glb, ou nom en session.',
    serie:'Requête serie avec nom, images et fps. --dossier destination, limite (nombre de nouvelles images) et dureeMaxMs facultatives pour suspendre entre deux images. Reprendre avec la même scène et les mêmes réglages.',
    separer:'Étape de construction. Détacher une partie des faces dans un nouvel objet actif, sans fermer les bords. objet, faces (ou selection ou ids), attendu et nom facultatifs. Les deux pièces restent dans le même repère. Exemple Couvercle.json.',
    usage:'node galbe-agent.cjs [piece.galbescene | modele.obj | modele.stl | modele.ply | modele.glb | --creer forme | --vide] [--requete ordre.json | --texture image.png | --rugosite carte.png | --metal metal.png | --emission lumiere.png | --normale relief.png | --hdr studio.hdr] [--sortie piece.galbescene | piece.glb | piece.obj | piece.stl | piece.ply] [--temps 1.5]',
    session:'--session [scene.galbescene] [--dossier destination] lit une ligne JSON par requête {id,revision,requete,controles?}. Révision initiale 0. Lecture sans révision permise. Actions supplémentaires etat, outils, annuler, retablir, rendre (PNG, APNG ou .galbepasses), composer (passes vers PNG ou EXR), verifierMontage, monter (AVI) et exporter (nom, temps facultatif pour OBJ, STL et PLY).',
    importPLY:'PLY 1.0 ASCII ou binaire, maillage en mm Z haut, 48 Mio. RVB sRGB par sommet. Export binaire petit-boutiste à une pose, couleurs actives multipliées par la teinte des faces. Les textures et la transparence ne sont pas cuites.',
    importGLB:'GLB 2.0 local de 96 Mio au plus, conversion des mètres en mm. Une scène de triangles, un clip LINEAR et des PNG RVB intégrés. Peaux Galbe à axes de repos parallèles, rotations des os et jusqu’à huit formes relatives. Les contraintes et les enveloppes d’origine ne sont pas dans le GLB. Utilisable en entrée directe et en session.',
    liquide:'liquide crée un bassin et ses formes. n, pas, poses, taille, hauteur, apport en mm³, source XY et duree. Exemple Bassin.json.',
    fumee:'fumee crée une isosurface instantanée. n, pas, taille, vent XYZ en cellules par pas, turbulence, seuil et graine. Exemple Panache.json.',
    rigides:'Étape rigides pour sphères (rayon) et boîtes (taille XYZ). Par corps, objet, masse, vitesse, rotation en degrés par seconde, frottement, rebond, fixe. Rotules locales ancreA/ancreB. Exemple Balancier.json.',
    tissu:'Étape tissu avec objet, epingles (sommets fixes), vent et gravite locaux, obstacles sphériques, sol, poses, iterations, duree. Option autoCollision {distanceMm} pour séparer les plis. Exemples Voile.json et Pli.json.',
    garnir:'Étape garnir sur objet avec type fibres ou instances, nombre de candidats, graine, axe de coiffage, variation, densite par nom de champ de sommets, distanceMinMm entre racines locales au repos après densité, effectif attendu facultatif. Fibres : longueur, rayon, pointe, courbure, gravite, bruit, segments, cotes. Instances : modele, rotation, echelle, decalage. Sur un support articulé ou déformé, indiquer suivi {duree, cadence, toleranceMm}. Pistes locales pour les instances, jusqu’à huit formes pour les fibres. Contrôle de dérive aux clés et à mi-intervalle.',
    particules:'Étape particules avec objet modèle, nombre, graine, rayon, vitesse, dispersion, rotation, gravite, sol, rebond, duree et cadence. Exemple Etincelles.json.',
    physique:'dynamique transforme de 1 à 16 corps sphériques racines en clés avec gravite, sol, duree, cadence et corps [{objet,rayon,masse,vitesse,rebond}]. Distances en mm, temps en secondes.',
    construction:'--requete seul ou --vide sur stdin pour démarrer à zéro. Action construire ou simuler avec operation construire. Étapes fabriquer, extruderSVG, ajouter, plateau, calerCamera, cadrerCamera, graphe, regenerer, detacherGraphe, regler, definirOrigine, deplacerGroupe, dynamique, rigides, tissu, particules, garnir, liquide, fumee, trajectoire, cinematique, contraindre, charniere, asservir, appliquerPrise, dupliquer, supprimer, extruder, inverser, supprimerFaces, separer, deplacerPolygones, extruderPolygone, matiere, catmullClark, appliquerPile, retopologiser, enveloppe, treillis, cintrer, vriller, trajet, aligner, suivreFace, attacherFace, detacherFace, cuireAttache, sculpter, projeterUV, transformerUV, rangerUV, memoriserUV, activerUV, retirerUV, peindre, colorer, transfererCouleur, cuireMatiere, cuireSurface, champ et commandes de maillage. Identifiants attribués dans l’ordre de création.',
    graphe:'Étape graphe avec parametres typés, valeurs, noeuds, sortie. Sources primitive, recette ou balayer (points, profil XY, pas, echelles), transformer en local, lineaire, radial, repartir sur un rail (entree, nombre, points, axe, torsion, debut, fin) et assembler. regenerer avec objet porteur et valeurs. detacherGraphe avec objet libère les instances.',
    chemin:'echantillonnerRail lit 2 à 256 repères p,x,y,z sur 3k+1 points de Bézier XYZ (4 à 193), avec nombre, axe, torsion en degrés et fractions debut, fin. trajectoire suit ces points avec duree, cadence, orienter (+X), debut, fin et remplacer.',
    pilotes:'asservir relie un objet à des canaux locaux d’autres objets. Tableau pilotes de 1 à 9 relations {source,entree,canal,facteur?,decalage?,min?,max?}, p.x à s.z. Un tableau vide retire les pilotes de cet objet.',
    cinematique:'cinematique programme un bras à deux segments parentés avec objet, coude, bout, cibles [{t,p}], plan xy, xz ou yz, sens, cadence et limites angulaires. contraindre copie ou borne les valeurs locales du canal p, r ou s par axes, avec source, min, max, facteur, decalage et influence.',
    catalogue:'--outils [terme] liste les gestes, raccourcis et exemples Galbe embarqués.',
    rattle:'fabriquer prend recette (texte Galbe) et detail de 12 à 96. Opérations + - & sur box sphere cylx cyly cylz torus cone capsule ellipsoid avec suffixe rot X Y Z facultatif en degrés. Ou @ tour, @ vis, @ sections N X Y Z RX RY …, @ extrude, @ tube, @ bezier, @ grille, @ ico, @ pignon dents module epaisseur rayonAlesage segments. Puis ! ligne, radial, miroir, deplacer, tourner, echelle ou transformer PX PY PZ SX SY SZ RX RY RZ DX DY DZ.',
    creation:'cube, plan, disque, sphere, cylindre, cone ou tore. --metal (bleu brut), --emission (sRGB), --normale (PNG RVB ou RVBA tangent +Y), --texture (couleur) ou --rugosite (vert brut, alpha ignoré) applique un PNG gris ou RVB 8 bits non entrelacé avec ou sans alpha, 2 048 px par côté au plus.',
    actifs:'En session, decrireActif (source .galbescene ou .glb dans --dossier), listerActifs, lierActif (source, empreinte), varierActif (actif, objet, reglages), actualiserActif (actif, precedente, empreinte), detacherActif (actif). Simuler une modification avec action simuler et operation. Actualisation réservée aux sources .galbescene V8 et suivantes à identifiants stables.',
    entree:'Requête JSON sur stdin ou par fichier. Sans requête, inventaire de la scène.',
    faces:'inspecter en mode faces renvoie les indices, centres, normales et aires locales par triangle. selectionner avec type coplanaires (angle en degrés), liees, etendre ou reduire reçoit indices, et retourne les indices utilisables pour extruder ou projeter les UV.',
    passes:'En session, rendre vers un nom .galbepasses. Puis composer avec source, nom PNG et passe composee, premier, fond, alpha, profondeur, normale, objet ou matiere. Masques par id. Composition avec exposition, balance, brume et fond. Révision requise et conservée.',
    hdr:'rendre avec lineaire:true et nom .galbepasses pour conserver la lumière avant exposition. composer avec source et nom .exr pour le RGBA linéaire ou avec graphe {noeuds,sortie} vers PNG ou EXR. Chaque plan de montage accepte aussi graphe.',
    flou:'En session, rendre un APNG avec obturateur en degrés (0 à 360), pasTemporels (2 à 16, défaut 4 si flou actif). Mêmes réglages par plan AVI. Le rapport indique les raccords du montage avec flou.',
    stereo:'rendre en vue camera vers PNG ou APNG avec entraxe et convergence en mm. Largeur par œil. Paire côte à côte, gauche puis droite. mesurerStereo avec largeur, entraxe, convergence, temps (instant ou liste), objet, margePx et maxDisparitePx facultatifs. Disparité horizontale en pixels, droite moins gauche.',
    optique:'En session, rendre en vue camera avec 4, 12 ou 96 échantillons, ouverture (nombre f de 0,5 à 128) et miseAuPoint (profondeur axiale en mm). Ajouter miseAuPointFin en APNG ou dans un plan du montage pour un transfert de netteté sur au moins deux images.',
    montage:'En session, verifierMontage ou monter avec montage {plans,largeur,fps,echantillons,pistes,fond}. Par plan, images, source locale .galbescene ou scène courante, vue, traits, camera, cameraFin, suivre, debut, vitesse, entree et sortie. croise donne le chevauchement en images du plan entrant. Les pistes de chaque plan suivent le fondu, les pistes globales restent continues. Pour monter, ajouter nom en .avi.',
    cadrage:'Étape cadrerCamera avec largeur de 16 à 4096 pixels, margePx facultative, objets (ids visibles), temps (un instant ou de 1 à 61 temps croissants en secondes). Garde la direction et la focale de la caméra du plateau.',
    calage:'Étape calerCamera avec largeur, points [{monde:[x,y,z],ecran:[u,v]}] et maxPx facultatif. Six à 128 correspondances et caméra initiale proche.',
    plateau:'Étape plateau avec plateau {camera,lumieres,environnement} ou null. Caméra {nom,position,cible,focale,capteur,roulis}. Lumières soleil (angle facultatif, demi-angle de 0 à 45 degrés), point ou spot (rayon facultatif en mm). Environnement {rgb,intensite,sol} avec hdr optionnel (Radiance RGBE 2:1, base64, 4 Mio et 1024 × 512 maximum) et rotation de -360 à 360 degrés. Mesure mesurerCadrage avec temps, largeur, points monde et margePx. Étape matiere avec objet, faces et matiere {nom,rgb,metal,rough}, nom existant ou null. Opacité par surface avec opacite de 0 à 1 sur regler, source de graphe ou matière de face.',
    mouvement:'Étapes forme (nom, sélection, delta XYZ ou deltas, influence facultative par champ de sommets), poidsForme (nom, poids), retirerForme (nom), mixer (actions, bandes, pilotes), retirerMouvement. Lecture mesurerMouvement avec objet, temps, fin, cadence, maxPasMm, maxRetourMm, sommets. Exemple Geste.json.',
    prises:'Lecture capturerPrise avec objet, nom, temps, fin et cadence. Étape appliquerPrise sur objet avec prise ou source et intervalle, debut, remplacer, contacts, attendu, maxMm et maxDeg. Transfert des os dans le repère objet.',
    squelette:'Étapes lier (objet, os, ik, exposant), enveloppes (rayons, exposant), peser (sélection de sommets, influences), articuler (os, cles, limites, copier), cinematiqueOs (ik), delier (figer, temps). Lecture mesurerPose avec objet, temps, fin, cadence, maxMm, sommets. Exemple Main.json.',
    retopologie:'Étape retopologiser avec objet, cible en triangles et angle (60°) ou cage (objet dont la base est alignée localement), niveaux (0–2), force de projection (0,5 si subdivision), ecartMaxMm, perteMax (fraction des poids écartés), masquerSource et nom. Copie au repos local avec UV compatibles, peau, formes et mouvement. sculpter accepte forme pour travailler à poids 1 sur une forme isolée.',
    cuisson:'Étape cuireSurface, objet avec UV, source détaillée, taille de 8 à 512 px, distanceMaxMm en mm monde, temps, masquerSource et remplacer. Options margePx de 0 à 32 et occlusion {rayonMm,echantillons de 4 à 64,intensite de 0 à 1} cuite dans la couleur. Renvoie les comptes de texels et la visibilité.',
    charniere:'Étape charniere, objet, axe x/y/z, pivot XYZ dans le parent, limites [min,max] en degrés, angles [{t,angle}], toleranceMm et remplacer. Clés cuites avec contrôle de dérive. Option arret {obstacle,margeMm,precisionMm,maxMesures} sur obstacle statique.',
    svg:'Étape extruderSVG avec svg (texte contenant des chemins fermés), hauteur en mm, toleranceMm et nom. Courbes de Bézier, remplissages nonzero ou evenodd et trous. Exemple Marquage.json.',
    suivi:'En session locale, suivreImages avec images (2 à 120 PNG), point [x,y] ou points (2 à 16 paires), minInliers, tolerancePx, rayon, recherche, seuil, fps et nom APNG facultatif. Analyse seule sans nom. Position et confiance par image. Le modele perspective exige 5 à 16 repères sur le même plan et donne deux homographies et erreurRmsPx. Voir Recalage.jsonl et Perspective.jsonl.',
    travelling:'Étape plateau avec camera.cles (2 à 128 poses t, position, cible et roulis). Optique fixe, interpolation linéaire et GLB animé.',
    coupe:'Étape couperPlan sur un solide fermé. normale XYZ normalisée par Rattle, decalage en mm monde (0 par défaut), côté positif conservé et bouché. Renvoie aire et volumes dans section.',
    subdivision:'Étape catmullClark sur une copie de la base au repos, avec niveaux de 1 à 3, plis par indices d’arêtes, poidsPlis facultatif de 0 à 1 par indice dans le même ordre, plisSommets par couples {sommet,poids}, attendu en quadrilatères, ecartMaxMm facultatif. Contours OBJ explicites, UV par coin, matières, attributs compatibles et poids conservés.',
    aligner:'Poser objet sur cible à temps (0 à 10 s). face et faceCible désignent des triangles évalués. poids et poidsCible barycentriques au centre par défaut, coin et coinCible de 0 à 2 pour les arêtes orientées. Normales opposées, jeuMm signé en monde et torsion en degrés. Pose ponctuelle.',
    criteres:'Étape selectionner avec objet, nom et critere. angle (degrés) ou aire (mm²) avec min et max, composante depuis face, bord pour les arêtes libres. Filtre zone ou selection, attendu et remplacer facultatifs. Hors construction, selectionner reste une lecture.',
    trajet:'Chemin minimal sur les arêtes entre deux sommets depart et arrivee. Enregistre une sélection nom en mode aretes ou sommets. Rapport ordonné et longueurMm. Tube facultatif avec rayon, cotes et nom.',
    vriller:'Rotation par champ de sommets poids entre 0 et 1, angle en degrés, centre et axe XYZ locaux, limiteMm facultative.',
    aplatir:'Modes sommets, aretes ou faces. Projection locale sur le plan ajusté aux sommets uniques. centre et normale XYZ facultatifs, facteur de 0 exclu à 1, limiteMm sur le déplacement maximal.',
    circulariser:'Mode aretes, un cycle simple. Plan et limites comme aplatir. Rayon moyen par défaut, rayon en mm facultatif. regulier par défaut, false conserve les angles.',
    inserer:'Mode faces. Une région plane connexe sans trou. largeur positive en mm et profondeur signée facultative. Renvoie les indices des faces intérieures et les aires du plan initial et du fond.',
    extruderBord:'Mode aretes. Une chaîne ou une boucle de bord. Translation delta [x,y,z] en mm locaux. Renvoie boucle, bordsAvant, bordsApres et les indices ordonnés du bord déplacé.',
    remplirGrille:'Mode aretes. Une boucle libre de n arêtes, n pair ≥ 4. De 1 à n/2 − 1 colonnes (par défaut n/4 arrondi au-dessous), decalage entier de −(n−1) à n−1 depuis le plus petit indice de sommet. Renvoie colonnes, lignes, decalage, bordsAvant, bordsApres et les indices ordonnés du contour.',
    tournerArete:'Mode aretes. Une diagonale entre deux triangles coplanaires formant un quadrilatère convexe, sans couture ni pli UV. Renvoie les extrémités avant et après et le nouvel indice dans indices.',
    mesurerAncrage:'Contrôle en lecture avec les deux triangles, poids, coins, jeuMm, torsion, duree et fps de suivreFace. Tolérances facultatives toleranceMm et toleranceDeg. Retour deriveMaxMm, angleMaxDeg, jeuMinMm, jeuMaxMm, pireDerive et pireAngle.',
    attacherFace:'Liaison persistante de deux triangles. Mêmes paramètres que suivreFace, recalcul sur le support animé et après édition. detacherFace fige la pose à temps. cuireAttache remplace la liaison par des clés. Le GLB reçoit une copie cuite sur duree.',
    pile:'regler.pile accepte catmullClark (valeur 1 à 3, plis, poidsPlis, plisSommets, attendu) et solidifier (valeur en mm, decalage de −1 à 1, constant pour respecter les plans aux angles). Axe z, actif booléen. Transfert des poids, matières et attributs de cage. Dans la pile, cles:[{t,valeur}] anime solidifier (mm), torsion ou courber (degrés), effiler (%), linéairement depuis valeur à 0 s. Après le premier élément animé, combiner les déformations et une coque. Les déformations acceptent les axes x, y et z, origine locale XYZ en mm et limites croissantes [début,fin] entre 0 et 1. La réalisation et le GLB utilisent au plus 8 formes. Voir --contrat regler.',
    suivreFace:'Alignement animé sur un triangle. Paramètres de aligner sans temps, avec duree en secondes, fps de 1 à 30 et toleranceMm. Le rapport donne les clés, les contrôles et la dérive maximale échantillonnée.',
    cintrer:'Cintrer la base locale au repos le long de points de Bézier XYZ (4, 7, …, 193). axe x, y ou z (défaut z), orientation initiale XYZ, torsion en degrés, debut et fin en fractions de longueur, limiteMm facultative. Rapport longueurMm et arcMm.',
    treillis:'Étape treillis sur la base locale au repos. grille [nx,ny,nz] de 2 à 8 points par axe, controles [{point:[i,j,k],delta:[x,y,z]}] à partir de zéro, delta en mm. Facultatifs masque numérique de sommets et limiteMm.',
    revolutionUV:'Étape projeterUV avec mode cylindre ou sphere autour de Z local. Opère sur les faces indiquées ou la pièce entière. Ranger les îlots avant peinture.',
    enveloppe:'Étape enveloppe avec objet, nom et temps facultatifs sauf objet. Crée un solide convexe en coordonnées monde. La source est masquée sauf si masquerSources vaut false.',
    surfaces:'Étapes booleen (objet, outil, operation union/difference/intersection), remailler (detail 12–96), solidifier (epaisseur, decalage, constant), reparer (diametreMaxMm obligatoire, maxCotes 3–256, erreurPlanMm 0–1) pour réorienter les coques et boucher tous les trous plans, projeterSurface (reference), reduire (cible), niveaux (cibles décroissantes). Copies en coordonnées monde, sources conservées. Lecture ecartSurface avec objet, reference et maxMm optionnel.',
    visibilite:'mesurerVisibilite avec objet et caméra de plateau. Options largeur, cible polygonale en pixels, minPixels, minVisible, minIoU et temps en secondes (instant ou liste croissante de 1 à 61 poses). La première surface non transparente sur le rayon central détermine le masque.',
    contacts:'mesurerContact avec entre [id1,id2] et temps comme mesurerVisibilite. Options margeMm, inclusion (true si omis, exige deux solides fermés), minEcartMm, sansPenetration. Chaque pose rapporte la distance entre surfaces, les faces témoins et leur état. Ces deux mesures sont utilisables dans controles en session.',
    controle:'mesurer inspecte les objets visibles après animation et modificateurs, en mm dans le monde. Options temps, objet, entre [id1,id2] pour les origines, ferme et maxTriangles.',
    attributs:'Étape attribuer avec mode sommets, aretes, faces ou coins, nom, type selection, nombre ou vecteur et valeur ou valeurs. Cible par indices, ids, selection nommée, zone ou tous:true. inspecter lit un attribut par nom. retirerAttribut garde les identifiants. effacerAttributs les efface.',
    champ:'champ sur les sommets de la base au repos. Objet, nom, source (point, plan, normale, surface, attribut, texture, courbure ou chemin) et plage. Chemin depuis indices ou selection de sommets, distance minimale sur les arêtes, diagonales comprises, en mm locaux. Les composantes inaccessibles sont exclues. Courbure moyenne signée en mm⁻¹, positive sur une sphère orientée vers l’extérieur et nulle au bord. Pour une texture, canal couleur, rugosite, metal, normale ou emission, composante rouge, vert, bleu ou luminance, neutre dans [0,1] avant masque. Profil lineaire, lisse ou onde. Masque, amplitude locale en mm, sélection nommée par seuil, attendu et remplacer facultatifs.',
    matiere:'cuireMatiere avec objet, largeur, hauteur, noeuds, sortie et remplacer facultatif. Nœuds constante, bruit, voronoi, onde, melange, produit, somme, rampe. Produit couleur, rugosité et normale tangentielle sur UV actifs.',
    transfererCouleur:'Étape transfererCouleur avec objet cible, source, nom, ecartMaxMm en repère local de la cage et remplacer facultatif. Projection de la couleur active au repos vers un vecteur de sommets. Rapport ecartMaxMm et ecartRmsMm.',
    couleurs:'colorer avec objet, nom et mode sommets ou coins pour créer un champ RGB linéaire et le rendre actif. rgb initial et touches en sRGB 8 bits. masque facultatif, nom d’un champ scalaire de sommets entre 0 et 1 pondérant les touches. Avec nom seul, activer un champ vecteur. Avec nom:null, le désactiver. Export et import GLB COLOR_0.',
    peinture:'peindre avec cible {attribut} pour un masque, {os} pour les poids ou {canal} pour couleur, rugosite, metal, emission ou normale. Touches par centre, rayon, force et durete. En UV, fournir rgb ou un dégradé. memoriserUV, activerUV et retirerUV prennent objet et nom.',
    deformation:'Étape transformerSelection avec pivot, echelle, rotation XYZ en degrés, delta et poids facultatif par sommet. Pour sculpter, masque désigne un attribut de sommet. 1 protège, 0 laisse agir.',
    sortie:'Créer ou modifier demande --sortie. Avec une scène et --sortie piece.glb seuls, exporter directement les visibles avec leur animation. Écrasement interdit.',
    aretes:'Pour simuler, indiquer action simuler et le nom du geste dans operation. Les indices du rapport désignent la base obtenue.',
    couteau:'points en mm dans le plan xy, xz, yz ou suivant deux vecteurs de projection locaux. Sans indices. traverser vaut false par défaut. accrochage de 0 à 1000000 en unités du plan (0 par défaut). Le rapport donne les points effectifs.',
    coutures:'Carte UV requise. selectionner retrouve les coutures ou les limitesUV. Réutiliser les indices sur cette même base pour marquer ou effacer.',
    texture:'texturer utilise source (identifiant d’un objet avec la même carte ou null pour retirer) ou image (largeur, hauteur, pixels RVB base64 de haut en bas, 2 048 px par côté au maximum). canal couleur (sRGB, par défaut), normale (RVB brut tangent +Y), metal (bleu brut multiplié par metal), emission (sRGB multipliée par emission, triplet linéaire de 0 à 64) ou rugosite (vert brut multiplié par rough). Sans chemin ni URL.',
    epingles:'Sur une carte UV, inspecter en mode coins lit les indices, coordonnées et épingles. epingler fixe avec marquer à true et libère avec false.',
    depliage:'deplier crée une carte UV. Le champ facultatif faces limite le calcul aux triangles indiqués sur une carte existante, sans doublons. marge de 0 à 0.1 unité UV, 0.01 par défaut.',
    repere:'Base locale, mm, avant modificateurs. Indices à partir de zéro, pages de 256 maximum.',
    exemples:[{action:'inspecter'},{action:'inspecter',objet:1,mode:'aretes',debut:0,limite:8},
      {action:'construire',etapes:[{action:'ajouter',forme:'cube',nom:'Socle'},{action:'regler',objet:1,s:[2,2,.2],rgb:[22,74,164]}]},
      {action:'construire',etapes:[{action:'fabriquer',nom:'Bague',recette:'@ tour 32 8 0 12 0 12 4 8 4 8 0'}]},
      {action:'construire',etapes:[{action:'fabriquer',recette:'@ ico 12 4'},{action:'sculpter',objet:1,origine:[0,0,20],direction:[0,0,-1],rayon:6,force:.4,mode:'gonfler'}]},
      {action:'simuler',objet:1,mode:'sommets',zone:{min:[-15,-15,15],max:[15,15,15]},attendu:4,delta:[0,0,3]},
      {action:'deplacer',objet:1,mode:'aretes',indices:[0,1],attendu:2,delta:[0,0,1]},
      {action:'souder',objet:1,mode:'sommets',indices:[0,1],attendu:2,soudure:'centre'},
      {action:'simuler',objet:1,mode:'aretes',indices:[0],soudure:'distance',distance:0.01},
      {action:'selectionner',objet:1,mode:'aretes',type:'vives'},
      {action:'simuler',operation:'biseauter',objet:1,mode:'aretes',indices:[5],largeur:2,segments:3},
      {action:'biseauter',objet:1,mode:'aretes',indices:[5],largeur:2,segments:3},
      {action:'selectionner',objet:1,mode:'aretes',type:'boucle',indices:[5]},
      {action:'selectionner',objet:1,mode:'aretes',type:'anneau',indices:[5]},
      {action:'couper',objet:1,mode:'aretes',indices:[5],nombre:1,position:0.5},
      {action:'selectionner',objet:1,mode:'aretes',type:'bords'},
      {action:'relier',objet:1,mode:'aretes',indices:[1,24],segments:3,torsion:0},
      {"action":"aplatir","objet":1,"mode":"sommets","indices":[4,5,6,7],"centre":[0,0,14],"normale":[0,0,1],"limiteMm":2},
      {"action":"circulariser","objet":1,"mode":"aretes","indices":[5,6,8,9],"rayon":18,"regulier":true},
      {"action":"inserer","objet":1,"mode":"faces","indices":[2,3],"largeur":3,"profondeur":-2},
      {"action":"extruderBord","objet":1,"mode":"aretes","indices":[0,1],"attendu":2,"delta":[0,0,5]},
      {"action":"remplirGrille","objet":1,"mode":"aretes","indices":[7,11,14,16],"attendu":4,"colonnes":1,"decalage":0},
      {"action":"tournerArete","objet":1,"mode":"aretes","indices":[7],"attendu":1},
      {action:'glisser',objet:1,mode:'sommets',indices:[0],vers:1,facteur:0.25,corrigerUV:false},
      {action:'decouper',objet:1,mode:'aretes',plan:'xy',pasAngle:45,points:[[-6,0],[0,6],[6,0],[0,-6],[-6,0]],traverser:true,percer:true},
      {action:'glisser',objet:1,mode:'aretes',indices:[50,53,56,59,62,65,68,71,74,77,80,83],facteur:0.35},
      {action:'decouper',objet:1,mode:'aretes',plan:'xy',points:[[-20,0],[0,6],[20,0]],traverser:false,accrochage:0.5},
      {action:'selectionner',objet:1,mode:'aretes',type:'limitesUV'},
      {action:'simuler',operation:'texturer',objet:2,source:1},
      {action:'texturer',objet:1,image:{largeur:2,hauteur:1,pixels:'/wAAAP8A'}},
      {action:'simuler',operation:'deplier',objet:1,mode:'aretes',marge:0.01},
      {action:'deplier',objet:1,mode:'aretes',marge:0.01},
      {action:'coutures',objet:1,mode:'aretes',indices:[5],attendu:1,marquer:true},
      {action:'inspecter',objet:1,mode:'coins',debut:0,limite:8},
      {action:'selectionner',objet:1,mode:'coins',type:'epingles'},
      {action:'simuler',operation:'epingler',objet:1,mode:'coins',indices:[0,1],marquer:true},
      {action:'epingler',objet:1,mode:'coins',indices:[0,1],marquer:true},
      {action:'deplier',objet:1,mode:'aretes',faces:[0,1],marge:0.01}]
  };
  if(!fichier)throw Error('Scène requise. Utiliser --aide.');
  const creer=fichier==='--creer',forme=creer?args.shift():null;
  const vide=fichier==='--vide'||fichier==='--requete';
  if(fichier==='--requete')args.unshift(fichier);
  let requete,sortie,texture,canal,temps,dossier;
  for(let i=0;i<args.length;i+=2){
    if(!args[i+1])throw Error('Chemin manquant.');
    if(args[i]==='--requete'&&!requete)requete=args[i+1];
    else if(['--texture','--rugosite','--normale','--metal','--emission','--hdr'].includes(args[i])&&!texture){
      texture=args[i+1];canal=args[i]==='--texture'?'couleur':args[i].slice(2);
    }
    else if(args[i]==='--temps'&&temps===undefined&&/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(args[i+1]))temps=Number(args[i+1]);
    else if(args[i]==='--sortie'&&!sortie)sortie=args[i+1];
    else if(args[i]==='--dossier'&&!dossier)dossier=args[i+1];
    else throw Error('Option inconnue ou répétée.');
  }
  if(texture&&requete)throw Error('Choisir --texture, --rugosite, --normale, --metal, --emission, --hdr ou --requete.');
  const export3D=/\.(glb|obj|stl|ply)$/i.test(sortie||'');
  if(temps!==undefined&&!/\.(obj|stl|ply)$/i.test(sortie||''))throw Error('--temps concerne les sorties OBJ, STL et PLY.');
  const s=vide?{galbeScene:1,actif:0,objets:[]}:creer?
    {galbeScene:1,actif:1,objets:[objetScene(1,forme,primitiveScene(forme))]}:await lireSourceAgent(fichier);
  let req;
  if(canal==='hdr'){
    if(export3D||vide)throw Error('Le panorama exige une scène et une sortie .galbescene.');
    const environnement={rgb:[255,255,255],intensite:1,sol:false,...s.plateau?.environnement,hdr:lireOctets(texture,4).toString('base64')};
    req={action:'construire',etapes:[{action:'plateau',plateau:{...s.plateau,environnement}}]};
  }else if(texture){
    const png=analyserPNG(lireOctets(texture,24));
    if(canal==='normale'&&png.canaux<3)throw Error('Une carte de normales exige un PNG RVB ou RVBA.');
    const data=require('node:zlib').inflateSync(Buffer.concat(png.blocs),{maxOutputLength:png.taille});
    const image=pixelsPNG(png,data,canal!=='couleur'&&canal!=='emission');
    image.pixels=Buffer.from(image.pixels.buffer).toString('base64');
    req={action:'texturer',objet:s.actif,canal,image};
  }else{
    const texte=!requete&&process.stdin.isTTY?'':lireDocument(requete,17);
    if(requete||texte.trim())req=JSON.parse(texte);
    else if(!creer&&!export3D&&!(sortie&&/\.(obj|stl|glb|ply)$/i.test(fichier)))req={action:'inspecter'};
  }
  if(vide&&!estConstruction(req)&&req?.action!=='echantillonnerRail')throw Error('Démarrer à vide exige une construction ou echantillonnerRail.');
  if(req?.action==='serie'){
    if(sortie||temps!==undefined)throw Error('Une série utilise --dossier et ses propres instants.');
    return serieAgent(s,req,dossier);
  }
  if(dossier)throw Error('--dossier est réservé aux sessions et aux séries.');
  if(req?.action==='polygones'||req?.action==='exporterPolygones'){
    if(temps!==undefined)throw Error('Les contours OBJ correspondent à la base locale sans pose.');
    return polygonesAgent(s,req,sortie);
  }
  if(req?.action==='instancier')return exporterInstancesAgent(s,req,sortie);
  const {scene,rapport}=req===undefined?{scene:s,rapport:{action:creer?'creer':'exporter',objet:s.actif}}:
    traiterOrdre(s,req);
  if((req===undefined||rapport.applique===true)!==!!sortie)
    throw Error('--sortie obligatoire uniquement pour créer, modifier ou exporter.');
  if(sortie){
    const info=sauverAgent(scene,sortie,temps);
    if(export3D)Object.assign(rapport,info);
  }
  return rapport;
}

async function lancerAgent([mode,...args]){
  if(mode==='--session')return sessionAgent(args);
  console.log(JSON.stringify({ok:true,...await agent([mode,...args])}));
}
if(require.main!==module)module.exports={lireScene,ecrireScene,evaluerScene,exporterSceneAnimee,traiterOrdre,contratAgent};
else lancerAgent(process.argv.slice(2)).catch(e=>{
  console.log(JSON.stringify({ok:false,...erreurAgent(e)}));
  process.exitCode=1;
});
