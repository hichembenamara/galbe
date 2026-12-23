#![allow(dead_code)]
mod mesh;
mod croisements;

use croisements::verifier;
use mesh::Mesh;

fn pair(points: &[[f64;3]], second: [usize;3], crossing: bool) {
    // Every winding, starting vertex and face order gives the same answer.
    for order in [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]] {
        for other in [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]] {
            let b = other.map(|i| second[i]);
            for faces in [[order,b],[b,order]] {
                let mesh = Mesh { vertices:points.to_vec(), faces:faces.into() };
                let result = verifier(&mesh);
                assert_eq!(result.is_err(),crossing,"{faces:?}, {result:?}");
            }
        }
    }
}

#[test]
fn faces_sans_sommet_commun() {
    for (tri,hit) in [
        ([[1.,1.,-1.],[1.,1.,1.],[3.,1.,1.]],true),
        ([[3.,3.,-1.],[3.,3.,1.],[4.,4.,1.]],false),
        ([[1.,1.,0.],[1.,1.,1.],[3.,1.,1.]],true),
        ([[0.,0.,0.],[1.,1.,1.],[3.,1.,1.]],true),
        ([[1.,1.,0.],[1.,2.,0.],[2.,1.,0.]],true),
        ([[2.,-1.,0.],[3.,-1.,0.],[3.,4.,0.]],true),
        ([[2.,-1.,0.],[3.,-1.,0.],[2.,0.,0.]],true),
        ([[2.,-1.,0.],[3.,0.,0.],[2.,0.,0.]],true),
        ([[3.,3.,0.],[4.,3.,0.],[4.,4.,0.]],false),
    ] {
        let mut v = vec![[0.,0.,0.],[4.,0.,0.],[0.,4.,0.]];
        v.extend(tri);
        pair(&v,[3,4,5],hit);
    }
}

#[test]
fn sommet_et_arete_en_commun() {
    for (a,b,hit) in [
        ([-1.,0.,0.],[0.,-1.,0.],false),
        ([-1.,0.,0.],[0.,1.,1.],false),
        ([1.,0.,0.],[0.,1.,1.],true),
        ([1.,1.,-1.],[1.,1.,1.],true),
        ([1.,1.,0.],[1.,2.,0.],true),
    ] {
        pair(&[[0.,0.,0.],[4.,0.,0.],[0.,4.,0.],a,b],[0,3,4],hit);
    }
    for (p,hit) in [([1.,-1.,0.],false),([1.,1.,0.],true),([1.,1.,1e-200],false)] {
        pair(&[[0.,0.,0.],[4.,0.,0.],[0.,4.,0.],p],[0,1,3],hit);
    }
}

#[test]
fn plans_obliques_un_ulp_et_petites_faces() {
    let a = [0.,0.,0.];
    let b = [1.,0.,1.];
    let c = [0.,1.,1.];
    let up = |z:f64| f64::from_bits(z.to_bits()+1);
    let down = |z:f64| f64::from_bits(z.to_bits()-1);
    for (z,hit) in [(0.25,true),(up(0.25),false),(down(0.25),true)] {
        pair(&[a,b,c,[0.125,0.125,z],[0.25,0.125,up(0.375)],[0.125,0.25,up(0.375)]],[3,4,5],hit);
    }
    for scale in [1e-75,1e-9,1.0,1e4] {
        let v = [a,b,c,[0.25,0.25,0.125],[0.25,0.25,0.875],[1.,1.,1.]]
            .map(|p| p.map(|x| x*scale));
        pair(&v,[3,4,5],true);
    }
}

fn tetra(mesh: &mut Mesh, radius: f64) {
    let start = mesh.vertices.len();
    mesh.vertices.extend([[1.,1.,1.],[-1.,-1.,1.],[-1.,1.,-1.],[1.,-1.,-1.]]
        .map(|p| p.map(|x| x*radius)));
    mesh.faces.extend([[0,1,2],[0,3,1],[1,3,2],[2,3,0]].map(|f| f.map(|v| start+v)));
}

#[test]
fn coques_imbriquees_et_sphere_sdf() {
    let mut m = Mesh { vertices:vec![], faces:vec![] };
    tetra(&mut m,3.0);
    tetra(&mut m,1.0);
    verifier(&m).unwrap();
    let n = 21;
    let low = [-1.25;3];
    let step = 0.125;
    let sdf = |p:[f64;3]| p.into_iter().map(|x| x*x).sum::<f64>().sqrt()-1.0;
    let field:Vec<_> = (0..n*n*n).map(|i| sdf([i%n,i/n%n,i/n/n].map(|v| low[0]+step*v as f64))).collect();
    let sphere = mesh::polygonize(n,low,step,&field,[[-1.;3],[1.;3]],&sdf);
    assert!(sphere.faces.len()>100);
    verifier(&sphere).unwrap();
}

#[test]
fn grille_ouverte_200000_triangles() {
    let (nx,ny) = (400,250);
    let mut mesh = Mesh { vertices:vec![], faces:vec![] };
    for y in 0..=ny {
        for x in 0..=nx { mesh.vertices.push([x as f64,y as f64,0.]); }
    }
    for y in 0..ny {
        for x in 0..nx {
            let a = y*(nx+1)+x;
            mesh.faces.extend([[a,a+1,a+nx+2],[a,a+nx+2,a+nx+1]]);
        }
    }
    verifier(&mesh).unwrap();
}

#[test]
fn budget_sur_plans_disjoints_a_boites_superposees() {
    let mut mesh = Mesh { vertices:vec![], faces:vec![] };
    for i in 0..1500 {
        let z = i as f64/4096.0;
        mesh.vertices.extend([[0.,0.,z],[1.,0.,1.+z],[0.,1.,1.+z]]);
        mesh.faces.push([3*i,3*i+1,3*i+2]);
    }
    assert!(verifier(&mesh).unwrap_err().contains("coûteux"));
}
