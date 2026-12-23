#![allow(dead_code)]
mod criteres;
mod maillage;
mod mesh;
mod proximite;

use criteres::selection;
use mesh::Mesh;

fn grille() -> Mesh {
    Mesh {
        vertices: vec![[0.,0.,0.], [2.,0.,0.], [2.,1.,0.], [0.,2.,0.]],
        faces: vec![[2,0,1], [0,2,3]],
    }
}

#[test]
fn cube_angles_droits_et_ordre_des_aretes() {
    let a = Mesh {
        vertices: vec![[0.,0.,0.],[1.,0.,0.],[1.,1.,0.],[0.,1.,0.],
                       [0.,0.,1.],[1.,0.,1.],[1.,1.,1.],[0.,1.,1.]],
        faces: vec![[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],
                    [1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]],
    };
    let plis = [0.,1.,1.,1.,1.,1.,1.,0.,1.,1.,1.,0.,1.,1.,0.,1.,0.,0.];
    for _ in 0..2 {
        assert_eq!(selection(&a, 0, 90., 90.).unwrap(), plis);
    }
    assert_eq!(selection(&a, 0, 0., 180.).unwrap(), plis);
    assert_eq!(selection(&a, 0, 0., 89.999999).unwrap(), [0.; 18]);
    assert_eq!(selection(&a, 3, 0., 0.).unwrap(), [0.; 18]);
}

#[test]
fn grille_bords_aires_et_diagonale_plate() {
    let a = grille();
    assert_eq!(selection(&a, 3, 0., 0.).unwrap(), [0.,1.,1.,1.,1.]);
    assert_eq!(selection(&a, 0, 0., 180.).unwrap(), [0.; 5]);
    assert_eq!(selection(&a, 1, 1., 1.).unwrap(), [1.,0.]);
    assert_eq!(selection(&a, 1, 2., 2.).unwrap(), [0.,1.]);
    assert_eq!(selection(&a, 1, 1., 2.).unwrap(), [1.,1.]);
}

#[test]
fn plis_positifs_negatifs_et_quasi_plats() {
    for degres in [60_f64, -60., 180., 0.000001, 0.00001] {
        let t = degres.to_radians();
        let a = Mesh {
            vertices: vec![[0.,0.,0.], [1.,0.,0.], [0.,1.,0.], [0.,-t.cos(),t.sin()]],
            faces: vec![[0,1,2], [1,0,3]],
        };
        let cible = degres.abs();
        let masque = selection(&a, 0, cible, cible).unwrap();
        assert_eq!(masque, [f64::from(cible > 0.000001),0.,0.,0.,0.]);
    }
}

#[test]
fn composantes_faces_entrelacees_et_sommets_coincidents() {
    let mut a = grille();
    let autre = a.vertices[0..3].to_vec();
    a.vertices.extend(autre);
    a.faces.insert(1, [4,5,6]);
    assert_eq!(selection(&a, 2, 0., 0.).unwrap(), [1.,0.,1.]);
    assert_eq!(selection(&a, 2, 1., 0.).unwrap(), [0.,1.,0.]);
    assert_eq!(selection(&a, 2, 2., 0.).unwrap(), [1.,0.,1.]);
}

#[test]
fn parametres_refuses() {
    let a = grille();
    for (mode, min, max) in [
        (0,-1.,90.), (0,0.,181.), (0,90.,80.), (0,f64::NAN,0.),
        (1,-1.,1.), (1,0.,1e14 + 1.), (1,2.,1.), (1,0.,f64::INFINITY),
        (2,-1.,0.), (2,0.5,0.), (2,2.,0.), (2,0.,1.), (2,f64::NAN,0.),
        (3,1.,0.), (3,0.,1.), (4,0.,0.),
    ] { assert!(selection(&a, mode, min, max).is_err()); }
}

#[test]
fn maillages_refuses() {
    for faces in [
        vec![], vec![[0,1,8]], vec![[0,0,2]],
        vec![[2,0,1], [2,0,3]], vec![[2,0,1]; 200_001],
    ] {
        let mut a = grille();
        a.faces = faces;
        for mode in 0..=3 { assert!(selection(&a, mode, 0., 0.).is_err()); }
    }
}
