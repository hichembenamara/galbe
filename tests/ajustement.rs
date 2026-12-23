#![allow(dead_code)]
mod ajustement;
mod cercle;
mod plan;
mod glisser;
mod maillage;
mod mesh;
mod croisements;
mod proximite;

use ajustement::calculer;
use mesh::Mesh;

fn plaque() -> Mesh {
    Mesh { vertices:vec![[-1.,-1.,0.],[1.,-1.,0.],[1.,1.,0.],[-1.,1.,0.]], faces:vec![[0,1,2],[0,2,3]] }
}

const PLAN:[f64;11]=[1.,0.,0.,1.,0.,0.,1.,1.,0.,0.,1.];
const QUATRE:[f64;4]=[0.,1.,2.,3.];

#[test]
fn partiel_puis_idempotent() {
    let mut opt=PLAN;
    opt[0]=0.5;
    let (a,r)=calculer(plaque(),false,&QUATRE[1..],opt).unwrap();
    assert_eq!(a.vertices[0],plaque().vertices[0]);
    assert_eq!(r[7..],[1.,0.5,0.,0.,0.5]);
    let (b,_)=calculer(a,false,&QUATRE,PLAN).unwrap();
    let (c,r)=calculer(b,false,&QUATRE,PLAN).unwrap();
    assert_eq!(r[11],0.);
    assert_eq!(c.faces,plaque().faces);
    for p in c.vertices {assert_eq!(p[2],1.);}
}

#[test]
fn cycle_desordonne() {
    let mut opt=PLAN;
    opt[1]=3.;
    opt[2]=1.;
    let (a,r)=calculer(plaque(),true,&[0.,3.,1.,2.,2.,3.,0.,1.],opt).unwrap();
    assert_eq!(r[6],3.);
    assert!(r[10]<1e-12);
    for [x,y,z] in a.vertices {
        assert!((x*x+y*y-9.).abs()<1e-12);
        assert_eq!(z,1.);
    }
}

#[test]
fn selections_et_parametres_invalides() {
    for s in [&[][..],&[0.,1.,1.],&[-1.,1.,2.],&[0.,1.,f64::NAN],&[0.5,1.,2.],&[0.,1.,4.]] {
        assert!(calculer(plaque(),false,s,PLAN).is_err());
    }
    for (i,v) in [(0,0.),(0,1.1),(1,-1.),(1,1e7),(2,0.5),(7,2.),(9,f64::INFINITY)] {
        let mut opt=PLAN;
        opt[i]=v;
        assert!(calculer(plaque(),true,&[0.,1.,1.,2.,2.,3.,3.,0.],opt).is_err());
    }
}

#[test]
fn aplatir_un_triangle_ou_croiser_une_paroi_est_interdit() {
    let mut opt=PLAN;
    opt[8]=1.;
    opt[10]=0.;
    assert!(calculer(plaque(),false,&QUATRE,opt).is_err());
    let mut a=plaque();
    a.vertices.extend([[0.,0.,0.5],[0.,0.,1.5],[0.8,0.,1.5]]);
    a.faces.push([4,5,6]);
    assert!(calculer(a,false,&QUATRE,PLAN).err().unwrap().contains("intersection"));
}
