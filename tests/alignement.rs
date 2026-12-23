mod alignement;

use alignement::calculer;
use std::array::from_fn;

const TRI: [[f64;3];3] = [[0.,0.,0.],[2.,0.,0.],[0.,2.,0.]];
const COIN: [f64;3] = [1.,0.,0.];

fn proche(a: &[f64], b: &[f64], tol: f64) {
    assert_eq!(a.len(),b.len());
    for (x,y) in a.iter().zip(b) {
        assert!((x-y).abs()<=tol, "{x} attendu {y}, tolérance {tol}");
    }
}

fn appliquer(m: [f64;12], p: [f64;3]) -> [f64;3] {
    from_fn(|i| m[9+i]+m[3*i]*p[0]+m[3*i+1]*p[1]+m[3*i+2]*p[2])
}

#[test]
fn normales_paralleles_et_antiparalleles() {
    let m = calculer(TRI,TRI,COIN,COIN,0,0,0.,0.).unwrap();
    proche(&m,&[1.,0.,0.,0.,-1.,0.,0.,0.,-1.,0.,0.,0.],1e-14);
    let inverse = [TRI[0],TRI[1],[0.,-2.,0.]];
    let m = calculer(TRI,inverse,COIN,COIN,0,0,0.,0.).unwrap();
    proche(&m,&[1.,0.,0.,0.,1.,0.,0.,0.,1.,0.,0.,0.],1e-14);
}

#[test]
fn torsion_signee_et_tangentes_orientees() {
    for s in [-1.,1.] {
        let m = calculer(TRI,TRI,COIN,COIN,0,0,0.,s*90.).unwrap();
        proche(&m[..9],&[0.,s,0.,s,0.,0.,0.,0.,-1.],1e-14);
    }
    let h = 0.5_f64.sqrt();
    let m = calculer(TRI,TRI,COIN,COIN,2,1,0.,0.).unwrap();
    proche(&appliquer(m,[0.,-1.,0.]),&[-h,h,0.],1e-14);
}

#[test]
fn ancrages_renormalises_et_jeu_signe() {
    let b = TRI.map(|[x,y,z]| [999_990.+x,500.+y,-800.+z]);
    let pa = [0.2,0.3,0.5].map(|p| p*(1.-5e-11));
    let pb = [0.5,0.25,0.25].map(|p| p*(1.+5e-11));
    for jeu in [-8.5,8.5] {
        let m = calculer(TRI,b,pa,pb,1,2,jeu,37.).unwrap();
        proche(&appliquer(m,[0.6,1.,0.]),&[999_990.5,500.5,-800.+jeu],2e-10);
    }
}

#[test]
fn rotation_propre_oblique_et_translation() {
    // Demi-tour autour de (1,1,1), suivi de (7,-2,4).
    let a = [[2.,-1.,3.],[3.,1.,6.],[-1.,3.,7.]];
    let attendu = [-1./3.,2./3.,2./3.,2./3.,-1./3.,2./3.,2./3.,2./3.,-1./3.,7.,-2.,4.];
    let [p,q,r] = a.map(|v| appliquer(attendu,v));
    let b = [p,q,from_fn(|i| 2.*p[i]-r[i])];
    let m = calculer(a,b,COIN,COIN,0,0,0.,0.).unwrap();
    proche(&m,&attendu,5e-14);
    let m = calculer(a,b,COIN,COIN,1,2,3.,43.25).unwrap();
    for i in 0..3 {
        for j in 0..3 {
            let produit = (0..3).map(|k| m[3*i+k]*m[3*j+k]).sum::<f64>();
            proche(&[produit],&[(i==j) as u8 as f64],2e-14);
        }
    }
    let det = m[0]*(m[4]*m[8]-m[5]*m[7])-m[1]*(m[3]*m[8]-m[5]*m[6])+m[2]*(m[3]*m[7]-m[4]*m[6]);
    proche(&[det],&[1.],2e-14);
}

#[test]
fn bornes_inclusives_et_non_finis() {
    let b = [[1e6,-1e6,0.],[1e6-2.,-1e6,0.],[1e6,-1e6+2.,0.]];
    for s in [-1.,1.] {
        let m = calculer(TRI,b,COIN,COIN,0,0,s*1e6,s*36000.).unwrap();
        proche(&m[9..],&[1e6,-1e6,-s*1e6],0.);
    }
    for (jeu,torsion) in [(1e6+0.1,0.),(0.,-36000.1),(f64::NAN,0.),(0.,f64::INFINITY)] {
        assert!(calculer(TRI,TRI,COIN,COIN,0,0,jeu,torsion).is_err());
    }
    for x in [1e6+0.1,f64::INFINITY,f64::NAN] {
        let mut b = TRI;
        b[1][2] = x;
        assert!(calculer(TRI,b,COIN,COIN,0,0,0.,0.).is_err());
    }
    for p in [[0.,0.,0.],[0.5,0.5,2e-10],[-0.1,0.6,0.5],[1.+1e-12,0.,0.],[0.,f64::NAN,0.]] {
        assert!(calculer(TRI,TRI,p,COIN,0,0,0.,0.).is_err());
        assert!(calculer(TRI,TRI,COIN,p,0,0,0.,0.).is_err());
    }
    for (ia,ib) in [(3,0),(0,usize::MAX)] {
        assert!(calculer(TRI,TRI,COIN,COIN,ia,ib,0.,0.).is_err());
    }
}

#[test]
fn triangles_degeneres_et_echelle() {
    for a in [[[0.;3];3],[TRI[0],TRI[1],TRI[0]],[TRI[0],TRI[1],[3.,0.,0.]]] {
        for i in 0..3 {
            assert!(calculer(a,TRI,COIN,COIN,i,0,0.,0.).is_err());
            assert!(calculer(TRI,a,COIN,COIN,0,i,0.,0.).is_err());
        }
    }
    let petit = TRI.map(|v| v.map(|x| x*1e-310));
    let m = calculer(petit,TRI,COIN,COIN,0,0,0.,0.).unwrap();
    proche(&m[..9],&[1.,0.,0.,0.,-1.,0.,0.,0.,-1.],1e-14);
}
