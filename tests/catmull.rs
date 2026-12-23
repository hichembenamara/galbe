#![allow(dead_code)]
mod mesh;
mod maillage;
mod croisements;
mod proximite;
mod catmull;

use catmull::{subdiviser, subdiviser_plis, subdiviser_pondere};
use mesh::Mesh;

fn quads(vertices: Vec<[f64;3]>, quads: &[[usize;4]]) -> (Mesh,Vec<u8>) {
    let mut m = Mesh { vertices, faces:Vec::new() };
    let mut drapeaux = Vec::new();
    for &[a,b,c,d] in quads {
        m.faces.extend([[a,b,c],[a,c,d]]);
        drapeaux.extend([0,0,2,2,0,0]);
    }
    (m,drapeaux)
}

fn cube() -> (Mesh,Vec<u8>) {
    quads(vec![[-1.,-1.,-1.],[1.,-1.,-1.],[1.,1.,-1.],[-1.,1.,-1.],
               [-1.,-1.,1.],[1.,-1.,1.],[1.,1.,1.],[-1.,1.,1.]],
          &[[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]])
}

fn carre() -> (Mesh,Vec<u8>) {
    quads(vec![[0.,0.,0.],[1.,0.,0.],[1.,1.,0.],[0.,1.,0.]],&[[0,1,2,3]])
}

fn pour_les_cotes(m: &Mesh, [s,t]: [usize;2], mut marquer: impl FnMut(usize)) {
    for (i,f) in m.faces.iter().enumerate() {
        for k in 0..3 {
            let cote = [f[k],f[(k+1)%3]];
            if cote==[s,t] || cote==[t,s] { marquer(3*i+k); }
        }
    }
}

fn plier(m: &Mesh, flags: &mut [u8], s: usize, t: usize) {
    pour_les_cotes(m,[s,t],|c| flags[c] = 1);
}

fn ponderer(m: &Mesh, flags: &mut [u8], poids: &mut [f64], cote: [usize;2], p: f64) {
    pour_les_cotes(m,cote,|c| { flags[c] = 1; poids[c] = p; });
}

fn proche(a: [f64;3], b: [f64;3]) {
    assert!((0..3).all(|k| (a[k]-b[k]).abs()<1e-12),"{a:?} != {b:?}");
}

#[test]
fn cube_lisse_et_ordre_deterministe() {
    let (m,flags) = cube();
    let r = subdiviser(&m,&flags,1).unwrap();
    assert_eq!((r.vertices.len(),r.faces.len()),(26,48));
    proche(r.vertices[0],[-5./9.;3]);
    proche(r.vertices[8],[-0.75,0.,-0.75]);
    assert_eq!(r.vertices[20],[0.,0.,-1.]);
    assert_eq!(r.faces[..4],[[0,8,20],[0,20,11],[3,9,20],[3,20,8]]);
    for n in 1..=3 {
        let r = subdiviser(&m,&flags,n).unwrap();
        let bis = subdiviser(&m,&flags,n).unwrap();
        assert_eq!(r.faces,bis.faces);
        assert_eq!(r.vertices,bis.vertices);
        let faces = 6*4usize.pow(n as u32);
        assert_eq!((r.vertices.len(),r.faces.len()),(faces+2,2*faces));
        maillage::verifier(&r,true).unwrap();
    }
}

#[test]
fn plis_francs_isoles_doubles_et_coins() {
    let (m,mut flags) = cube();
    plier(&m,&mut flags,0,3);
    let r = subdiviser(&m,&flags,1).unwrap();
    proche(r.vertices[0],[-5./9.;3]);
    proche(r.vertices[8],[-1.,0.,-1.]);
    plier(&m,&mut flags,0,1);
    proche(subdiviser(&m,&flags,1).unwrap().vertices[0],[-0.75,-0.75,-1.]);
    let r = subdiviser(&m,&flags,2).unwrap();
    proche(r.vertices[0],[-0.6875,-0.6875,-1.]);
    plier(&m,&mut flags,0,4);
    for n in 1..=3 { assert_eq!(subdiviser(&m,&flags,n).unwrap().vertices[0],m.vertices[0]); }
}

#[test]
fn bord_ouvert_et_diagonale_reconstituee() {
    let (mut m,mut flags) = carre();
    // Les deux triangles ont des rotations distinctes de leurs coins source.
    m.faces[0].rotate_left(1);
    flags[..3].rotate_left(1);
    m.faces[1].rotate_left(2);
    flags[3..].rotate_left(2);
    let r = subdiviser(&m,&flags,1).unwrap();
    assert_eq!(r.faces,[[0,4,8],[0,8,7],[1,5,8],[1,8,4],[2,6,8],[2,8,5],[3,7,8],[3,8,6]]);
    for (n,x) in [(1,0.125),(2,0.15625),(3,0.1640625)] {
        let r = subdiviser(&m,&flags,n).unwrap();
        assert_eq!(r.vertices[0],[x,x,0.]);
        assert_eq!(r.faces.len(),2*4usize.pow(n as u32));
    }
    let drapeaux = [0;6];
    let r = subdiviser(&m,&drapeaux,1).unwrap();
    assert_eq!((r.vertices.len(),r.faces.len()),(11,12));
    assert_eq!(r.faces[..2],[[1,4,9],[1,9,6]]);
    proche(r.vertices[9],[2./3.,1./3.,0.]);
}

fn refus(m: &Mesh, flags: &[u8], niveau: usize, motif: &str) {
    let err = subdiviser(m,flags,niveau).err().expect("un refus était attendu");
    assert!(err.contains(motif),"{err}");
}

#[test]
fn drapeaux_indices_niveaux_et_topologie_invalides() {
    let (mut m,flags) = carre();
    for n in [0,4,usize::MAX] { refus(&m,&flags,n,"niveau"); }
    refus(&m,&flags[..5],1,"drapeaux");
    refus(&m,&[4;6],1,"drapeaux");
    refus(&m,&[3;6],1,"bord");
    refus(&m,&[0,0,2,0,0,0],1,"réciproques");
    refus(&m,&[0,0,1,0,0,0],1,"réciproques");
    refus(&m,&[2,0,0,0,0,0],1,"bord");
    refus(&m,&[2,0,2,2,0,0],1,"plusieurs diagonales");
    m.faces[0][1] = usize::MAX;
    refus(&m,&flags,1,"indice");
    m.faces[0] = [0,0,2];
    refus(&m,&flags,1,"aplati");
    m.faces[0] = [0,2,1];
    refus(&m,&flags,1,"orientation");
    m.faces[0] = [0,1,2];
    m.faces.push([0,2,3]);
    refus(&m,&[0;9],1,"non-manifold");
    let m = Mesh { vertices:m.vertices[..3].to_vec(), faces:vec![[0,1,2],[0,2,1]] };
    refus(&m,&flags,1,"distincts");
    let (mut m,flags) = carre();
    m.vertices[0][0] = f64::NAN;
    refus(&m,&flags,1,"coordonnée");
}

#[test]
fn budget_final_avant_subdivision_et_intersection() {
    let mut m = Mesh { vertices:Vec::new(), faces:Vec::new() };
    for i in 0..2100 {
        let x = 2.*i as f64;
        m.vertices.extend([[x,0.,0.],[x+1.,0.,0.],[x,1.,0.]]);
        m.faces.push([3*i,3*i+1,3*i+2]);
    }
    refus(&m,&vec![0;3*m.faces.len()],3,"budget");
    let m = Mesh {
        vertices:vec![[0.,0.,0.],[2.,0.,0.],[0.,2.,0.],[0.5,0.5,-1.],[0.5,0.5,1.],[2.,2.,1.]],
        faces:vec![[0,1,2],[3,4,5]],
    };
    refus(&m,&[0;6],1,"auto-intersection");
}

fn eventail(n: usize) -> (Mesh,Vec<u8>) {
    let vertices = (0..n).map(|k| {
        let a = std::f64::consts::TAU*k as f64/n as f64;
        [a.cos(),a.sin(),0.]
    }).collect();
    let mut faces = Vec::new();
    let mut flags = Vec::new();
    for k in 1..n-1 {
        faces.push([0,k,k+1]);
        flags.extend([if k==1 {0} else {3},0,if k+2==n {0} else {3}]);
    }
    (Mesh { vertices,faces },flags)
}

#[test]
fn pentagone_gauchi_et_limites() {
    for n in [5,64,65] {
        let (mut m,flags) = eventail(n);
        m.vertices[0][2] = 0.2;
        if n>64 { refus(&m,&flags,1,"64"); continue; }
        let r = subdiviser(&m,&flags,1).unwrap();
        assert_eq!((r.vertices.len(),r.faces.len()),(2*n+1,2*n));
        proche(r.vertices[2*n],[0.,0.,0.2/n as f64]);
        assert_eq!(r.faces[..2],[[0,n,2*n],[0,2*n,2*n-1]]);
    }
}

#[test]
fn quadrangles_groupe_et_pli() {
    let (m,mut anciens) = cube();
    plier(&m,&mut anciens,0,3);
    let nouveaux: Vec<_> = anciens.iter().map(|&f| if f==2 {3} else {f}).collect();
    for n in 1..=3 {
        let a = subdiviser(&m,&anciens,n).unwrap();
        let b = subdiviser(&m,&nouveaux,n).unwrap();
        assert_eq!(a.vertices,b.vertices);
        assert_eq!(a.faces,b.faces);
    }
    let (m,mut flags) = eventail(5);
    flags[0] = 2;
    refus(&m,&flags,1,"mélange");
    let (m,_) = cube();
    refus(&m,&vec![3;3*m.faces.len()],1,"triangulation");
}

#[test]
fn poids_extremes_compatibles_avec_les_anciens_plis() {
    let (m,lisse) = cube();
    let mut flags = lisse.clone();
    for t in [1,3,4] { plier(&m,&mut flags,0,t); }
    let zeros = vec![0.;flags.len()];
    let uns: Vec<_> = flags.iter().map(|&f| if f==1 {1.} else {0.}).collect();
    for n in 1..=3 {
        for (reference,poids) in [(&lisse,&zeros),(&flags,&uns)] {
            let a = subdiviser(&m,reference,n).unwrap();
            let b = subdiviser_pondere(&m,&flags,n,poids).unwrap();
            assert_eq!(a.vertices,b.vertices);
            assert_eq!(a.faces,b.faces);
        }
    }
}

#[test]
fn plis_fractionnaires_et_masques_mixtes() {
    let (m,mut flags) = cube();
    let mut poids = vec![0.;flags.len()];
    ponderer(&m,&mut flags,&mut poids,[0,3],0.2);
    let r = subdiviser_pondere(&m,&flags,1,&poids).unwrap();
    proche(r.vertices[8],[-0.85,0.,-0.85]);
    proche(r.vertices[0],[-5./9.;3]);
    ponderer(&m,&mut flags,&mut poids,[0,1],0.3);
    let r = subdiviser_pondere(&m,&flags,1,&poids).unwrap();
    let e = 0.35*(-5./9.)+0.65*(-0.75);
    proche(r.vertices[0],[e,e,0.35*(-5./9.)-0.65]);
    ponderer(&m,&mut flags,&mut poids,[0,4],0.5);
    let r = subdiviser_pondere(&m,&flags,1,&poids).unwrap();
    proche(r.vertices[0],[0.35*(-5./9.)-0.65;3]);
    ponderer(&m,&mut flags,&mut poids,[0,3],1.);
    let r = subdiviser_pondere(&m,&flags,1,&poids).unwrap();
    proche(r.vertices[0],[-1.,-0.975,-0.975]);
    let groupes: Vec<_> = flags.iter().map(|&f| if f==2 {3} else {f}).collect();
    let b = subdiviser_pondere(&m,&groupes,1,&poids).unwrap();
    assert_eq!(r.vertices,b.vertices);
    assert_eq!(r.faces,b.faces);
}

#[test]
fn plis_ponderes_decroissent_sur_les_deux_moities() {
    let (m,mut flags) = cube();
    let mut poids = vec![0.;flags.len()];
    ponderer(&m,&mut flags,&mut poids,[0,3],0.4);
    let a = subdiviser_pondere(&m,&flags,1,&poids).unwrap();
    let b = subdiviser_pondere(&m,&flags,2,&poids).unwrap();
    let diagonales = [0,0,2,2,0,0];
    let mut flags_a = diagonales.repeat(a.faces.len()/2);
    let lisse = subdiviser(&a,&flags_a,1).unwrap();
    plier(&a,&mut flags_a,0,8);
    plier(&a,&mut flags_a,3,8);
    let vif = subdiviser(&a,&flags_a,1).unwrap();
    for k in [b.faces[0][1],b.faces[9][2]] {
        assert_ne!(lisse.vertices[k],vif.vertices[k]);
        proche(b.vertices[k],[0,1,2].map(|i| 0.4*lisse.vertices[k][i]+0.6*vif.vertices[k][i]));
    }
    let c = subdiviser_pondere(&m,&flags,3,&poids).unwrap();
    let lisse = subdiviser(&b,&diagonales.repeat(b.faces.len()/2),1).unwrap();
    assert_eq!(c.vertices,lisse.vertices);
    assert_eq!(c.faces,lisse.faces);
}

#[test]
fn pli_interieur_fractionnaire_au_bord() {
    let (m,mut flags) = quads(vec![[0.,0.,0.],[1.,-0.25,0.],[2.,0.,0.],
                                  [0.,1.,0.],[1.,1.,0.],[2.,1.,0.]],
                              &[[0,1,4,3],[1,2,5,4]]);
    let mut poids = vec![0.;flags.len()];
    ponderer(&m,&mut flags,&mut poids,[1,4],0.2);
    let a = subdiviser_pondere(&m,&flags,1,&poids).unwrap();
    proche(a.vertices[1],[1.,-0.2125,0.]);
    proche(a.vertices[0],[0.125,0.09375,0.]);
    proche(a.vertices[6],[0.5,-0.125,0.]);
}

#[test]
fn refuse_les_poids_incoherents() {
    let (m,mut flags) = carre();
    let mut poids = [0.;6];
    let refus = |flags: &[u8], poids: &[f64], motif: &str| {
        let err = subdiviser_pondere(&m,flags,1,poids).err().expect("un refus était attendu");
        assert!(err.contains(motif),"{err}");
    };
    refus(&flags,&[],"longueur");
    refus(&flags,&[0.;7],"longueur");
    for c in [0,2] {
        poids[c] = 0.5;
        refus(&flags,&poids,"poids");
        poids[c] = 0.;
    }
    flags[0] = 1;
    for invalide in [-0.1,1.1,f64::INFINITY,f64::NEG_INFINITY,f64::NAN] {
        poids[0] = invalide;
        refus(&flags,&poids,"poids");
    }
    poids[0] = 0.;
    flags[2] = 1;
    flags[3] = 1;
    poids[2] = f64::MIN_POSITIVE;
    refus(&flags,&poids,"réciproques");
}

#[test]
fn pli_de_sommet_isole_et_decroissance() {
    let (m,flags) = cube();
    let mut coins = vec![0.;m.vertices.len()];
    for n in 1..=3 {
        let a = subdiviser(&m,&flags,n).unwrap();
        let b = subdiviser_plis(&m,&flags,n,None,&coins).unwrap();
        assert_eq!(a.vertices,b.vertices);
        assert_eq!(a.faces,b.faces);
    }
    coins[0] = 0.2;
    let a = subdiviser_plis(&m,&flags,1,None,&coins).unwrap();
    proche(a.vertices[0],[-0.4-0.6*5./9.;3]);
    let lisse = subdiviser(&m,&flags,1).unwrap();
    assert_eq!(a.vertices[1..],lisse.vertices[1..]);

    coins[0] = 0.4; // Force 1,6 au premier niveau puis 0,6 au deuxième.
    let a = subdiviser_plis(&m,&flags,1,None,&coins).unwrap();
    assert_eq!(a.vertices[0],m.vertices[0]);
    let b = subdiviser_plis(&m,&flags,2,None,&coins).unwrap();
    let quads = |a: &Mesh| [0,0,2,2,0,0].repeat(a.faces.len()/2);
    let lisse = subdiviser(&a,&quads(&a),1).unwrap();
    proche(b.vertices[0],[0,1,2].map(|i| 0.6*m.vertices[0][i]+0.4*lisse.vertices[0][i]));
    assert_eq!(b.vertices[1..],lisse.vertices[1..]);
    let c = subdiviser_plis(&m,&flags,3,None,&coins).unwrap();
    assert_eq!(c.vertices,subdiviser(&b,&quads(&b),1).unwrap().vertices);

    coins[0] = 1.;
    for n in 1..=3 {
        assert_eq!(subdiviser_plis(&m,&flags,n,None,&coins).unwrap().vertices[0],m.vertices[0]);
    }
}

#[test]
fn transition_du_coin_avec_plis_d_aretes() {
    let (m,mut flags) = cube();
    let mut poids = vec![0.;flags.len()];
    let mut coins = vec![0.;m.vertices.len()];
    coins[0] = 0.2;
    ponderer(&m,&mut flags,&mut poids,[0,3],0.3);
    let a = subdiviser_plis(&m,&flags,1,Some(&poids),&coins).unwrap();
    // Les deux forces qui disparaissent valent 0,4 et 0,9.
    proche(a.vertices[0],[-0.65-0.35*5./9.;3]);
    ponderer(&m,&mut flags,&mut poids,[0,3],0.5);
    ponderer(&m,&mut flags,&mut poids,[0,1],1.);
    let b = subdiviser_plis(&m,&flags,1,Some(&poids),&coins).unwrap();
    proche(b.vertices[0],[-0.85,-0.85,-1.]);
}

#[test]
fn valence_deux_au_bord_et_plis_des_deux_cotes() {
    let (m,mut flags) = carre();
    let mut poids = vec![0.;flags.len()];
    let mut coins = [0.;4];
    coins[0] = 0.2;
    ponderer(&m,&mut flags,&mut poids,[0,1],0.3);
    ponderer(&m,&mut flags,&mut poids,[0,3],0.3);
    for (n,x) in [(1,0.),(2,0.04375),(3,0.0640625)] {
        let a = subdiviser_plis(&m,&flags,n,Some(&poids),&coins).unwrap();
        proche(a.vertices[0],[x,x,0.]);
    }
    let ancien = subdiviser_pondere(&m,&flags,1,&poids).unwrap();
    proche(ancien.vertices[0],[0.125,0.125,0.]);
    // Les drapeaux seuls donnent deux arêtes franches sur ce coin.
    assert_eq!(subdiviser_plis(&m,&flags,3,None,&coins).unwrap().vertices[0],m.vertices[0]);
    assert_eq!(subdiviser(&m,&flags,1).unwrap().vertices[0],ancien.vertices[0]);
}

#[test]
fn refuse_les_poids_de_sommets_invalides() {
    let (m,flags) = carre();
    for p in [&[][..], &[0.;3], &[0.;5]] {
        assert!(subdiviser_plis(&m,&flags,1,None,p).err().unwrap().contains("longueur"));
    }
    for p in [-0.1,1.1,f64::INFINITY,f64::NEG_INFINITY,f64::NAN] {
        assert!(subdiviser_plis(&m,&flags,1,None,&[p,0.,0.,0.]).err().unwrap().contains("poids"));
    }
}
