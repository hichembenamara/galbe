
// Échange synchrone. Les vues de la sortie ne restent valables que jusqu'au prochain calcul.
use std::cell::RefCell;

thread_local! {
    static INPUT: RefCell<[u8; 16384]> = const { RefCell::new([0; 16384]) };
    static OUTPUT: RefCell<Result<Mesh, String>> = const { RefCell::new(Err(String::new())) };
    // Pivot, échelle, angles, translation puis blocs de 2048 quadruplets XYZ et poids.
    static BLOC: RefCell<[f64; 12+2048*4]> = const { RefCell::new([0.0; 12+2048*4]) };
}

#[unsafe(no_mangle)]
pub extern "C" fn bloc_ptr() -> *mut f64 {
    BLOC.with(|b| b.as_ptr().cast())
}

#[unsafe(no_mangle)]
pub extern "C" fn filtre_bloc(w:usize,h:usize,seuil:f64) -> bool {
    if w>32 || h>32 { return false; }
    BLOC.with_borrow_mut(|b| {
        let Ok(rgb)=filtre::filtrer(&b[..8*w*h],w,h,seuil) else { return false; };
        b[..rgb.len()].copy_from_slice(&rgb);
        true
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn cadrage_bloc(n: usize, sx:f64, sy:f64) -> bool {
    if n==0 || n>2048 { return false; }
    BLOC.with_borrow_mut(|b| {
        let Ok(e) = cadrage::enveloppe(&b[..3*n],sx,sy) else { return false; };
        b[..5].copy_from_slice(&e);
        true
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn cadrage_fin(sx:f64, sy:f64) -> bool {
    BLOC.with_borrow_mut(|b| {
        let Ok(delta) = cadrage::ajuster([b[0],b[1],b[2],b[3],b[4]],sx,sy) else { return false; };
        b[..3].copy_from_slice(&delta);
        true
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn transformer_bloc(n: usize) -> bool {
    if n == 0 || n > 2048 { return false; }
    BLOC.with_borrow_mut(|b| {
        let param = |i: usize| [b[i],b[i+1],b[i+2]];
        let Ok(f) = reseau::transformation(param(0), param(3), param(6), param(9)) else { return false; };
        for ligne in b[12..12+n*4].chunks_exact_mut(4) {
            if !(0.0..=1.0).contains(&ligne[3]) { return false; }
            let p = f([ligne[0],ligne[1],ligne[2]],ligne[3]);
            if !p.iter().all(|v| v.abs() <= 1e6) { return false; }
            ligne[..3].copy_from_slice(&p);
        }
        true
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn input_ptr() -> *mut u8 {
    INPUT.with(|input| input.as_ptr().cast())
}

#[unsafe(no_mangle)]
pub extern "C" fn build(len: usize, detail: u32) -> bool {
    let result = INPUT.with_borrow(|input| {
        if !(12..=96).contains(&detail) {
            return Err("détail hors de 12 à 96".to_owned());
        }
        let bytes = input.get(..len).ok_or("recette limitée à 16 Kio")?;
        let text = std::str::from_utf8(bytes).map_err(|_| "texte UTF-8 attendu")?;
        scene::build(text, detail as u8)
    });
    let ok = result.is_ok();
    OUTPUT.set(result);
    ok
}

#[unsafe(no_mangle)]
pub extern "C" fn pos_ptr() -> usize {
    OUTPUT.with_borrow(|out| out.as_ref().map_or(0, |m| m.vertices.as_ptr() as usize))
}

#[unsafe(no_mangle)]
pub extern "C" fn pos_len() -> usize {
    OUTPUT.with_borrow(|out| out.as_ref().map_or(0, |m| 3 * m.vertices.len()))
}

#[unsafe(no_mangle)]
pub extern "C" fn idx_ptr() -> usize {
    OUTPUT.with_borrow(|out| out.as_ref().map_or(0, |m| m.faces.as_ptr() as usize))
}

#[unsafe(no_mangle)]
pub extern "C" fn idx_len() -> usize {
    OUTPUT.with_borrow(|out| out.as_ref().map_or(0, |m| 3 * m.faces.len()))
}

#[unsafe(no_mangle)]
pub extern "C" fn err_ptr() -> usize {
    OUTPUT.with_borrow(|out| out.as_ref().err().map_or(0, |e| e.as_ptr() as usize))
}

#[unsafe(no_mangle)]
pub extern "C" fn err_len() -> usize {
    OUTPUT.with_borrow(|out| out.as_ref().err().map_or(0, String::len))
}

// Les deux tampons d'entrée sont remplacés à chaque appel, y compris après un refus.
thread_local! {
    static PLIS_SOMMETS: RefCell<Vec<f64>> = const { RefCell::new(Vec::new()) };
    static DRAPEAUX: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
    static SOURCES: RefCell<Option<[Mesh;2]>> = const { RefCell::new(None) };
    static CHAMP: RefCell<Vec<f64>> = const { RefCell::new(Vec::new()) };
    static BILAN: RefCell<[f64;5]> = const { RefCell::new([0.0;5]) };
    static CONTACT: RefCell<[f64;8]> = const { RefCell::new([0.0;8]) };
    static HAUTEURS: RefCell<Vec<f64>> = const { RefCell::new(Vec::new()) };
    static HDR: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
    static PANORAMA: RefCell<Vec<f32>> = const { RefCell::new(Vec::new()) };
    static CARTES: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
    static REPERES: RefCell<Vec<[f64;12]>> = const { RefCell::new(Vec::new()) };
    static UV_RAIL: RefCell<Vec<f32>> = const { RefCell::new(Vec::new()) };
    static COUTURES_RAIL: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

#[unsafe(no_mangle)]
pub extern "C" fn rail_uv() -> usize {
    UV_RAIL.with_borrow(|v| v.as_ptr() as usize)
}

#[unsafe(no_mangle)]
pub extern "C" fn rail_coutures() -> usize {
    COUTURES_RAIL.with_borrow(|v| v.as_ptr() as usize)
}

#[unsafe(no_mangle)]
pub extern "C" fn rail_calculer(controles: usize, n: usize, profil: usize) -> usize {
    REPERES.set(Vec::new());
    UV_RAIL.set(Vec::new());
    COUTURES_RAIL.set(Vec::new());
    BILAN.set([0.;5]);
    let resultat=BLOC.with_borrow(|bloc| {
        if !(4..=193).contains(&controles) || profil>256 { return Err("taille de rail ou profil invalide".into()); }
        let fin=8+3*controles;
        let (points,_)=bloc[8..fin].as_chunks::<3>();
        let (section,_)=bloc[fin..fin+2*profil].as_chunks::<2>();
        calculer_rail(points,n,section,bloc[..8].try_into().unwrap())
    });
    match resultat {
        Ok((rep,longueur,mesh,uv,coutures)) => {
            let ptr=rep.as_ptr() as usize;
            REPERES.set(rep);
            BILAN.set([longueur,0.,0.,0.,0.]);
            UV_RAIL.set(uv);
            COUTURES_RAIL.set(coutures);
            OUTPUT.set(Ok(mesh));
            ptr
        }
        Err(message) => {
            OUTPUT.set(Err(message));
            0
        }
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn panorama_preparer(n: usize) -> usize {
    PANORAMA.set(Vec::new());
    HDR.set(Vec::new());
    BILAN.set([0.0;5]);
    if n==0 || n>4*1024*1024 { return 0; }
    HDR.set(vec![0;n]);
    HDR.with_borrow_mut(|v| v.as_mut_ptr() as usize)
}

#[unsafe(no_mangle)]
pub extern "C" fn panorama_decoder() -> usize {
    let source=HDR.take();
    match panorama::decoder(&source) {
        Ok((w,h,pixels)) => {
            BILAN.set([w as f64,h as f64,0.0,0.0,0.0]);
            let ptr=pixels.as_ptr() as usize;
            PANORAMA.set(pixels);
            OUTPUT.set(Err(String::new()));
            ptr
        }
        Err(message) => {
            PANORAMA.set(Vec::new());
            BILAN.set([0.0;5]);
            OUTPUT.set(Err(message));
            0
        }
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn motifs_calculer(largeur: usize, hauteur: usize, taille: usize) -> usize {
    CARTES.set(Vec::new());
    let resultat = BLOC.with_borrow(|bloc| {
        let programme = bloc.get(..taille).ok_or("programme de matière trop long")?;
        motifs::cuire(largeur, hauteur, programme)
    });
    match resultat {
        Ok(cartes) => {
            let ptr = cartes.as_ptr() as usize;
            CARTES.set(cartes);
            OUTPUT.set(Err(String::new()));
            ptr
        }
        Err(message) => {
            OUTPUT.set(Err(message));
            0
        }
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn hauteurs_ptr() -> usize {
    HAUTEURS.with_borrow(|v| v.as_ptr() as usize)
}

fn publier_fluide(result: Result<(Mesh,Vec<f64>,[f64;4]),String>) -> bool {
    HAUTEURS.set(Vec::new());
    BILAN.set([0.0;5]);
    let ok = result.is_ok();
    OUTPUT.set(result.map(|(mesh,z,[a,b,c,d])| {
        HAUTEURS.set(z);
        BILAN.set([a,b,c,d,0.0]);
        mesh
    }));
    ok
}

#[unsafe(no_mangle)]
pub extern "C" fn liquide_calculer(n:usize,pas:usize,poses:usize,taille:f64,hauteur:f64,
                                    apport:f64,x:f64,y:f64,duree:f64) -> bool {
    publier_fluide(liquide::simuler(n,pas,poses,taille,hauteur,apport,[x,y],duree))
}

#[unsafe(no_mangle)]
pub extern "C" fn fumee_calculer(n:usize,pas:usize,taille:f64,x:f64,y:f64,z:f64,
                                  turbulence:f64,seuil:f64,graine:u32) -> bool {
    publier_fluide(fumee::simuler(n,pas,taille,[x,y,z],turbulence,seuil,graine)
        .map(|(m,bilan)| (m,Vec::new(),bilan)))
}

#[unsafe(no_mangle)]
pub extern "C" fn surface_preparer(av:usize,af:usize,bv:usize,bf:usize) -> bool {
    preparer_sources(av,af,bv,bf,false)
}

#[unsafe(no_mangle)]
pub extern "C" fn nuage_preparer(av:usize) -> bool {
    preparer_sources(av,0,0,0,true)
}

fn preparer_sources(av:usize,af:usize,bv:usize,bf:usize,nuage:bool) -> bool {
    OUTPUT.set(Err("sources de surface invalides".into()));
    BILAN.set([0.0;5]);
    SOURCES.set(None);
    DRAPEAUX.set(Vec::new());
    PLIS_SOMMETS.set(Vec::new());
    CHAMP.set(Vec::new());
    if av<3 || af==0 && !nuage || av.saturating_add(bv)>300000 || af.saturating_add(bf)>200000 ||
       (bv!=0 || bf!=0) && (bv<3 || bf==0) { return false; }
    let nouveau = |v,f| Mesh { vertices:vec![[0.0;3];v],faces:vec![[0;3];f] };
    SOURCES.set(Some([nouveau(av,af),nouveau(bv,bf)]));
    true
}

#[unsafe(no_mangle)]
pub extern "C" fn catmull_preparer() -> usize {
    let n = SOURCES.with_borrow(|s| s.as_ref().map_or(0,|m| m[0].faces.len()));
    if n==0 { return 0; }
    let mut flags = vec![0u8;3*n];
    let ptr = flags.as_mut_ptr() as usize;
    DRAPEAUX.set(flags);
    ptr
}

#[unsafe(no_mangle)]
pub extern "C" fn catmull_poids() -> usize {
    let n=DRAPEAUX.with_borrow(Vec::len);
    if n==0 { return 0; }
    CHAMP.set(vec![0.;n]);
    CHAMP.with_borrow_mut(|v| v.as_mut_ptr() as usize)
}

#[unsafe(no_mangle)]
pub extern "C" fn catmull_sommets() -> usize {
    let n=SOURCES.with_borrow(|s| s.as_ref().map_or(0,|m| m[0].vertices.len()));
    if n==0 { return 0; }
    PLIS_SOMMETS.set(vec![0.;n]);
    PLIS_SOMMETS.with_borrow_mut(|v| v.as_mut_ptr() as usize)
}

#[unsafe(no_mangle)]
pub extern "C" fn catmull_calculer(niveaux:usize) -> bool {
    let resultat = SOURCES.with_borrow_mut(|s| {
        let [a,b] = s.take().ok_or("source manquante")?;
        if !b.faces.is_empty() { return Err("une seule source attendue".into()); }
        let poids=CHAMP.take();
        let sommets=PLIS_SOMMETS.take();
        if !sommets.is_empty() {
            let aretes=if poids.is_empty() { None } else { Some(poids.as_slice()) };
            catmull::subdiviser_plis(&a,&DRAPEAUX.take(),niveaux,aretes,&sommets)
        }
        else if poids.is_empty() { catmull::subdiviser(&a,&DRAPEAUX.take(),niveaux) }
        else { catmull::subdiviser_pondere(&a,&DRAPEAUX.take(),niveaux,&poids) }
    });
    let ok = resultat.is_ok();
    OUTPUT.set(resultat);
    ok
}

#[unsafe(no_mangle)]
pub extern "C" fn champ_preparer() -> usize {
    let n = SOURCES.with_borrow(|s| s.as_ref().map_or(0,|v| v[0].vertices.len()));
    if n==0 { return 0; }
    let mut entrees = vec![0.0;2*n];
    let ptr = entrees.as_mut_ptr() as usize;
    CHAMP.set(entrees);
    ptr
}

#[unsafe(no_mangle)]
pub extern "C" fn cintrer_calculer(controles:usize,axe:usize) -> bool {
    publier_surface(SOURCES.with_borrow_mut(|s| {
        let [a,b] = s.take().ok_or("source manquante")?;
        if !b.faces.is_empty() || !(4..=193).contains(&controles) {
            return Err("un maillage et un rail de 4 à 193 contrôles attendus".into());
        }
        BLOC.with_borrow(|p| {
            let (points,_) = p[6..6+3*controles].as_chunks::<3>();
            let (maille,longueur) = cintrage::deformer(a,points,axe,[p[0],p[1],p[2]],p[3],p[4],p[5])?;
            Ok((maille,[longueur,0.,0.,0.,0.]))
        })
    }))
}

#[unsafe(no_mangle)]
pub extern "C" fn treillis_calculer(nx:usize,ny:usize,nz:usize,masque:bool) -> bool {
    let poids = CHAMP.take();
    let resultat = SOURCES.with_borrow_mut(|s| {
        let [a,b] = s.take().ok_or("source manquante")?;
        let n = a.vertices.len();
        let grille = [nx,ny,nz];
        if !b.faces.is_empty() || grille.iter().any(|d| !(2..=8).contains(d)) || masque && poids.len()!=2*n {
            return Err("source, dimensions ou masque de treillis invalides".into());
        }
        BLOC.with_borrow(|bloc| treillis::deformer(a,grille,&bloc[..3*nx*ny*nz],if masque {&poids[..n]} else {&[]}))
    });
    let ok = resultat.is_ok();
    OUTPUT.set(resultat);
    ok
}

#[unsafe(no_mangle)]
pub extern "C" fn champ_calculer(source:bool,masque:bool) -> usize {
    let entrees = CHAMP.take();
    let result = SOURCES.with_borrow_mut(|s| {
        let [a,b] = s.take().ok_or("sources manquantes")?;
        let n = a.vertices.len();
        if entrees.len()!=2*n { return Err("champs non initialisés".into()); }
        let (x,m) = entrees.split_at(n);
        let param = BLOC.with_borrow(|bloc| std::array::from_fn(|i| bloc[i]));
        champs::calculer(a,(!b.faces.is_empty()).then_some(&b),param,
                          if source {x} else {&[]},if masque {m} else {&[]})
    });
    match result {
        Ok((mesh,valeurs)) => {
            let ptr = valeurs.as_ptr() as usize;
            CHAMP.set(valeurs);
            OUTPUT.set(Ok(mesh));
            ptr
        }
        Err(message) => { OUTPUT.set(Err(message)); 0 }
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn surface_pos(i:usize) -> usize {
    SOURCES.with_borrow_mut(|s| s.as_mut().and_then(|v| v.get_mut(i))
        .map_or(0,|m| m.vertices.as_mut_ptr() as usize))
}

#[unsafe(no_mangle)]
pub extern "C" fn surface_idx(i:usize) -> usize {
    SOURCES.with_borrow_mut(|s| s.as_mut().and_then(|v| v.get_mut(i))
        .map_or(0,|m| m.faces.as_mut_ptr() as usize))
}

#[unsafe(no_mangle)]
pub extern "C" fn racines_calculer(nombre:usize,graine:u32,densite:bool) -> usize {
    let champ = CHAMP.take();
    let result = SOURCES.with_borrow_mut(|s| {
        let [a,_] = s.take().ok_or("support manquant")?;
        let n = a.vertices.len();
        if champ.len()!=2*n { return Err("densité non initialisée".into()); }
        let (axe,distance) = BLOC.with_borrow(|p| ([p[0],p[1],p[2]],p[3]));
        let racines = racines::distribuer(&a,if densite {&champ[..n]} else {&[]},nombre,graine,axe)?;
        let total = racines.len()/17;
        Ok((espacement::filtrer(racines,distance)?,total))
    });
    match result {
        Ok((v,total)) => {
            let ptr = v.as_ptr() as usize;
            BILAN.set([v.len() as f64,total as f64,0.,0.,0.]);
            CHAMP.set(v);
            OUTPUT.set(Err(String::new()));
            ptr
        }
        Err(msg) => {OUTPUT.set(Err(msg));0}
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn fibres_calculer() -> bool {
    let param = BLOC.with_borrow(|b| std::array::from_fn(|i| b[i]));
    let result = fibres::generer(&CHAMP.take(),param);
    let ok = result.is_ok();
    OUTPUT.set(result);
    ok
}

#[unsafe(no_mangle)]
pub extern "C" fn aligner_bloc(i:usize,j:usize,jeu:f64,torsion:f64) -> usize {
    publier_projection(BLOC.with_borrow(|p| aligner(&p[..24],i,j,jeu,torsion).map(Vec::from)))
}

#[unsafe(no_mangle)]
pub extern "C" fn trajet_calculer(depart:usize,arrivee:usize) -> usize {
    publier_projection(SOURCES.take().ok_or_else(|| "source absente".to_owned()).and_then(|[m,b]| {
        if !b.faces.is_empty() { return Err("un seul maillage attendu".into()); }
        let (sommets,longueur)=chemins::trajet(&m,depart,arrivee)?;
        Ok(std::iter::once(longueur).chain(sommets.into_iter().map(|i| i as f64)).collect())
    }))
}

#[unsafe(no_mangle)]
pub extern "C" fn glisser_sommet(de:usize,vers:usize,facteur:f64) -> bool {
    let resultat=SOURCES.take().ok_or_else(|| "source absente".to_owned()).and_then(|[m,b]| {
        if !b.faces.is_empty() { return Err("un seul maillage attendu".into()); }
        glisser::sommet(m,de,vers,facteur)
    });
    let ok=resultat.is_ok();
    OUTPUT.set(resultat);
    ok
}

#[unsafe(no_mangle)]
pub extern "C" fn ajuster_selection(cercle:bool, nombre:usize) -> bool {
    let v=CHAMP.take();
    let resultat=SOURCES.take().ok_or_else(|| "source absente".to_owned()).and_then(|[m,b]| {
        if !b.faces.is_empty() || v.len()!=2*m.vertices.len() || nombre>v.len() {
            return Err("source ou sélection invalide".into());
        }
        BLOC.with_borrow_mut(|p| {
            let (mesh,bilan)=ajustement::calculer(m,cercle,&v[..nombre],p[..11].try_into().unwrap())?;
            p[..12].copy_from_slice(&bilan);
            Ok(mesh)
        })
    });
    let ok=resultat.is_ok();
    OUTPUT.set(resultat);
    ok
}

#[unsafe(no_mangle)]
pub extern "C" fn verifier_solide() -> bool {
    verifier_topologie(true)
}

#[unsafe(no_mangle)]
pub extern "C" fn verifier_topologie(ferme:bool) -> bool {
    let resultat=SOURCES.take().ok_or_else(|| "source absente".to_owned()).and_then(|[m,b]| {
        if !b.faces.is_empty() { return Err("un seul maillage attendu".into()); }
        maillage::verifier(&m,ferme)?;
        croisements::verifier(&m)?;
        Ok(m)
    });
    let ok=resultat.is_ok();
    OUTPUT.set(resultat);
    ok
}

#[unsafe(no_mangle)]
pub extern "C" fn vriller_calculer(angle:f64) -> bool {
    let poids=CHAMP.take();
    let resultat=SOURCES.take().ok_or_else(|| "source absente".to_owned()).and_then(|[a,b]| {
        let n=a.vertices.len();
        if !b.faces.is_empty() || poids.len()!=2*n { return Err("un maillage et ses poids attendus".into()); }
        BLOC.with_borrow(|p| vrille::deformer(a,[p[0],p[1],p[2]],[p[3],p[4],p[5]],angle,&poids[..n]))
    });
    let ok=resultat.is_ok();
    OUTPUT.set(resultat);
    ok
}

#[unsafe(no_mangle)]
pub extern "C" fn chemins_calculer() -> usize {
    let graines = CHAMP.take();
    publier_projection(SOURCES.take().ok_or_else(|| "source absente".to_owned()).and_then(|[m,b]| {
        let n=m.vertices.len();
        if !b.faces.is_empty() || graines.len()!=2*n { return Err("un maillage et ses graines attendus".into()); }
        chemins::distances(&m,&graines[..n])
    }))
}

#[unsafe(no_mangle)]
pub extern "C" fn criteres_calculer(mode:usize,min:f64,max:f64) -> usize {
    publier_projection(SOURCES.take().ok_or_else(|| "source absente".to_owned()).and_then(|[m,b]| {
        if !b.faces.is_empty() { return Err("un seul maillage attendu".into()); }
        criteres::selection(&m,mode,min,max)
    }))
}

#[unsafe(no_mangle)]
pub extern "C" fn valeurs_len() -> usize {
    CHAMP.with_borrow(Vec::len)
}

#[unsafe(no_mangle)]
pub extern "C" fn projection_calculer() -> usize {
    let result = SOURCES.with_borrow_mut(|s| {
        let [a,b] = s.take().ok_or("sources manquantes")?;
        proximite::correspondances(&a,&b)
    });
    publier_projection(result)
}

#[unsafe(no_mangle)]
pub extern "C" fn rayons_preparer(n:usize) -> usize {
    if n==0 || n>262144 { CHAMP.set(Vec::new()); return 0; }
    CHAMP.set(vec![0.;n*6]);
    CHAMP.with_borrow_mut(|v| v.as_mut_ptr() as usize)
}

#[unsafe(no_mangle)]
pub extern "C" fn rayons_calculer(limite:f64) -> usize {
    let source = SOURCES.take();
    let lignes = CHAMP.take();
    publier_projection(source.ok_or_else(|| "source absente".to_owned())
        .and_then(|[m,_]| proximite::rayons(&m,&lignes,limite)))
}

#[unsafe(no_mangle)]
pub extern "C" fn occlusion_calculer(limite:f64, rayon:f64, nombre:f64) -> usize {
    let source = SOURCES.take();
    let lignes = CHAMP.take();
    publier_projection(source.ok_or_else(|| "source absente".to_owned())
        .and_then(|[m,_]| proximite::occlusion(&m,&lignes,limite,rayon,nombre)))
}

fn publier_projection(result: Result<Vec<f64>,String>) -> usize {
    match result {
        Ok(v) => {
            let ptr = v.as_ptr() as usize;
            CHAMP.set(v);
            OUTPUT.set(Err(String::new()));
            ptr
        }
        Err(msg) => {
            CHAMP.set(Vec::new());
            OUTPUT.set(Err(msg));
            0
        }
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn contact_calculer(marge:f64,inclusion:usize) -> usize {
    let result = SOURCES.with_borrow_mut(|s| {
        let [a,b] = s.take().ok_or("sources manquantes")?;
        if inclusion>1 { return Err("inclusion attendue 0 ou 1".into()); }
        contacts::mesurer(&a,&b,marge,inclusion==1)
    });
    match result {
        Ok(v) => {
            CONTACT.set(v);
            OUTPUT.set(Err(String::new()));
            CONTACT.with(|c| c.as_ptr() as usize)
        }
        Err(msg) => {
            CONTACT.set([0.;8]);
            OUTPUT.set(Err(msg));
            0
        }
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn surface_calculer(mode:usize,x:f64,y:f64,z:f64) -> bool {
    let result = SOURCES.with_borrow_mut(|s| {
        let [a,b] = s.take().ok_or("sources manquantes")?;
        let op = volume::MODES.get(mode).ok_or("opération de surface inconnue")?;
        volume::calculer(&a,(!b.faces.is_empty()).then_some(&b),op,[x,y,z])
    });
    publier_surface(result)
}

#[unsafe(no_mangle)]
pub extern "C" fn section_calculer(x:f64,y:f64,z:f64,decalage:f64) -> bool {
    publier_surface(SOURCES.with_borrow_mut(|s| {
        let [a,_] = s.take().ok_or("source manquante")?;
        section::couper(&a,[x,y,z],decalage)
    }))
}

fn publier_surface(result: Result<(Mesh,[f64;5]),String>) -> bool {
    let ok = result.is_ok();
    BILAN.set(result.as_ref().map_or([0.0;5],|r| r.1));
    OUTPUT.set(result.map(|r| r.0));
    ok
}

#[unsafe(no_mangle)]
pub extern "C" fn bilan_ptr() -> *mut f64 {
    BILAN.with(|b| b.as_ptr().cast())
}

// Tableaux de liaison par sommet. Le moteur consomme les matrices en ordre de lignes.
#[derive(Default)]
struct Liaison {
    points: Vec<[f64;3]>,
    os: Vec<[f64;7]>,
    matrices: Vec<[f64;12]>,
    indices: Vec<[u8;4]>,
    poids: Vec<[f32;4]>,
}
thread_local! {
    static LIAISON: RefCell<Liaison> = RefCell::new(Liaison::default());
}

#[unsafe(no_mangle)]
pub extern "C" fn peau_preparer(n:usize,m:usize) -> bool {
    OUTPUT.set(Err("liaison invalide".into()));
    LIAISON.set(Liaison::default());
    if !(1..=300000).contains(&n) || !(1..=64).contains(&m) { return false; }
    LIAISON.set(Liaison {
        points:vec![[0.0;3];n], os:vec![[0.0;7];m], matrices:vec![[0.0;12];m],
        indices:vec![[0;4];n], poids:vec![[0.0;4];n],
    });
    true
}

#[unsafe(no_mangle)]
pub extern "C" fn peau_ptr(i:usize) -> usize {
    LIAISON.with_borrow_mut(|s| match i {
        0=>s.points.as_mut_ptr() as usize,
        1=>s.os.as_mut_ptr() as usize,
        2=>s.matrices.as_mut_ptr() as usize,
        3=>s.indices.as_mut_ptr() as usize,
        4=>s.poids.as_mut_ptr() as usize,
        _=>0,
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn peau_calculer(lier:bool,exposant:f64) -> bool {
    let resultat = LIAISON.with_borrow_mut(|s| -> Result<(),String> {
        if lier {
            (s.indices,s.poids)=peau::enveloppes(&s.points,&s.os,exposant)?;
        } else {
            s.points=peau::deformer(&s.points,&s.indices,&s.poids,&s.matrices)?;
        }
        Ok(())
    });
    if let Err(e)=resultat {
        LIAISON.set(Liaison::default());
        OUTPUT.set(Err(e));
        return false;
    }
    true
}

#[derive(Default)]
struct TamponsFormes {
    melange: peau::MelangeFormes,
    indices: Vec<u32>,
    delta: Vec<[f64;3]>,
}
thread_local! {
    static FORMES: RefCell<TamponsFormes> = RefCell::new(TamponsFormes::default());
}

#[unsafe(no_mangle)]
pub extern "C" fn formes_preparer(n:usize, maximum:usize) -> bool {
    FORMES.set(TamponsFormes::default());
    if !(1..=300000).contains(&n) || !(1..=n).contains(&maximum) { return false; }
    FORMES.with_borrow_mut(|s| {
        s.melange.points.resize(n,[0.;3]);
        s.indices.resize(maximum,0);
        s.delta.resize(maximum,[0.;3]);
    });
    true
}

#[unsafe(no_mangle)]
pub extern "C" fn formes_ptr(i:usize) -> usize {
    FORMES.with_borrow_mut(|s| match i {
        0 => s.melange.points.as_mut_ptr() as usize,
        1 => s.indices.as_mut_ptr() as usize,
        2 => s.delta.as_mut_ptr() as usize,
        _ => 0,
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn formes_ajouter(n:usize,poids:f64,derniere:bool) -> bool {
    let resultat = FORMES.with_borrow_mut(|s| -> Result<(),String> {
        let ids = s.indices.get(..n).ok_or("taille de forme invalide")?;
        s.melange.ajouter(ids,&s.delta[..n],poids)?;
        if derniere { s.melange.points = std::mem::take(&mut s.melange).resultat()?; }
        Ok(())
    });
    if let Err(e) = resultat {
        FORMES.set(TamponsFormes::default());
        OUTPUT.set(Err(e));
        return false;
    }
    true
}
