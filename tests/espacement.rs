#![allow(dead_code)]
mod espacement;
mod racines;
mod maillage;
mod mesh;
mod proximite;

use espacement::filtrer;

fn lignes(points: &[[f64;3]]) -> Vec<f64> {
    let mut lignes = Vec::new();
    for (rang,p) in points.iter().enumerate() {
        let mut r = [rang as f64;17];
        r[4..7].copy_from_slice(p);
        lignes.extend(r);
    }
    lignes
}

fn reference(racines: &[f64], d: f64) -> Vec<f64> {
    let mut sortie: Vec<f64> = Vec::new();
    for r in racines.chunks_exact(17) {
        if sortie.chunks_exact(17).all(|s|
            (s[4]-r[4]).hypot(s[5]-r[5]).hypot(s[6]-r[6]) >= d) {
            sortie.extend(r);
        }
    }
    sortie
}

#[test]
fn graine_rejeu_reference() {
    let m = mesh::Mesh { vertices: vec![[-9.,2.,3.],[12.,0.,5.],[-1.,8.,-6.]], faces: vec![[0,1,2]] };
    let semer = |g| racines::distribuer(&m,&[0.6,1.,0.9],600,g,[1.,0.,0.]).unwrap();
    for g in [0,47,u32::MAX] {
        let r = semer(g);
        for d in [0.,0.25,1.3,1e6] {
            let resultat = filtrer(r.clone(),d).unwrap();
            assert_eq!(resultat,reference(&r,d));
            assert_eq!(resultat,filtrer(semer(g),d).unwrap());
        }
    }
}

#[test]
fn frontieres_et_seuil_exact() {
    for base in [-999999.,0.,999999.] {
        let p = lignes(&[[base,0.,0.],[base,0.,0.],[base+0.125,0.,0.],
                         [base+0.25,0.,0.],[base+0.375,0.,0.],[base+0.5,0.,0.]]);
        for d in [0.,0.125,0.2,0.25] { assert_eq!(filtrer(p.clone(),d).unwrap(),reference(&p,d)); }
    }
    let p = lignes(&[[0.,0.,0.],[0.,3.,4.],[1.,5.,4.]]);
    for d in [5.,5_f64.sqrt()] { assert_eq!(filtrer(p.clone(),d).unwrap(),reference(&p,d)); }
    let u = f64::from_bits(1);
    let p = lignes(&[[-1e6,0.,0.],[-1e6,u,u],[-1e6,2.*u,0.],[1e6,0.,0.],[1e6,0.,0.]]);
    assert_eq!(filtrer(p.clone(),2.*u).unwrap(),[&p[..17],&p[34..68]].concat());
}

#[test]
fn vingt_mille_candidats() {
    let pts: Vec<_> = (0..20000).map(|i| [-1e6+i as f64,1e6,-1e6]).collect();
    let r = lignes(&pts);
    for d in [1.,f64::from_bits(1)] { assert_eq!(filtrer(r.clone(),d).unwrap(),r); }
}

#[test]
fn invalides() {
    for d in [-1.,1e6+1.,f64::NAN,f64::INFINITY] { assert!(filtrer(vec![0.;17],d).is_err()); }
    for n in [0,16,18,17*20001] { assert!(filtrer(vec![0.;n],0.).is_err()); }
    for (k,v) in [(0,f64::NAN),(4,1e6+1.),(15,f64::INFINITY),(16,-1.),(16,0.5)] {
        let mut r = vec![0.;17];
        r[k] = v;
        assert!(filtrer(r,0.).is_err());
    }
    assert!(filtrer(vec![0.;34],0.).is_err());
}
