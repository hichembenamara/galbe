#![allow(dead_code)]
mod chemins;
mod maillage;
mod mesh;
mod proximite;

use chemins::{distances, trajet};
use mesh::Mesh;

fn ruban() -> Mesh {
    let mut m = Mesh { vertices: vec![], faces: vec![] };
    for (x,z) in [(0.,0.), (5.,0.), (10.,0.), (10.,0.125), (5.,0.125), (0.,0.125)] {
        let i = m.vertices.len();
        m.vertices.extend([[x,0.,z], [x,1.,z]]);
        if i >= 2 { m.faces.extend([[i-2,i,i+1], [i-2,i+1,i-1]]); }
    }
    m
}

fn proche(x: f64, y: f64) {
    assert!((x-y).abs() <= 2e-12 * y.abs().max(1.0), "{x} ≠ {y}");
}

#[test]
fn pli_diagonale_et_similitudes() {
    for s in [0.001, 1., 1000.] {
        let mut m = ruban();
        let (sin, cos) = 0.73_f64.sin_cos();
        for p in &mut m.vertices {
            let [x,y,z] = *p;
            *p = [s*(cos*x-sin*y), s*(sin*x+cos*y), s*z];
        }
        let mut graines = vec![0.; m.vertices.len()];
        graines[0] = 1.;
        let d = distances(&m,&graines).unwrap();
        proche(d[3], 26_f64.sqrt()*s);
        proche(d[10], 20.125*s);
    }
}

#[test]
fn plusieurs_sources_et_composante_sans_graine() {
    let mut m = ruban();
    m.vertices.extend([[0.,0.,0.],[0.,1.,0.],[1.,0.,0.]]);
    m.faces.push([12,13,14]);
    let mut graines = vec![0.; 15];
    graines[0] = 1.;
    graines[8] = 1.;
    let d = distances(&m,&graines).unwrap();
    assert_eq!(&d[12..], &[-1.;3]);
    assert_eq!((d[0], d[8], d[10]), (0.,0.,5.));
    graines[13] = 1.;
    assert_eq!(&distances(&m,&graines).unwrap()[12..], &[1.,0.,2_f64.sqrt()]);
}

#[test]
fn entrees_refusees() {
    let mut m = ruban();
    let n = m.vertices.len();
    assert!(distances(&m,&[1.]).is_err());
    assert!(distances(&m,&vec![0.;n]).is_err());
    for x in [-1.,0.5,2.,f64::NAN,f64::INFINITY] {
        let mut graines = vec![1.;n];
        graines[1] = x;
        assert!(distances(&m,&graines).is_err());
    }
    m.faces[0][0] = n;
    assert!(distances(&m,&vec![1.;n]).is_err());
}

#[test]
fn toutes_paires_et_ordre_des_faces() {
    let mut m = ruban();
    let n = m.vertices.len();
    let mut ref_d = vec![vec![f64::INFINITY;n];n];
    for (i, ligne) in ref_d.iter_mut().enumerate() { ligne[i] = 0.; }
    for f in &m.faces {
        for &i in f {
            for &j in f {
                ref_d[i][j] = (0..3).map(|k| (m.vertices[i][k]-m.vertices[j][k]).powi(2)).sum::<f64>().sqrt();
            }
        }
    }
    for k in 0..n {
        for i in 0..n {
            for j in 0..n { ref_d[i][j] = ref_d[i][j].min(ref_d[i][k]+ref_d[k][j]); }
        }
    }
    for i in 0..n {
        for j in i..n {
            let mut graines = vec![0.;n];
            graines[i] = 1.;
            graines[j] = 1.;
            let d = distances(&m,&graines).unwrap();
            for k in 0..n { proche(d[k], ref_d[i][k].min(ref_d[j][k])); }
            m.faces.reverse();
            assert_eq!(d, distances(&m,&graines).unwrap());
        }
    }
}

#[test]
fn plafond_deux_cent_mille_triangles() {
    let mut m = Mesh { vertices: vec![], faces: vec![] };
    for i in 0..=100_000 {
        m.vertices.extend([[i as f64,0.,0.],[i as f64,1.,0.]]);
        let j = 2*i;
        if j>0 { m.faces.extend([[j-2,j,j+1],[j-2,j+1,j-1]]); }
    }
    let mut graines = vec![0.;m.vertices.len()];
    graines[0] = 1.;
    assert_eq!(distances(&m,&graines).unwrap()[200_000], 100_000.);
    let (chemin, longueur) = trajet(&m, 0, 200_000).unwrap();
    assert!(chemin.into_iter().eq((0..=200_000).step_by(2)));
    assert_eq!(longueur, 100_000.);
}

#[test]
fn trajet_sur_le_pli() {
    let m = ruban();
    let mut graines = vec![0.; m.vertices.len()];
    graines[0] = 1.;
    let (chemin, longueur) = trajet(&m, 0, 10).unwrap();
    assert_eq!(chemin, [0, 2, 4, 6, 8, 10]);
    assert_eq!(longueur, 20.125);
    assert_eq!(longueur, distances(&m, &graines).unwrap()[10]);
}

#[test]
fn trajet_egalite_independante_des_faces() {
    let mut m = Mesh { vertices: vec![[0.,0.,0.],[1.,0.,0.],[0.,1.,0.],[1.,1.,0.]],
                       faces: vec![[0,1,2], [1,3,2]] };
    for _ in 0..2 {
        assert_eq!(trajet(&m, 0, 3).unwrap(), (vec![0,1,3], 2.));
        m.faces.reverse();
    }
}

#[test]
fn trajet_refuse() {
    let mut m = ruban();
    assert!(trajet(&m, 1, 1).is_err());
    assert!(trajet(&m, usize::MAX, 1).is_err());
    assert!(trajet(&m, 1, m.vertices.len()).is_err());
    m.vertices.extend([[0.,2.,0.],[1.,2.,0.],[0.,3.,0.]]);
    m.faces.push([12,13,14]);
    assert!(trajet(&m, 0, 12).is_err());
    m.faces[0][0] = usize::MAX;
    assert!(trajet(&m, 0, 1).is_err());
}
