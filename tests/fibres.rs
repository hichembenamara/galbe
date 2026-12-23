#![allow(dead_code)]
mod fibres;
mod maillage;
mod mesh;
mod proximite;

use fibres::generer;
use maillage::{dot, sub, verifier};

const DROIT: [f64;9] = [4.,0.4,0.2,0.,0.,0.,0.,8.,6.];
const RACINE: [f64;17] = [0.,0.25,0.5,0.25,1.,2.,3.,0.,0.,1.,1.,0.,0.,1.,0.25,0.75,0.];

fn centre(anneau: &[[f64;3]]) -> [f64;3] {
    std::array::from_fn(|k| anneau.iter().map(|p| p[k]).sum::<f64>()/anneau.len() as f64)
}

fn proche(x: f64, y: f64) { assert!((x-y).abs()<1e-10,"{x} ≠ {y}"); }

#[test]
fn tronc_ferme_mesure_et_multiracine() {
    let mut r = RACINE;
    r[4] = -12.;
    r[16] = 155.; // Des candidats ont été éliminés par la densité.
    let m = generer(&[RACINE,r].concat(),DROIT).unwrap();
    assert_eq!((m.vertices.len(),m.faces.len()),(108,208));
    verifier(&m,true).unwrap();
    for (fibre,origine_x) in m.vertices.chunks_exact(54).zip([1.,-12.]) {
        for (i,anneau) in fibre.chunks_exact(6).enumerate() {
            let u = i as f64/8.;
            let c = centre(anneau);
            proche(c[0],origine_x);
            proche(c[1],2.);
            proche(c[2],3.+4.*u);
            for &v in anneau {
                proche(v[2],c[2]);
                let d = sub(v,c);
                proche(dot(d,d).sqrt(),0.4*(1.-0.8*u));
            }
        }
    }
}

#[test]
fn peignage_gravite_aleas_et_ancrage() {
    let mut r = RACINE;
    r[7..13].copy_from_slice(&[0.,1.,0.,1.,0.,0.]);
    let p = [4.,0.4,0.2,1.2,1.0,0.8,0.5,8.,6.];
    let m = generer(&r,p).unwrap();
    verifier(&m,true).unwrap();
    let centre_fin = |v: &[[f64;3]]| centre(&v[v.len()-6..]);
    let bout = centre_fin(&m.vertices);
    let base = centre(&m.vertices[..6]);
    for k in 0..3 { proche(base[k],r[4+k]); }
    assert!(m.vertices[..6].iter().all(|v| v[1]==2.));
    assert!(bout[0]>base[0] && bout[1]>base[1] && bout[2]<base[2]);
    assert_eq!(m.vertices,generer(&r,p).unwrap().vertices);
    r[14] = 0.8;
    let longue = generer(&r,p).unwrap();
    assert!(centre_fin(&longue.vertices)[1]>bout[1]);
    r[15] = 0.1;
    let variante = generer(&r,p).unwrap();
    assert_ne!(centre_fin(&variante.vertices),centre_fin(&longue.vertices));
}

#[test]
fn budgets_avant_allocation_et_seuil_inclus() {
    let racines: Vec<f64> = (0..20_001).flat_map(|i| {
        let mut r = RACINE;
        r[16] = i as f64;
        r
    }).collect();
    let mut p = DROIT;
    p[7] = 1.;
    p[8] = 6.;
    assert_eq!(generer(&racines[..17*10_000],p).unwrap().faces.len(),200_000);
    assert!(generer(&racines[..17*10_001],p).err().unwrap().contains("triangles"));
    p[8] = 3.;
    assert_eq!(generer(&racines[..17*20_000],p).unwrap().faces.len(),160_000);
    assert!(generer(&racines,p).is_err());
    p[7] = 16.;
    p[8] = 12.;
    assert!(generer(&racines[..17*20_000],p).is_err());
}

#[test]
fn entrees_invalides_et_extremes_valides() {
    for (i,val) in [(0,0.),(0,10001.),(1,0.),(1,2.1),(2,0.),(2,1.01),
                    (3,2.1),(4,-2.1),(5,1.01),(6,-0.01),(7,1.1),(7,17.),(8,3.5),(8,2.)] {
        let mut p = DROIT;
        p[i] = val;
        assert!(generer(&RACINE,p).is_err());
    }
    for i in 0..9 {
        let mut p = DROIT;
        p[i] = f64::NAN;
        assert!(generer(&RACINE,p).is_err());
    }
    for (i,val) in [(0,-1.),(0,1.5),(1,-1.),(1,0.5),(4,f64::INFINITY),(7,1.),(10,0.),
                    (12,1.),(13,0.),(13,2.),(14,-0.1),(15,1.),(16,0.5),(16,20_000.)] {
        let mut r = RACINE;
        r[i] = val;
        assert!(generer(&r,DROIT).is_err());
    }
    let mut r = RACINE;
    r[10..13].copy_from_slice(&[0.,0.,1.]);
    assert!(generer(&r,DROIT).is_err());
    assert!(generer(&[RACINE;2].concat(),DROIT).is_err());
    assert!(generer(&[],DROIT).is_err());
    assert!(generer(&RACINE[..16],DROIT).is_err());
    assert!(generer(&[0.;18],DROIT).is_err());
    for longueur in [0.001,10_000.] {
        let p = [longueur,longueur/2.,0.01,-2.,2.,1.,1.,16.,12.];
        verifier(&generer(&RACINE,p).unwrap(),true).unwrap();
    }
    let mut p = DROIT;
    p[1] = f64::MIN_POSITIVE;
    assert!(generer(&RACINE,p).is_err());
}
