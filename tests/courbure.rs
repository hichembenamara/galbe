#![allow(dead_code)]
mod courbure;
mod maillage;
mod mesh;
mod proximite;

use courbure::calculer;
use mesh::Mesh;

fn disque(anneau: [[f64;3];4]) -> Mesh {
    let mut vertices = vec![[0.;3]];
    vertices.extend(anneau);
    Mesh { vertices, faces: vec![[0,1,2],[0,2,3],[0,3,4],[0,4,1]] }
}

fn proche(x: f64, y: f64) { assert!((x-y).abs()<2e-13, "{x} ≠ {y}"); }

#[test]
fn plan_incline_obtus_et_bords() {
    let mut m = disque([[20.,0.,0.],[0.2,0.1,0.],[-1.,0.,0.],[0.,-2.,0.]]);
    for p in &mut m.vertices { p[2] = p[0]*2.0+p[1]; }
    maillage::verifier(&m,false).unwrap();
    for h in calculer(&m).unwrap() { proche(h,0.0); }
}

#[test]
fn sphere_orientation_et_echelle() {
    for rayon in [0.125,1.,17.] {
        let mut m = disque([[rayon,0.,0.],[0.,rayon,0.],[-rayon,0.,0.],[0.,-rayon,0.]]);
        m.vertices[0][2] = rayon;
        m.vertices.push([0.,0.,-rayon]);
        for i in 0..4 { m.faces.push([5,(i+1)%4+1,i+1]); }
        maillage::verifier(&m,true).unwrap();
        for h in calculer(&m).unwrap() { proche(h,1.0/rayon); }
        for f in &mut m.faces { f.swap(1,2); }
        for h in calculer(&m).unwrap() { proche(h,-1.0/rayon); }
    }
}

#[test]
fn selle_et_creux_ouverts() {
    let mut m = disque([[1.,0.,1.],[0.,1.,-1.],[-1.,0.,1.],[0.,-1.,-1.]]);
    proche(calculer(&m).unwrap()[0],0.0);
    for p in &mut m.vertices[1..] { p[2] = 1.0; }
    let h = calculer(&m).unwrap();
    assert!(h[0] < -0.5);
    assert_eq!(h[1..],[0.;4]);
}

#[test]
fn geometries_indeterminees() {
    let mut m = Mesh { vertices: vec![[0.;3],[1.,0.,0.],[0.,1.,0.]], faces: vec![] };
    assert!(calculer(&m).is_err());
    m.faces.push([0,1,1]);
    assert!(calculer(&m).unwrap_err().contains("dégénéré"));
    m.faces = vec![[0,1,2],[0,2,1]];
    assert!(calculer(&m).unwrap_err().contains("normale"));
    m.faces.pop();
    m.vertices[0][1] = f64::NAN;
    assert!(calculer(&m).is_err());
}
