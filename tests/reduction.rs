#![allow(dead_code)]

mod mesh;
mod reduction;
use mesh::Mesh;
use reduction::reduire;
use std::collections::{BTreeMap, BTreeSet};

fn sub(a: [f64;3], b: [f64;3]) -> [f64;3] { std::array::from_fn(|i| a[i]-b[i]) }
fn dot(a: [f64;3], b: [f64;3]) -> f64 { (0..3).map(|i|a[i]*b[i]).sum() }
fn cross(a: [f64;3], b: [f64;3]) -> [f64;3] {
    [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
}

fn check(mesh: &Mesh, euler: isize) -> f64 {
    let mut edges = BTreeMap::new();
    let mut unique = BTreeSet::new();
    let mut volume = 0.0;
    for &tri in &mesh.faces {
        let [a,b,c] = tri.map(|v| mesh.vertices[v]);
        let n = cross(sub(b,a),sub(c,a));
        assert!(dot(n,n) > 0.0);
        volume += dot(a,n)/6.0;
        let mut key = tri;
        key.sort_unstable();
        assert!(unique.insert(key));
        for i in 0..3 {
            let (x,y) = (tri[i],tri[(i+1)%3]);
            edges.entry((x.min(y),x.max(y))).or_insert([0;2])[usize::from(x>y)] += 1;
        }
    }
    assert!(edges.values().all(|count| *count == [1,1]));
    assert_eq!(mesh.vertices.len() as isize - edges.len() as isize + mesh.faces.len() as isize,euler);
    assert!(volume > 0.0);
    volume
}

fn sphere(n: usize) -> Mesh {
    let mut vertices = vec![[1.,0.,0.],[0.,1.,0.],[-1.,0.,0.],[0.,-1.,0.],[0.,0.,1.],[0.,0.,-1.]];
    let mut faces = Vec::new();
    for i in 0..4 {
        faces.extend([[4,i,(i+1)%4],[5,(i+1)%4,i]]);
    }
    for _ in 0..n {
        let mut midpoints = BTreeMap::new();
        let mut midpoint = |i:usize,j:usize| *midpoints.entry((i.min(j),i.max(j))).or_insert_with(|| {
            let v = std::array::from_fn(|k| vertices[i][k]+vertices[j][k]);
            let len = dot(v,v).sqrt();
            vertices.push(v.map(|x| x/len));
            vertices.len()-1
        });
        let mut next = Vec::new();
        for [a,b,c] in faces {
            let [x,y,z] = [midpoint(a,b),midpoint(b,c),midpoint(c,a)];
            next.extend([[a,x,z],[x,b,y],[z,y,c],[x,y,z]]);
        }
        faces = next;
    }
    Mesh { vertices, faces }
}

fn torus(n: usize, m: usize) -> Mesh {
    use std::f64::consts::TAU;
    let mut vertices = Vec::new();
    let mut faces = Vec::new();
    for i in 0..n {
        let u = i as f64 * TAU / n as f64;
        for j in 0..m {
            let v = j as f64 * TAU / m as f64;
            let radius = 3.0 + v.cos();
            vertices.push([u.cos()*radius,u.sin()*radius,v.sin()]);
            let (a,b,c,d) = (i*m+j, ((i+1)%n)*m+j, ((i+1)%n)*m+(j+1)%m, i*m+(j+1)%m);
            faces.extend([[a,b,c],[a,c,d]]);
        }
    }
    Mesh { vertices, faces }
}

#[test]
fn sphere_progressive() {
    let mut mesh = sphere(4);
    let initial = mesh.faces.len();
    let volume = check(&mesh,2);
    for percent in [50,25,10] {
        let target = initial*percent/100;
        let lod = reduire(&mesh,target,55.0).unwrap();
        assert_eq!(lod.faces.len(),target.next_multiple_of(2));
        let v = check(&lod,2);
        assert!(v/volume > 0.97 && v/volume < 1.02, "volume {v} / {volume}");
        assert!(lod.vertices.iter().all(|&p| (0.95..1.05).contains(&dot(p,p).sqrt())));
        mesh = lod;
    }
}

#[test]
fn torus_hole_and_determinism() {
    let m = torus(64,24);
    let v = check(&m,0);
    let a = reduire(&m,347,65.).unwrap();
    let b = reduire(&m,347,65.).unwrap();
    assert_eq!(a.faces.len(),348);
    assert!(check(&a,0)/v > 0.90);
    assert_eq!(a.faces,b.faces);
    assert_eq!(a.vertices,b.vertices);
}

#[test]
fn sharp_cube_and_exhaustion() {
    let cube = Mesh {
        vertices:vec![[-1.,-1.,-1.],[1.,-1.,-1.],[1.,1.,-1.],[-1.,1.,-1.],[-1.,-1.,1.],[1.,-1.,1.],[1.,1.,1.],[-1.,1.,1.]],
        faces:vec![[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]],
    };
    let unchanged = reduire(&cube,4,90.).unwrap();
    assert_eq!(unchanged.faces,cube.faces);
    assert_eq!(unchanged.vertices,cube.vertices);
    let small = reduire(&cube,4,180.).unwrap();
    assert_eq!(small.faces.len(),4);
    check(&small,2);
    let tetra = reduire(&small,4,180.).unwrap();
    assert_eq!(tetra.faces,small.faces);
}

#[test]
fn invalid_arguments_and_input() {
    let mut m = sphere(1);
    for (count,angle) in [(0,45.),(33,45.),(4,0.),(4,-1.),(4,181.),(4,f64::NAN)] {
        assert!(reduire(&m,count,angle).is_err());
    }
    m.faces[0].swap(1,2);
    assert!(reduire(&m,4,45.).is_err());
    m.faces.pop();
    assert!(reduire(&m,4,45.).is_err());
    m.faces[0] = [usize::MAX,0,1];
    assert!(reduire(&m,4,45.).is_err());
    m.faces[0] = [0,0,1];
    assert!(reduire(&m,4,45.).is_err());
    m.faces.resize(200_001,[0,1,2]);
    assert!(reduire(&m,4,45.).is_err());
}

#[test]
#[ignore = "200000-triangle capacity benchmark"]
fn capacity() {
    let mesh = torus(400,250);
    let small = reduire(&mesh,20_000,60.).unwrap();
    assert_eq!(small.faces.len(),20_000);
    check(&small,0);
}
