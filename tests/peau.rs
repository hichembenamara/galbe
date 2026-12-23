mod peau;
use peau::{deformer,enveloppes};

const OS: [f64;7] = [0.,0.,0.,2.,0.,0.,1.];
const ID: [f64;12] = [1.,0.,0.,0.,0.,1.,0.,0.,0.,0.,1.,0.];

#[test]
fn distance_au_segment_et_exposant() {
    let second = [0.,2.,0.,2.,2.,0.,1.];
    for exp in [1.,4.,16.] {
        let (ids,poids) = enveloppes(&[[1.,0.,0.],[3.,0.,0.]], &[OS,second],exp).unwrap();
        assert_eq!(ids,[[0,1,0,0];2]);
        for (w,rapport) in poids.iter().zip([3.,(1.+5f64.sqrt())/2.]) {
            assert!((f64::from(w[0])-1./(1.+rapport.powf(-exp))).abs()<1e-7);
        }
    }
}

#[test]
fn egalites_et_extremes() {
    let pos = [[1e6,-1e6,1e6]];
    let mut os = [OS;64];
    for o in &mut os { o[3]=f64::from_bits(1); o[6]=f64::from_bits(1); }
    let a = enveloppes(&pos,&os,16.).unwrap();
    assert_eq!(a,(vec![[0,1,2,3]],vec![[0.25;4]]));
    assert_eq!(a,enveloppes(&pos,&os,16.).unwrap());
    os[63][6]=1.;
    assert_eq!(enveloppes(&pos,&os,16.).unwrap(),(vec![[63,0,0,0]],vec![[1.,0.,0.,0.]]));
}

#[test]
fn melange_affine_et_repos_exact() {
    let pos = [[11.,2.,3.]];
    let indices = [[0,1,0,0]];
    let poids = [[0.25,0.750001,0.,0.]];
    assert_eq!(deformer(&pos,&indices,&poids,&[ID,ID]).unwrap(),pos);
    let affine = [0.,-1.,0.,5.,1.,0.,0.,-2.,0.,0.,2.,4.];
    let p = deformer(&pos,&indices,&[[0.25,0.75,0.,0.]],&[ID,affine]).unwrap();
    assert_eq!(p,[[5.,7.25,8.25]]);
}

#[test]
fn entrees_refusees() {
    let pos = [[0.;3]];
    for exp in [0.,17.,f64::NAN] { assert!(enveloppes(&pos,&[OS],exp).is_err()); }
    for (k,v) in [(0,1e7),(3,0.),(4,f64::NAN),(6,0.),(6,f64::INFINITY)] {
        let mut o=OS; o[k]=v;
        assert!(enveloppes(&pos,&[o],1.).is_err());
    }
    assert!(enveloppes(&pos,&[],1.).is_err());
    assert!(enveloppes(&pos,&[OS;65],1.).is_err());
    assert!(enveloppes(&[],&[OS],1.).is_err());
    assert!(enveloppes(&vec![[0.;3];300001],&[OS],1.).is_err());
    assert!(enveloppes(&[[f64::NAN;3]],&[OS],1.).is_err());
    for (ids,ws) in [([0;4],[0.2;4]),([0;4],[0.5,0.5,0.,0.]),([0;4],[f32::NAN,0.,0.,0.]),
        ([255,0,0,0],[1.,0.,0.,0.]),([0,1,0,0],[1.,0.,0.,0.]),([0;4],[-1.,2.,0.,0.])] {
        assert!(deformer(&pos,&[ids],&[ws],&[ID]).is_err());
    }
    assert!(deformer(&pos,&[],&[],&[ID]).is_err());
    assert!(deformer(&pos,&[[0;4]],&[[1.,0.,0.,0.]],&[[f64::NAN;12]]).is_err());
}

#[test]
fn formes_relatives_et_compensation() {
    let base = vec![[1e6,0.,0.],[1.,2.,3.],[4.,5.,6.]];
    let mut m = peau::MelangeFormes::default();
    m.points = base.clone();
    m.ajouter(&[1,0],&[[2.,4.,6.],[4.,0.,0.]],0.5).unwrap();
    m.ajouter(&[0,1],&[[-2.,0.,0.],[1.,-2.,3.]],1.).unwrap();
    assert_eq!(m.resultat().unwrap(),[[1e6,0.,0.],[3.,2.,9.],[4.,5.,6.]]);
    assert_eq!(base[1],[1.,2.,3.]);
    let mut m = peau::MelangeFormes::default();
    m.points = vec![[999999.;3]];
    for _ in 0..8 { m.ajouter(&[0],&[[2e-11;3]],1.).unwrap(); }
    assert_eq!(m.resultat().unwrap(),[[999999.+8.*2e-11;3]]);
}

#[test]
fn erreurs_de_formes_y_compris_a_poids_nul() {
    let mut m = peau::MelangeFormes::default();
    m.points = vec![[0.;3];2];
    let d = [1.;3];
    for (ids,delta,w) in [(vec![],vec![],1.),(vec![0,0],vec![d,d],1.),
        (vec![0,2],vec![d,d],1.),(vec![0],vec![],1.),(vec![0],vec![d],f64::NAN),
        (vec![0],vec![[f64::NAN;3]],0.),(vec![0],vec![[1e6+1.;3]],0.)] {
        assert!(m.ajouter(&ids,&delta,w).is_err());
        assert_eq!(m.points,[[0.;3];2]);
    }
    for _ in 0..8 { m.ajouter(&[0],&[d],0.).unwrap(); }
    assert!(m.ajouter(&[0],&[d],0.).is_err());
    assert_eq!(m.resultat().unwrap(),[[0.;3];2]);
}
