#![allow(dead_code)]
mod cercle;
mod maillage;
mod mesh;
mod proximite;

use cercle::{ordonner,positions};
use mesh::Mesh;
use std::f64::consts::TAU;

#[test]
fn ordre_deterministe_et_topologies_invalides() {
    let m = Mesh { vertices:vec![[0.;3];7], faces:vec![[0,1,2],[0,2,3],[4,5,6]] };
    let aretes = [2,1,0,3,2,3,0,1];
    for decalage in [0,2,4,6] {
        let mut a = aretes;
        a.rotate_left(decalage);
        a.reverse();
        assert_eq!(ordonner(&m,&a).unwrap(),[0,1,2,3]);
    }
    for a in [&[0,1,1,2,2][..], &[0,1,1,2,2,3], &[0,1,1,2,1,0],
              &[0,1,1,3,3,0], &[0,1,1,0,0,0], &[0,1,1,7,7,0],
              &[0,1,1,2,2,0,0,3], &[0,1,1,2,2,0,4,5,5,6,6,4]] {
        assert!(ordonner(&m,a).is_err(),"{a:?}");
    }
}

#[test]
fn plan_oblique_angles_et_rayons() {
    let centre = [4.,-1.,2.];
    let normale = [0.6,0.,0.8];
    let p = |a:f64,r:f64,h:f64| {
        let (s,c) = a.sin_cos();
        [centre[0]+0.8*r*c+0.6*h,centre[1]+r*s,centre[2]-0.6*r*c+0.8*h]
    };
    for signe in [1.,-1.] {
        let angles = [0.2,1.3,3.8,5.3].map(|a| a*signe);
        let points: Vec<_> = angles.iter().enumerate().map(|(i,&a)| p(a,i as f64+1.,i as f64-1.5)).collect();
        for (regulier,impose) in [(false,None),(true,Some(3.75))] {
            let (q,r) = positions(&points,centre,normale,impose,regulier).unwrap();
            assert!((r-impose.unwrap_or(2.5)).abs()<1e-12);
            for (i,pt) in q.iter().enumerate() {
                let attendu = p(if regulier { angles[0]+signe*TAU*i as f64/4. } else { angles[i] },r,0.);
                assert!(pt.iter().zip(attendu).all(|(x,y)| (x-y).abs()<1e-12));
            }
        }
    }
}

#[test]
fn projections_degenerees_et_limites() {
    let plan = [0.,0.,1.];
    let centre = [0.;3];
    let points = (0..5).map(|i| { let (s,c)=(i as f64*TAU/5.).sin_cos(); [c,s,0.] }).collect::<Vec<_>>();
    for regulier in [true,false] {
        let calcul = |p:&[[f64;3]]| positions(p,centre,plan,None,regulier);
        assert!(calcul(&[points[0],points[2],points[4],points[1],points[3]]).is_err());
        assert!(calcul(&[points[0],points[2],points[1],points[3],points[4]]).is_err());
        for v in [centre,[0.,0.,3.],points[1],[-points[1][0],-points[1][1],0.],[f64::NAN;3],[f64::INFINITY;3]] {
            let mut p = points.clone();
            p[0] = v;
            assert!(calcul(&p).is_err());
        }
        assert!(calcul(&points[..2]).is_err());
        for n in [centre,[1.,1.,0.],[f64::NAN;3]] {
            assert!(positions(&points,centre,n,None,regulier).is_err());
        }
        for r in [0.,-1.,f64::INFINITY,f64::NAN,f64::from_bits(1)] {
            assert!(positions(&points,centre,plan,Some(r),regulier).is_err());
        }
        assert!(positions(&points,[f64::NAN;3],plan,None,regulier).is_err());
        let grands = points.iter().map(|p| [p[0]+10.,p[1]+10.,0.]).collect::<Vec<_>>();
        assert!(positions(&grands,[10.,10.,0.],plan,Some(1e-20),regulier).is_err());
    }
    assert!(positions(&vec![centre;300001],centre,plan,None,true).is_err());
}
