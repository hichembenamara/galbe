#![allow(dead_code)]
mod mesh;
mod maillage;
mod croisements;
mod proximite;
mod contacts;

use mesh::Mesh;
use contacts::mesurer;

fn cube(lo:[f64;3], size:f64) -> Mesh {
    let vertices = (0..8).map(|i| std::array::from_fn(|k| lo[k]+size*((i>>k)&1) as f64)).collect();
    let mut faces=Vec::new();
    for [a,b,c,d] in [[0,2,3,1],[4,5,7,6],[0,1,5,4],[2,6,7,3],[0,4,6,2],[1,3,7,5]] {
        faces.extend([[a,b,c],[a,c,d]]);
    }
    Mesh {vertices,faces}
}

fn add(a:&mut Mesh,b:Mesh) {
    let base=a.vertices.len();
    a.vertices.extend(b.vertices);
    a.faces.extend(b.faces.into_iter().map(|f| f.map(|i| base+i)));
}

fn triangle(v:[[f64;3];3])->Mesh { Mesh {vertices:v.into(),faces:vec![[0,1,2]]} }

fn check(a:&Mesh,b:&Mesh,marge:f64,closed:bool,status:u8,dist:f64)->[f64;8] {
    let r=mesurer(a,b,marge,closed).unwrap();
    let s=mesurer(b,a,marge,closed).unwrap();
    assert_eq!(r[1],status as f64,"{r:?}");
    assert_eq!(s[1],r[1],"{s:?}");
    assert!((r[0]-dist).abs()<1e-12 && (s[0]-dist).abs()<1e-12,"{r:?}, {s:?}");
    assert_eq!([r[4],r[5],r[6],r[7]],[s[4],s[5],s[7],s[6]]);
    assert!((r[2] as usize)<a.faces.len() && (r[3] as usize)<b.faces.len());
    if !closed {assert_eq!([r[6],r[7]],[0.;2]);}
    r
}

#[test]
fn solides_distants_jointifs_recouvrants() {
    let a=cube([0.;3],2.);
    let b=cube([2.5,0.,0.],2.);
    assert_eq!(check(&a,&b,0.,true,0,0.5)[4],0.);
    assert_eq!(check(&a,&b,0.5,true,1,0.5)[4],0.);
    for pos in [[2.,0.,0.],[2.,0.5,0.5],[2.,2.,0.],[2.,2.,2.]] {
        let r=check(&a,&cube(pos,2.),0.,true,1,0.);
        assert!(r[4]>0.);
        assert_eq!([r[5],r[6],r[7]],[0.;3]);
    }
    for pos in [[1.,0.,0.],[1.,0.5,0.5],[0.;3]] {
        let r=check(&a,&cube(pos,2.),0.,true,2,0.);
        assert!(r[5]>0.);
    }
}

#[test]
fn inclusion_stricte_composantes_et_cavite() {
    let b=cube([0.;3],8.);
    let mut a=cube([12.;3],1.);
    add(&mut a,cube([2.;3],1.));
    let r=check(&a,&b,4.,true,3,2.);
    assert_eq!([r[4],r[5],r[6],r[7]],[0.,0.,8.,0.]);
    let mut cavity=cube([1.;3],6.);
    for f in &mut cavity.faces {f.swap(1,2);}
    let mut shell=b;
    add(&mut shell,cavity);
    check(&a,&shell,0.,true,0,1.);
    check(&cube([0.25;3],0.5),&shell,0.,true,3,0.25);
}

#[test]
fn minimum_interieur_arete_arete_et_point_face() {
    let a=triangle([[-2.,0.,0.],[2.,0.,0.],[0.,-1.,-1.]]);
    let b=triangle([[0.,-2.,1.],[0.,2.,1.],[1.,0.,2.]]);
    check(&a,&b,0.,false,0,1.);
    let a=triangle([[0.,0.,0.],[4.,0.,0.],[0.,4.,0.]]);
    let b=triangle([[1.,1.,1.],[1.,2.,3.],[2.,1.,3.]]);
    check(&a,&b,1.,false,1,1.);
}

#[test]
fn contact_exact_et_croisement_sur_triangles_ouverts() {
    let a=triangle([[0.,0.,0.],[4.,0.,0.],[0.,4.,0.]]);
    for b in [
        [[1.,1.,0.],[2.,1.,0.],[1.,2.,0.]],
        [[1.,1.,0.],[2.,1.,1.],[1.,2.,1.]],
        [[4.,0.,0.],[5.,0.,0.],[4.,1.,0.]],
        // Both planes cut both triangles, but their sections meet only at a vertex.
        [[2.,2.,0.],[4.,2.,1.],[4.,2.,-1.]],
    ] {
        let r=check(&a,&triangle(b),0.,false,1,0.);
        assert_eq!([r[4],r[5]],[1.,0.]);
    }
    for b in [
        [[1.,1.,-1.],[1.,1.,1.],[3.,1.,1.]],
        // Identical nondegenerate intervals on the line where the planes meet.
        [[0.,1.,0.],[3.,1.,1.],[3.,1.,-1.]],
    ] {
        let r=check(&a,&triangle(b),0.,false,2,0.);
        assert_eq!([r[4],r[5]],[0.,1.]);
    }
}

#[test]
fn maillages_et_marges_invalides_refuses() {
    let mut a=cube([0.;3],1.);
    let b=triangle([[0.,0.,0.],[1.,0.,0.],[0.,1.,0.]]);
    assert!(mesurer(&a,&b,0.,true).is_err());
    for x in [f64::NAN,-1.,f64::INFINITY] { assert!(mesurer(&b,&b,x,false).is_err()); }
    for f in &mut a.faces {f.swap(0,1);}
    assert!(mesurer(&a,&a,0.,true).is_err());
    a.faces[0][0]=200;
    assert!(mesurer(&a,&b,0.,false).is_err());
    assert!(mesurer(&triangle([[1.;3];3]),&b,0.,false).is_err());
    assert!(mesurer(&triangle([[1.;3],[0.;3],[f64::NAN;3]]),&b,0.,false).is_err());
}

#[test]
fn tetraedre_tangent_par_un_sommet_interieur() {
    let a=Mesh {
        vertices:vec![[0.,1.,1.],[1.,0.5,0.5],[1.,1.5,0.5],[1.,1.,1.5]],
        faces:vec![[0,2,1],[0,1,3],[0,3,2],[1,2,3]]
    };
    let r=check(&a,&cube([0.;3],2.),0.,true,3,0.);
    assert_eq!(r[6],3.);
    assert!(r[4]>0.);
}

#[test]
fn croisement_sur_une_ou_deux_aretes_de_triangulation() {
    let sheet=|vertical:bool| {
        let coords = [[-1.,0.,0.],[1.,0.,0.],[0.,-1.,0.],[0.,1.,0.]];
        Mesh{vertices: coords.map(|[x,y,z]| if vertical {[x,z,y]} else {[x,y,z]}).into(),
             faces:vec![[0,2,1],[0,1,3]]}
    };
    let a=sheet(false);
    let b=triangle([[-2.,0.,-1.],[-2.,0.,1.],[2.,0.,0.]]);
    check(&a,&b,0.,false,2,0.);
    check(&a,&sheet(true),0.,false,2,0.);
}

#[test]
fn plafonds_cumules() {
    let a=triangle([[0.,0.,0.],[1.,0.,0.],[0.,1.,0.]]);
    assert!(mesurer(&a,&a,1000.0001,false).is_err());
    let b=Mesh{vertices:vec![[0.;3];299_998],faces:vec![]};
    assert!(mesurer(&a,&b,0.,false).unwrap_err().contains("cumulé"));
    let b=Mesh{vertices:vec![],faces:vec![[0;3];200_000]};
    assert!(mesurer(&a,&b,0.,false).unwrap_err().contains("cumulé"));
}

#[test]
fn distance_oblique_a_un_ulp() {
    let a=triangle([[0.,0.,0.],[1.,0.,1.],[0.,1.,1.]]);
    let z=0.25_f64.next_up();
    let b=triangle([[0.125,0.125,z],[0.25,0.125,1.],[0.125,0.25,1.]]);
    let expected=(z-0.25)/3.0_f64.sqrt();
    for (p,q) in [(&a,&b),(&b,&a)] {
        let r=mesurer(p,q,0.,false).unwrap();
        assert_eq!(r[1],0.);
        assert!((r[0]/expected-1.).abs()<1e-12,"{r:?}, {expected}");
    }
}
