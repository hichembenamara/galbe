#![allow(dead_code)]
mod champs;
mod courbure;
mod croisements;
mod maillage;
mod mesh;
mod proximite;

use champs::calculer;
use mesh::Mesh;

fn triangle() -> Mesh {
    Mesh { vertices: vec![[0.,0.,0.],[1.,0.,0.],[0.,1.,0.]], faces: vec![[0,1,2]] }
}

fn tetra() -> Mesh {
    Mesh { vertices: vec![[0.,0.,0.],[3.,0.,0.],[0.,3.,0.],[0.,0.,3.]],
        faces: vec![[0,2,1],[0,1,3],[0,3,2],[1,2,3]] }
}

fn pli() -> Mesh {
    Mesh { vertices: vec![[0.,0.,0.],[1.,0.,0.],[0.,3.,0.],[0.,0.,4.]],
        faces: vec![[0,1,2],[1,0,3]] }
}

fn param(mode: u8) -> [f64;12] {
    [mode.into(),0.,0.,0.,0.,0.,1.,0.,1.,0.,1.,0.]
}

fn proche(x: f64, y: f64) { assert!((x-y).abs()<2e-14, "{x} ≠ {y}"); }

#[test]
fn distance_projection_et_normales() {
    let (_,v) = calculer(triangle(),None,param(0),&[],&[]).unwrap();
    assert_eq!(v,[0.,1.,1.]);
    let mut p = param(1);
    p[1]=0.25;
    p[4]=f64::from_bits(1);
    p[6]=0.;
    let (_,v) = calculer(triangle(),None,p,&[],&[]).unwrap();
    assert_eq!(v,[0.,0.75,0.]);
    let mut p = param(2);
    p[5]=20.;
    p[6]=0.;
    p[11]=0.25;
    let (m,v) = calculer(pli(),None,p,&[],&[]).unwrap();
    assert_eq!(m.faces,pli().faces);
    for (x,y) in v.iter().zip([0.8,0.8,0.,1.]) { proche(*x,y); }
    proche(m.vertices[0][1],0.8*0.8*0.25);
    proche(m.vertices[0][2],0.8*0.6*0.25);
    proche(m.vertices[3][1],0.25);
}

#[test]
fn profils_masque_inversion_et_extrema() {
    let mut p = param(4);
    p[7]=1.;
    p[8]=-1.;
    p[9]=1.;
    p[11]=-2.;
    let (m,v) = calculer(triangle(),None,p,&[3.,0.5,-3.],&[1.,0.5,0.25]).unwrap();
    assert_eq!(v,[0.,0.078125,0.25]);
    assert_eq!(m.vertices,[[0.,0.,0.],[1.,0.,-0.15625],[0.,1.,-0.5]]);
    let mut onde = param(4);
    onde[9]=2.;
    for cycles in 1..=128 {
        onde[10]=cycles as f64;
        for i in 0..=2*cycles {
            let t = f64::from(i)/(2.*onde[10]);
            let (_,v) = calculer(triangle(),None,onde,&[t,t,t],&[]).unwrap();
            assert_eq!(v,[f64::from(i%2);3]);
        }
    }
    onde[10]=2.;
    let (_,v) = calculer(triangle(),None,onde,&[0.125,0.375,0.625],&[1.,0.25,0.]).unwrap();
    for (x,y) in v.into_iter().zip([0.5,0.125,0.]) { proche(x,y); }
}

#[test]
fn distance_triangle_ouvert_et_interieur_signe() {
    let reference = triangle();
    let mut a = triangle();
    a.vertices = vec![[0.25,0.25,0.5],[1.,1.,0.],[0.,0.,0.]];
    let (_,v) = calculer(a,Some(&reference),param(3),&[],&[]).unwrap();
    proche(v[0],0.5);
    proche(v[1],0.5_f64.sqrt());
    assert_eq!(v[2],0.);
    let mut a = triangle();
    a.vertices = vec![[0.25,0.25,0.25],[0.,0.5,0.5],[-0.5,0.25,0.25]];
    let mut p = param(5);
    p[7]=-1.;
    let (_,v) = calculer(a,Some(&tetra()),p,&[],&[]).unwrap();
    assert_eq!(v,[0.375,0.5,0.75]);
    assert!(calculer(triangle(),Some(&reference),p,&[],&[]).is_err());
    let mut b = tetra();
    b.vertices.extend(tetra().vertices);
    b.faces.extend(tetra().faces.iter().map(|f| f.map(|i| i+4)));
    assert!(calculer(triangle(),Some(&b),p,&[],&[]).is_err());
}

#[test]
fn aplatissement_retournement_et_collision() {
    let mut p = param(4);
    for amplitude in [3.75,5.] {
        p[11]=amplitude;
        let msg = calculer(pli(),None,p,&[1.,1.,0.6,0.],&[]).err().unwrap();
        assert!(msg.contains("aplati ou retourné"), "{msg}");
    }
    let mut a = triangle();
    a.vertices.extend(triangle().vertices.iter().map(|&[x,y,_]| [x,y,1.]));
    a.faces.push([3,4,5]);
    p[11]=1.;
    let msg = calculer(a,None,p,&[1.,1.,1.,0.,0.,0.],&[]).err().unwrap();
    assert!(msg.contains("auto-intersection"), "{msg}");
}

#[test]
fn relief_signe_et_masque() {
    let mut p = param(6);
    p[1]=0.5;
    p[11]=4.;
    let (a,v)=calculer(triangle(),None,p,&[0.,0.5,1.],&[0.5,0.3,1.]).unwrap();
    assert_eq!(a.vertices,[[0.,0.,-1.],[1.,0.,0.],[0.,1.,2.]]);
    assert_eq!(v,[0.,0.15,1.]);
    p[11]=-4.;
    let (a,_)=calculer(triangle(),None,p,&[0.,0.5,1.],&[0.,1.,1.]).unwrap();
    assert_eq!(a.vertices[0][2],0.);
    assert_eq!(a.vertices[2][2],-2.);
    assert!(calculer(triangle(),None,p,&[],&[]).is_err());
    for x in [-0.01,1.01,f64::NAN] {
        assert!(calculer(triangle(),None,p,&[0.,x,1.],&[]).is_err());
        let mut q=p;
        q[1]=x;
        assert!(calculer(triangle(),None,q,&[0.,0.5,1.],&[]).is_err());
    }
}

#[test]
fn entrees_invalides_et_parametres_inutilises() {
    assert_eq!(calculer(triangle(),None,param(7),&[],&[]).unwrap().1,vec![0.;3]);
    assert!(calculer(triangle(),None,param(7),&[1.;3],&[]).is_err());
    for (i,x) in [(0,8.),(0,1.5),(1,1e7),(5,f64::INFINITY),(7,1e10),
                  (7,1.),(9,0.5),(9,3.),(10,0.),(10,1.5),(10,129.),(11,1e7)] {
        let mut p = param(0);
        p[i]=x;
        assert!(calculer(triangle(),None,p,&[],&[]).is_err(), "{i}: {x}");
    }
    let mut p = param(1);
    p[6]=0.;
    assert!(calculer(triangle(),None,p,&[],&[]).is_err());
    let mut p = param(4);
    p[1]=f64::MAX;
    p[6]=f64::MAX;
    assert!(calculer(triangle(),None,p,&[0.,0.,0.],&[]).is_ok());
    assert!(calculer(triangle(),None,p,&[1.,2.],&[]).is_err());
    for x in [f64::NAN,-1.1e9] {
        assert!(calculer(triangle(),None,p,&[1.,2.,x],&[]).is_err());
    }
    for mask in [&[0.5][..],&[0.,1.,1.1],&[0.,f64::NAN,0.]] {
        assert!(calculer(triangle(),None,p,&[0.,0.,0.],mask).is_err());
    }
    assert!(calculer(triangle(),None,param(0),&[1.;3],&[]).is_err());
    assert!(calculer(triangle(),None,param(3),&[],&[]).is_err());
    assert!(calculer(triangle(),Some(&triangle()),param(0),&[],&[]).is_err());
    let mut m = triangle();
    m.faces[0][0]=usize::MAX;
    assert!(calculer(m,None,param(0),&[],&[]).is_err());
    let mut m = triangle();
    m.vertices[0][1]=f64::NAN;
    assert!(calculer(triangle(),Some(&m),param(3),&[],&[]).is_err());
    let mut m = triangle();
    for v in &mut m.vertices { v[2]=1e6; }
    let mut p = param(4);
    p[11]=1.;
    assert!(calculer(m,None,p,&[1.;3],&[]).is_err());
}
