#![allow(dead_code)]
mod vrille;
mod croisements;
mod maillage;
mod mesh;
mod proximite;

use mesh::Mesh;
use vrille::deformer;

const Z: [f64;3] = [0.,0.,1.];
fn triangle() -> Mesh {
    Mesh { vertices: vec![[-0.,0.,0.],[1.,0.,0.],[0.,1.,0.]], faces: vec![[0,1,2]] }
}

#[test]
fn identite_et_poids_partiels() {
    for (angle,poids) in [(0.,[1.;3]),(90.,[0.;3])] {
        let m = deformer(triangle(),[0.;3],Z,angle,&poids).unwrap();
        for (p,q) in m.vertices.iter().zip(triangle().vertices) {
            assert_eq!(p.map(f64::to_bits),q.map(f64::to_bits));
        }
    }
    let m = deformer(triangle(),[0.;3],Z,90.,&[0.,0.5,1.]).unwrap();
    assert_eq!(m.vertices[0].map(f64::to_bits),triangle().vertices[0].map(f64::to_bits));
    for k in 0..2 { assert!((m.vertices[1][k]-0.5_f64.sqrt()).abs()<1e-14); }
    assert_eq!(m.vertices[2],[-1.,0.,0.]);
    assert_eq!(m.faces,triangle().faces);
}

#[test]
fn demi_tour_rigide_oblique() {
    for x in [f64::MAX,f64::from_bits(1)] {
        let m = deformer(triangle(),[2.,3.,1.],[x,x,0.],180.,&[1.;3]).unwrap();
        for (p,[a,b,c]) in m.vertices.iter().zip(triangle().vertices) {
            let attendu = [b-1.,a+1.,2.-c];
            for k in 0..3 { assert!((p[k]-attendu[k]).abs()<1e-13); }
        }
        assert_eq!(m.faces,triangle().faces);
    }
}

#[test]
fn pli_aplatissement_et_collision() {
    for angle in [180.,90.] {
        let err = deformer(triangle(),[0.;3],Z,angle,&[0.,1.,0.]).err().unwrap();
        assert!(err.contains("aplati ou retourné"),"{err}");
    }
    let paire = |signe: f64| Mesh {
        vertices:vec![[1.,0.,0.],[2.,0.,0.],[1.,1.,0.],[signe,0.,0.],[2.*signe,0.,0.],[signe,signe,0.]],
        faces:vec![[0,1,2],[3,4,5]],
    };
    for (m,angle) in [(paire(-1.),180.),(paire(1.),0.)] {
        let err = deformer(m,[0.;3],Z,angle,&[0.,0.,0.,1.,1.,1.]).err().unwrap();
        assert!(err.contains("auto-intersection"),"{err}");
    }
}

#[test]
fn entrees_et_sortie_invalides() {
    for x in [f64::NAN,f64::INFINITY,36001.,-36001.] {
        assert!(deformer(triangle(),[0.;3],Z,x,&[1.;3]).is_err());
    }
    for x in [f64::NAN,f64::INFINITY,1e6+1.] {
        assert!(deformer(triangle(),[x;3],Z,0.,&[1.;3]).is_err());
    }
    for axe in [[0.;3],[1.,f64::NAN,0.],[f64::INFINITY;3]] {
        assert!(deformer(triangle(),[0.;3],axe,0.,&[1.;3]).is_err());
    }
    for poids in [vec![],vec![1.;4],vec![-0.1;3],vec![1.1;3],vec![f64::NAN;3]] {
        assert!(deformer(triangle(),[0.;3],Z,0.,&poids).is_err());
    }
    let mut m = triangle();
    m.faces[0][0]=42;
    assert!(deformer(m,[0.;3],Z,0.,&[0.;3]).is_err());
    assert!(deformer(triangle(),[1e6,0.,0.],Z,180.,&[1.;3]).is_err());
}
