#![allow(dead_code)]
mod mesh;
mod maillage;
mod croisements;
mod proximite;
mod profil;
mod reparation;

use mesh::Mesh;
use reparation::reparer;

const OPTIONS: [f64;3] = [32.,100.,0.];

fn cube() -> Mesh {
    profil::construire("@ extrude 2 0 0 2 0 2 2 0 2",8).unwrap()
}

fn ajouter(a: &mut Mesh, b: Mesh) {
    let base = a.vertices.len();
    a.vertices.extend(b.vertices);
    a.faces.extend(b.faces.into_iter().map(|f| f.map(|v| v+base)));
}

fn erreur(a: &Mesh, options: [f64;3], message: &str) {
    let err = reparer(a,options).err().expect("un refus était attendu");
    assert!(err.contains(message),"{err}");
}

#[test]
fn ferme_inchange_et_triangle_inverse() {
    let mut m = cube();
    let (r,bilan) = reparer(&m,OPTIONS).unwrap();
    assert_eq!(r.vertices,m.vertices);
    assert_eq!(r.faces,m.faces);
    assert_eq!(bilan,[0.;5]);
    for i in [3,0,9] {
        m.faces[i].swap(1,2);
        let (r,bilan) = reparer(&m,OPTIONS).unwrap();
        assert_eq!(r.faces,cube().faces);
        assert_eq!(bilan,[0.,0.,1.,if i==0 {1.} else {0.},0.]);
        m.faces[i].swap(1,2);
    }
}

#[test]
fn deux_bords_concaves_obliques_sans_deplacement() {
    let mut m = profil::construire("@ extrude 2 0 0 3 0 3 1 1 1 1 3 0 3",8).unwrap();
    m.faces.truncate(12);
    m.faces[7].swap(1,2);
    for p in &mut m.vertices { p[2] += 5.*p[0]+3.*p[1]+900_000.; }
    let (r,bilan) = reparer(&m,OPTIONS).unwrap();
    assert_eq!(r.vertices,m.vertices);
    assert_eq!(bilan,[2.,8.,1.,0.,0.]);
    for (i,&f) in m.faces.iter().enumerate() {
        let [a,b,c] = f;
        assert_eq!(r.faces[i],if i==7 { [a,c,b] } else { f });
    }
    let (r2,b2) = reparer(&r,OPTIONS).unwrap();
    assert_eq!(b2,[0.;5]);
    assert_eq!(r2.faces,r.faces);
}

#[test]
fn orientation_globale_et_coques_imbriquees() {
    let mut m = cube();
    for f in &mut m.faces { f.swap(1,2); }
    let mut cavite = cube();
    for p in &mut cavite.vertices { *p = p.map(|x| x/2.+0.5); }
    ajouter(&mut m,cavite);
    let mut ilot = cube();
    for p in &mut ilot.vertices { *p = p.map(|x| x/4.+0.75); }
    ajouter(&mut m,ilot);
    let (r,b) = reparer(&m,OPTIONS).unwrap();
    assert_eq!(b,[0.,0.,24.,2.,1.]);
    let (r2,b) = reparer(&r,OPTIONS).unwrap();
    assert_eq!(b,[0.,0.,0.,0.,1.]);
    assert_eq!(r.faces,r2.faces);
}

#[test]
fn seuils_de_diametre_cotes_et_planeite() {
    let mut m = cube();
    m.faces.truncate(8);
    let avant = m.faces.clone();
    erreur(&m,[3.,10.,0.],"côtés");
    erreur(&m,[4.,2.8,0.],"diamètre");
    let (_,b) = reparer(&m,[4.,8_f64.sqrt(),0.]).unwrap();
    assert_eq!(b,[2.,4.,0.,0.,0.]);
    m.vertices[7][2] += 1.;
    erreur(&m,[4.,10.,0.],"plan");
    erreur(&m,[4.,10.,0.2],"plan");
    assert_eq!(reparer(&m,[4.,10.,0.3]).unwrap().1,b);
    assert_eq!(m.faces,avant);
}

#[test]
fn entree_et_options_invalides() {
    for options in [[2.,1.,0.],[257.,1.,0.],[3.1,1.,0.],[f64::NAN,1.,0.],
                    [3.,0.,0.],[3.,4_000_001.,0.],[3.,f64::NAN,0.],
                    [3.,1.,-0.1],[3.,1.,1.01],[3.,1.,f64::NAN]] {
        erreur(&cube(),options,"options");
    }
    for x in [f64::NAN,f64::INFINITY,1_000_001.] {
        let mut m = cube();
        m.vertices[0][0] = x;
        erreur(&m,OPTIONS,"coordonnée");
    }
    let mut m = cube();
    m.vertices.push([0.;3]);
    erreur(&m,OPTIONS,"isolé");
    m.faces[0][0] = usize::MAX;
    erreur(&m,OPTIONS,"indice");
    m.faces[0] = [0,0,1];
    erreur(&m,OPTIONS,"aplati");
    let mut m = cube();
    m.faces.push(m.faces[0]);
    erreur(&m,OPTIONS,"deux triangles");
}

fn cone(points: Vec<[f64;3]>) -> Mesh {
    let n = points.len();
    let mut vertices = points;
    vertices.push([0.,0.,4.]);
    Mesh { vertices, faces: (0..n).map(|i| [i,(i+1)%n,n]).collect() }
}

#[test]
fn bord_croise_et_bouchon_traversant_un_solide() {
    let m = cone(vec![[0.,0.,0.],[3.,2.,0.],[0.,2.,0.],[2.,0.,0.]]);
    erreur(&m,OPTIONS,"auto-intersecté");
    let mut m = cube();
    m.faces.retain(|f| !f.iter().all(|&v| v>=4));
    let mut obstacle = cube();
    for p in &mut obstacle.vertices { *p = [p[0]/4.+0.5,p[1]/4.+0.5,p[2]/4.+1.75]; }
    ajouter(&mut m,obstacle);
    croisements::verifier(&m).unwrap();
    erreur(&m,OPTIONS,"auto-intersection");
}

#[test]
fn bande_de_moebius() {
    let mut m = Mesh { vertices:Vec::new(), faces:Vec::new() };
    for i in 0..6 {
        let t = std::f64::consts::TAU*i as f64/6.;
        for s in [-0.5,0.5] {
            let r = 2.+s*(t/2.).cos();
            m.vertices.push([r*t.cos(),r*t.sin(),s*(t/2.).sin()]);
        }
        let (c,d) = if i==5 { (1,0) } else { (2*i+2,2*i+3) };
        m.faces.extend([[2*i,c,d],[2*i,d,2*i+1]]);
    }
    erreur(&m,OPTIONS,"non orientable");
}

#[test]
fn travail_borne_sur_tous_les_trous() {
    let mut m = Mesh { vertices:Vec::new(), faces:Vec::new() };
    for k in 0..4 {
        let mut c = cone((0..256).map(|i| {
            let t = std::f64::consts::TAU*i as f64/256.;
            [t.cos(),t.sin(),0.]
        }).collect());
        for p in &mut c.vertices { p[0] += 4.*k as f64; }
        ajouter(&mut m,c);
    }
    erreur(&m,[256.,3.,0.],"cumulée");
}

#[test]
fn trou_triangulaire_et_sommet_pince() {
    let mut m = cube();
    let dernier = m.faces.pop().unwrap();
    let (r,bilan) = reparer(&m,[3.,3.,0.]).unwrap();
    assert_eq!(bilan,[1.,1.,0.,0.,0.]);
    let cap = *r.faces.last().unwrap();
    assert!((0..3).any(|k| [cap[k],cap[(k+1)%3],cap[(k+2)%3]]==dernier));
    let mut m = cube();
    // Un triangle isolé touche le cube par un seul sommet commun.
    m.vertices.extend([[-1.,0.,0.],[0.,-1.,0.]]);
    m.faces.push([0,8,9]);
    erreur(&m,OPTIONS,"pincé");
}
