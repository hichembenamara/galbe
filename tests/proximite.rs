#![allow(dead_code)]
mod mesh;
mod maillage;
mod proximite;

use mesh::Mesh;
use proximite::Surface;

fn cube(mesh: &mut Mesh, x: f64, r: f64, inverse: bool) {
    let base = mesh.vertices.len();
    for z in [-r,r] {
        for y in [-r,r] {
            for dx in [-r,r] { mesh.vertices.push([x+dx,y,z]); }
        }
    }
    for [a,b,c,d] in [[0,2,3,1],[4,5,7,6],[0,1,5,4],[2,6,7,3],[0,4,6,2],[1,3,7,5]] {
        for mut face in [[a,b,c],[a,c,d]] {
            if inverse { face.swap(0,1); }
            mesh.faces.push(face.map(|i| base+i));
        }
    }
}

fn egal(a: f64, b: f64) { assert!((a-b).abs() <= 1e-12, "{a} ≠ {b}"); }

#[test]
fn cube_faces_aretes_sommets_diagonales() {
    let mut mesh = Mesh { vertices: vec![], faces: vec![] };
    cube(&mut mesh,0.0,1.0,false);
    let s = Surface::new(&mesh);
    for x in [-2.0_f64,-1.0,-0.5,0.0,0.5,1.0,2.0] {
        for y in [-1.5_f64,-1.0,-0.25,0.0,0.25,1.0,1.5] {
            for z in [-1.5_f64,-1.0,-0.25,0.0,0.25,1.0,1.5] {
                let p = [x,y,z];
                let excess = p.map(|a| a.abs()-1.0);
                let outside = excess.iter().map(|a| a.max(0.0).powi(2)).sum::<f64>().sqrt();
                let inside = excess.into_iter().fold(f64::NEG_INFINITY,f64::max).min(0.0);
                egal(s.distance(p),outside+inside);
                let q = s.proche(p);
                egal(s.distance(q),0.0);
                egal((0..3).map(|k| (q[k]-p[k]).powi(2)).sum::<f64>().sqrt(),(outside+inside).abs());
            }
        }
    }
    let near = f64::from_bits(1.0_f64.to_bits()-1);
    assert!(s.distance([near,near,near]) < 0.0);
    assert!(!s.sature());
}

#[test]
fn coques_creuses_composantes_et_rayons_tangents() {
    let mut mesh = Mesh { vertices: vec![], faces: vec![] };
    cube(&mut mesh,0.0,3.0,false);
    cube(&mut mesh,0.0,1.0,true);
    cube(&mut mesh,7.0,1.0,false);
    let s = Surface::new(&mesh);
    for (p,d) in [([0.,0.,0.],1.),([2.,0.,0.],-1.),([7.,0.,0.],-1.),([4.,0.,0.],1.),
                  ([-2.,1.,0.],-1.),([-2.,1.,1.],-1.),([2.,1.,1.],-1.),
                  ([0.,3.,1.],0.),([0.,1.,1.],0.),([0.,0.,3.],0.)] {
        egal(s.distance(p),d);
    }
}

#[test]
fn octaedre() {
    let mut mesh = Mesh { vertices: vec![], faces: vec![] };
    for k in 0..3 {
        for v in [-1.,1.] {
            let mut p = [0.;3];
            p[k] = v;
            mesh.vertices.push(p);
        }
    }
    for x in 0..2 {
        for y in 0..2 {
            for z in 0..2 {
                let mut f = [x,2+y,4+z];
                if (x+y+z)%2 == 0 { f.swap(1,2); }
                mesh.faces.push(f);
            }
        }
    }
    let s = Surface::new(&mesh);
    for x in [-0.5,0.0,0.5] {
        for y in [-0.25,0.0,0.25] {
            for z in [-0.125,0.0,0.125] {
                let p: [f64;3] = [x,y,z];
                egal(s.distance(p),(x.abs()+y.abs()+z.abs()-1.0)/3.0_f64.sqrt());
            }
        }
    }
    egal(s.distance([1.,1.,1.]),2.0/3.0_f64.sqrt());
    egal(s.distance([2.,0.,0.]),1.0);
}

#[test]
fn triangle_ouvert_projection_aretes_et_sommets() {
    let m = Mesh { vertices: vec![[0.,0.,0.],[2.,0.,0.],[0.,2.,0.]], faces: vec![[0,1,2]] };
    let s = Surface::new(&m);
    for (p,q) in [([0.25,0.5,-4.],[0.25,0.5,0.]),([2.,2.,7.],[1.,1.,0.]),
                  ([-3.,0.5,0.],[0.,0.5,0.]),([4.,-1.,1.],[2.,0.,0.])] {
        assert_eq!(s.proche(p),q);
    }
}
