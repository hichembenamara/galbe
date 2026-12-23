#![allow(dead_code)]
mod croisements;
mod glisser;
mod maillage;
mod mesh;
mod proximite;

use glisser::sommet;
use mesh::Mesh;

fn plan() -> Mesh {
    Mesh {
        vertices: vec![[-15.,-15.,0.],[15.,-15.,0.],[15.,15.,0.],[-15.,15.,0.]],
        faces: vec![[0,1,2],[0,2,3]],
    }
}

#[test]
fn rail_de_bord_du_studio() {
    // tests/glissement.cjs : le bord (0,1) à +0.5 donne les rails (0,3) et (1,2).
    let premier = sommet(plan(),0,3,0.5).unwrap();
    assert_eq!(premier.vertices[0],[-15.,0.,0.]);
    for i in 1..4 {
        assert_eq!(premier.vertices[i].map(f64::to_bits),plan().vertices[i].map(f64::to_bits));
    }
    assert_eq!(premier.faces,plan().faces);
    let repete = sommet(plan(),0,3,0.5).unwrap();
    assert_eq!(premier.vertices[0].map(f64::to_bits),repete.vertices[0].map(f64::to_bits));
    let deux = sommet(premier,1,2,0.5).unwrap();
    assert_eq!(deux.vertices,vec![[-15.,0.,0.],[15.,0.,0.],[15.,15.,0.],[-15.,15.,0.]]);
    assert_eq!(deux.faces,plan().faces);
}

#[test]
fn glissement_oblique_sur_surface_fermee() {
    let tetra = Mesh {
        vertices: vec![[1.,2.,3.],[9.,6.,-1.],[2.,8.,3.],[0.,2.,10.]],
        faces: vec![[0,2,1],[0,1,3],[0,3,2],[1,2,3]],
    };
    let m = sommet(tetra,0,1,0.25).unwrap();
    assert_eq!(m.vertices[0],[3.,3.,2.]);
    maillage::verifier(&m,true).unwrap();
}

#[test]
fn parametres_topologie_et_arrondi() {
    for f in [f64::NAN,f64::INFINITY,f64::NEG_INFINITY,-0.5,0.,1.,1.5] {
        assert!(sommet(plan(),0,1,f).is_err());
    }
    for (de,vers) in [(0,0),(4,0),(0,usize::MAX),(1,3)] {
        assert!(sommet(plan(),de,vers,0.5).is_err());
    }
    let mut m = plan();
    m.faces[0][0] = 4;
    assert!(sommet(m,0,1,0.5).is_err());
    let mut m = plan();
    m.vertices[0][1] = f64::NAN;
    assert!(sommet(m,0,1,0.5).is_err());
    let mut m = plan();
    m.faces[0].swap(1,2);
    assert!(sommet(m,0,1,0.5).is_err());
    assert!(sommet(plan(),0,1,f64::MIN_POSITIVE).err().unwrap().contains("représentable"));
}

#[test]
fn angle_presque_plat_et_face_retournee() {
    for coin in 0..3 {
        let mut m = plan();
        m.faces[0].rotate_left(coin);
        assert!(sommet(m,0,1,1.-1e-12).err().unwrap().contains("aplati"));
    }
    let plie = |x,z| Mesh {
        vertices: vec![[0.,0.,0.],[x,0.,z],[0.,2.,0.],[-2.,-2.,0.]],
        faces: vec![[0,1,2],[0,2,3]],
    };
    let e = sommet(plie(-2.9999999997,1e-12),0,1,1./3.).err().unwrap();
    assert!(e.contains("aplati"),"{e}");
    let e = sommet(plie(-3.,1.),0,1,0.5).err().unwrap();
    assert!(e.contains("retourné"),"{e}");
}

#[test]
fn auto_intersections_avant_et_apres() {
    let surface = |hauteur| Mesh {
        vertices: vec![[0.,0.,0.],[2.,0.,2.],[0.,2.,0.],[-2.,0.,0.],
                       [-0.5,0.4,hauteur-0.1],[-0.5,0.4,hauteur+0.1],[-0.5,0.6,hauteur]],
        faces: vec![[0,1,2],[0,2,3],[4,5,6]],
    };
    for (hauteur,croise_avant) in [(0.,true),(1./3.,false)] {
        let mut temoin = surface(hauteur);
        assert_eq!(croisements::verifier(&temoin).is_err(),croise_avant);
        temoin.vertices[0] = [1.,0.,1.];
        assert_eq!(croisements::verifier(&temoin).is_err(),!croise_avant);
        let e = sommet(surface(hauteur),0,1,0.5).err().unwrap();
        assert!(e.contains("auto-intersection"),"{e}");
    }
}
