#![allow(dead_code)]
mod maillage;
mod mesh;
mod plan;
mod proximite;

use maillage::{dot, sub, Point};
use plan::{projeter, repere};
use std::array::from_fn;

fn proche(a: Point, b: Point, tol: f64) {
    for k in 0..3 { assert!((a[k]-b[k]).abs() <= tol, "{a:?} attendu {b:?}"); }
}

#[test]
fn oblique_bruite_moindres_carres_et_projection() {
    // Directions orthogonales, bruit équilibré en miroir autour du plan.
    let u = [3.,4.,0.];
    let v = [-4.,3.,5.];
    let w = [4.,-3.,5.];
    let centre = [17.,-11.,39.];
    let mut points = Vec::new();
    for x in [-2.,2.] { for y in [-3.,3.] { for z in [-0.125,0.125] {
        points.push(from_fn(|k| centre[k]+x*u[k]+y*v[k]+z*w[k]));
    } } }
    let (c,n) = repere(&points,None,None).unwrap();
    proche(c,centre,0.);
    proche(n,w.map(|x| x/50_f64.sqrt()),1e-14);
    for p in &points {
        let q = projeter(*p,c,n);
        assert!(dot(sub(q,c),n).abs()<2e-14);
        assert!((dot(sub(*p,q),n).abs()-0.125*50_f64.sqrt()).abs()<2e-14);
        proche(projeter(q,c,n),q,2e-14);
    }
    points.reverse();
    proche(repere(&points,None,None).unwrap().1,n,1e-14);
}

#[test]
fn normale_stable_aux_egalites_et_aux_translations() {
    let n = 1./3_f64.sqrt();
    for base in [0.,1e15] {
        let points = [[0.,0.,0.],[1.,1.,0.],[0.,1.,1.]]
            .map(|p| p.map(|x| x+base));
        for ordre in [[0,1,2],[2,1,0],[1,2,0]] {
            let (c,normale) = repere(&ordre.map(|i| points[i]),None,None).unwrap();
            proche(normale,[n,-n,n],1e-14);
            proche(c,[base+1./3.,base+2./3.,base+1./3.],1e-15);
        }
    }
}

#[test]
fn centre_impose_et_signe_de_la_normale() {
    let carre = [[-1.,-2.,0.],[-1.,2.,0.],[1.,-2.,0.],[1.,2.,0.]];
    let c = [0.,0.,3.];
    let (pivot,n) = repere(&carre,Some(c),None).unwrap();
    proche(pivot,c,0.);
    proche(n,[1.,0.,0.],0.);
    for z in [-f64::MAX,-f64::from_bits(1)] {
        let (pivot,n) = repere(&carre,Some(c),Some([0.,0.,z])).unwrap();
        proche(n,[0.,0.,-1.],0.);
        proche(projeter(carre[0],pivot,n),[-1.,-2.,3.],0.);
    }
    assert!(repere(&[[2.;3];3],None,Some([0.,0.,1.])).is_ok());
}

#[test]
fn refus_et_limites() {
    let tri = [[0.;3],[1.,0.,0.],[0.,1.,0.]];
    for v in [f64::NAN,f64::INFINITY] {
        let p = [v,0.,0.];
        assert!(repere(&[tri[0],tri[1],p],None,None).is_err());
        assert!(repere(&tri,Some(p),None).is_err());
        assert!(repere(&tri,None,Some(p)).is_err());
    }
    assert!(repere(&tri,None,Some([0.;3])).is_err());
    assert!(repere(&tri[..2],None,None).is_err());
    let iso = [[1.,1.,1.],[1.,-1.,-1.],[-1.,1.,-1.],[-1.,-1.,1.]];
    assert!(repere(&iso,None,None).is_err());
    let ligne = [[1.,0.,1.],[2.,1.,3.],[3.,2.,5.]];
    for c in [None,Some([4.,0.,0.])] { assert!(repere(&ligne,c,None).is_err()); }
    assert!(repere(&[[1.;3];3],None,None).is_err());
    for r in [1e-310,1e-100,1e100,1e300] {
        let pts = tri.map(|p| p.map(|x| x*r));
        proche(repere(&pts,None,None).unwrap().1,[0.,0.,1.],1e-14);
        let presque = [[0.;3],[r,0.,0.],[0.5*r,1e-9*r,0.]];
        assert!(repere(&presque,None,None).is_err());
    }
    let mut pts: Vec<_> = (0..300000).map(|i| tri[i%3]).collect();
    proche(repere(&pts,None,None).unwrap().1,[0.,0.,1.],1e-14);
    pts.push(tri[0]);
    assert!(repere(&pts,None,None).is_err());
}
