#![allow(dead_code)]
mod maillage;
mod mesh;
mod proximite;
mod racines;

use maillage::{Point,dot};
use mesh::Mesh;
use racines::distribuer;

fn pli() -> Mesh {
    Mesh { vertices: vec![[0.,0.,0.],[1.,0.,0.],[0.,1.,0.],[0.,0.,3.]],
           faces: vec![[0,1,2],[1,0,3]] }
}

fn proche(x: f64,y: f64,tol: f64) { assert!((x-y).abs() <= tol, "{x} ≠ {y}"); }

#[test]
fn aires_barycentres_normales_et_variantes() {
    let m = pli();
    let donnees = distribuer(&m,&[],20000,u32::MAX,[1.,0.,0.]).unwrap();
    assert_eq!(donnees.len(),17*20000);
    let mut petites = 0;
    let mut sommes = [0.;6];
    for (rang,r) in donnees.chunks_exact(17).enumerate() {
        let f = r[0] as usize;
        assert_eq!(r[0], f as f64);
        petites += usize::from(f==0);
        let [a,b,c] = m.faces[f].map(|i|m.vertices[i]);
        proche(r[1]+r[2]+r[3],1.,1e-14);
        for k in 0..3 {
            assert!((0.0..=1.0).contains(&r[1+k]));
            proche(r[4+k],r[1]*a[k]+r[2]*b[k]+r[3]*c[k],1e-14);
            sommes[k] += r[k+1];
        }
        let n: Point = r[7..10].try_into().unwrap();
        let t: Point = r[10..13].try_into().unwrap();
        proche(dot(n,n),1.,1e-14);
        proche(dot(t,t),1.,1e-14);
        proche(dot(n,t),0.,1e-14);
        proche(t[0],1.,1e-14);
        let mut attendu = [0.,(r[1]+r[2])*3./10_f64.sqrt(),(r[1]+r[2])/10_f64.sqrt()];
        attendu[if f == 0 {2} else {1}] += r[3];
        let norme = dot(attendu,attendu).sqrt();
        for k in 0..3 { proche(n[k],attendu[k]/norme,1e-14); }
        assert_eq!(r[13],1.);
        for k in 14..16 { assert!((0.0..1.0).contains(&r[k])); }
        sommes[3] += r[14];
        sommes[4] += r[15];
        sommes[5] += r[14]*r[15];
        assert_eq!(r[16],rang as f64);
    }
    proche(petites as f64 / 20000.,0.25,0.015);
    for (s,moyenne) in sommes.into_iter().zip([1./3.,1./3.,1./3.,0.5,0.5,0.25]) {
        proche(s/20000.,moyenne,0.012);
    }
}

#[test]
fn prefixe_et_filtrage_stables() {
    let m = pli();
    let axe = [0.,1.,2.];
    let toutes = distribuer(&m,&[],20000,0,axe).unwrap();
    let plus_court = distribuer(&m,&[1.;4],102,0,axe).unwrap();
    assert!(toutes.starts_with(&plus_court));
    assert_ne!(plus_court,distribuer(&m,&[],102,1,axe).unwrap());
    let masque = [0.,0.,1.,1.];
    let selection = distribuer(&m,&masque,20000,0,axe).unwrap();
    let debut = distribuer(&m,&masque,102,0,axe).unwrap();
    assert!(selection.starts_with(&debut));
    proche((selection.len()/17) as f64/20000.,1./3.,0.015);
    let mut somme = 0.;
    let mut precedent = None;
    for r in selection.chunks_exact(17) {
        let rang = r[16] as usize;
        assert!(precedent.is_none_or(|p| p<rang));
        precedent = Some(rang);
        let origine = &toutes[17*rang..17*(rang+1)];
        assert_eq!(&r[..13],&origine[..13]);
        assert_eq!(&r[14..],&origine[14..]);
        proche(r[13],r[3],1e-14);
        somme += r[3];
    }
    // Pondérer la loi Beta(1,2) d'un barycentre par sa valeur donne une moyenne de 1/2.
    proche(somme/(selection.len()/17) as f64,0.5,0.018);
    let partiel = distribuer(&m,&[0.,0.,0.,1.],1500,0,axe).unwrap();
    assert!(partiel.chunks_exact(17).all(|r| r[0]==1.));
}

#[test]
fn projection_et_secours_axes_paralleles() {
    let m = Mesh { vertices: vec![[0.,0.,0.],[1.,0.,0.],[0.,1.,0.]], faces: vec![[0,1,2]] };
    let min = f64::from_bits(1);
    for axe in [[0.,0.,-min],[0.,0.,f64::MAX],[min,0.,0.],[f64::MAX,f64::MAX,0.]] {
        let r = distribuer(&m,&[],1,123,axe).unwrap();
        assert_eq!(&r[7..10], &[0.,0.,1.]);
        let t: Point = r[10..13].try_into().unwrap();
        proche(dot(t,t),1.,1e-14);
        assert_eq!(t[2],0.);
        if axe[0] != 0. {
            let attendu = if axe[1]==0. {[1.,0.,0.]} else {[1./2_f64.sqrt(),1./2_f64.sqrt(),0.]};
            for k in 0..3 { proche(t[k],attendu[k],1e-14); }
        }
    }
}

#[test]
fn rejets() {
    let mut m = pli();
    let axe = [0.,0.,1.];
    for n in [0,20001,usize::MAX] { assert!(distribuer(&m,&[],n,0,axe).is_err()); }
    for champ in [&[0.;4][..], &[0.2;3],&[-0.1;4],&[1.1;4],&[f64::NAN;4],&[f64::INFINITY;4]] {
        assert!(distribuer(&m,champ,200,0,axe).is_err());
    }
    for axe in [[0.;3],[f64::NAN;3],[f64::INFINITY;3]] {
        assert!(distribuer(&m,&[],1,0,axe).is_err());
    }
    m.faces[0][1] = 14;
    assert!(distribuer(&m,&[],1,0,axe).is_err());
    m.faces[0][1] = 1;
    m.vertices[0][0] = f64::INFINITY;
    assert!(distribuer(&m,&[],1,0,axe).is_err());
}
