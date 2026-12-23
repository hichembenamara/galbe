#![allow(dead_code)]
mod balayage;
mod croisements;
mod maillage;
mod mesh;
mod profil;
mod proximite;

use balayage::balayer;
use maillage::{dot,normal,sub};
use mesh::Mesh;
use std::collections::BTreeMap;

const RECTANGLE: [[f64;2];4] = [[-2.,-1.],[2.,-1.],[2.,1.],[-2.,1.]];

#[test]
fn panneau_avec_trou_et_ilot() {
    let anneaux = "3 4 0 0 20 0 20 20 0 20 4 5 5 15 5 15 15 5 15 4 8 8 12 8 12 12 8 12";
    for (regle,aire) in [("nonzero",400.),("evenodd",316.)] {
        let m = profil::construire(&format!("@ ajour 3 1 {regle} {anneaux}"),36).unwrap();
        maillage::verifier(&m,true).unwrap();
        assert!((volume(&m)-3.*aire).abs()<1e-8);
    }
}

#[test]
fn ajour_invalide() {
    for invalide in ["0 1 evenodd 1 4 0 0 1 0 1 1 0 1","1 0","1 33","1 1 nonzero 65",
        "1 1 evenodd 1 513","1 1 evenodd 1 4 0 0 1 1 0 1 1 0","1 1 autre 1 3 0 0 1 0 1 1",
        "1 1 evenodd 1 3 0 0 1 0 1 1 2","1 1 evenodd 2 3 0 0 1 0 1 1 3 1 1 2 2 2 1"] {
        assert!(profil::construire(&format!("@ ajour {invalide}"),36).is_err());
    }
}

fn repere(z: f64) -> [f64;12] { [0.,0.,z,1.,0.,0.,0.,1.,0.,0.,0.,1.] }

fn volume(m: &Mesh) -> f64 {
    m.faces.iter().map(|f| {
        let [a,b,c] = f.map(|i| m.vertices[i]);
        dot(sub(a,m.vertices[0]),normal(a,b,c))/6.
    }).sum()
}

#[test]
fn tronc_orientation_echelles_et_determinisme() {
    let trajet = [repere(0.),repere(3.),repere(6.)];
    for mut section in [RECTANGLE,RECTANGLE.map(|[x,y]| [-x,y])] {
        section.rotate_left(1);
        let produire = || balayer(&trajet,&section,[1.,2.]).unwrap();
        let (m,uv,coutures) = produire();
        assert_eq!((m.vertices.len(),m.faces.len()),(12,20));
        for (i,p) in m.vertices.iter().enumerate() {
            let anneau = (i/4) as f64;
            let [x,y] = section[i%4];
            assert_eq!(*p,[x*(1.+anneau/2.),y*(1.+anneau/2.),3.*anneau]);
        }
        assert!((volume(&m)-112.).abs()<1e-12);
        let (n,v,c) = produire();
        assert_eq!(m.vertices,n.vertices);
        assert_eq!(m.faces,n.faces);
        assert_eq!((uv,coutures),(v,c));
    }
}

#[test]
fn cartes_et_coutures_par_coin() {
    let (m,uv,coutures) = balayer(&[repere(1.),repere(4.),repere(7.)],&RECTANGLE,[1.;2]).unwrap();
    assert_eq!(uv.len(),6*m.faces.len());
    assert_eq!(coutures.len(),3*m.faces.len());
    assert!(uv.iter().all(|u| (0.0..=1.0).contains(u)));
    assert_eq!(&uv[..6],&[0.,0.,1./3.,0.,1./3.,0.25]);
    let mut edges = BTreeMap::<_,(usize,[f32;2],[f32;2],u8)>::new();
    let mut voisins = vec![vec![];m.faces.len()];
    let mut marques = 0;
    for (t,&f) in m.faces.iter().enumerate() {
        let point = |k:usize| [uv[6*t+2*k],uv[6*t+2*k+1]];
        let [a,b,c] = [0,1,2].map(point);
        assert!((b[0]-a[0])*(c[1]-a[1])>(b[1]-a[1])*(c[0]-a[0]));
        for k in 0..3 {
            let l = (k+1)%3;
            let id = (f[k].min(f[l]),f[k].max(f[l]));
            let marque = coutures[3*t+k];
            if let Some((j,p,q,v)) = edges.remove(&id) {
                assert_eq!(marque,v);
                assert_eq!(marque!=0,p!=point(l) || q!=point(k));
                if marque!=0 { marques+=1; }
                else { voisins[t].push(j); voisins[j].push(t); }
            } else { edges.insert(id,(t,point(k),point(l),marque)); }
        }
    }
    assert!(edges.is_empty());
    assert_eq!(marques,10); // Deux périmètres et deux arêtes longitudinales.
    let mut vu = vec![false;m.faces.len()];
    let mut tailles = vec![];
    for t in 0..m.faces.len() {
        if vu[t] { continue; }
        let mut pile = vec![t];
        let mut taille = 0;
        while let Some(i) = pile.pop() {
            if !vu[i] {
                vu[i] = true;
                taille+=1;
                pile.extend_from_slice(&voisins[i]);
            }
        }
        tailles.push(taille);
    }
    tailles.sort();
    assert_eq!(tailles,[2,2,16]);
}

#[test]
fn profil_concave_et_coude() {
    let section = [[0.,0.],[2.,0.],[2.,1.],[1.,1.],[1.,3.],[0.,3.]];
    let (m,_,_) = balayer(&[repere(0.),repere(4.)],&section,[1.;2]).unwrap();
    assert!((volume(&m)-16.).abs()<1e-12);
    let mut trajet = vec![];
    for i in 0..=8 {
        let (s,c) = (std::f64::consts::FRAC_PI_2*(i as f64/8.)).sin_cos();
        trajet.push([10.*(1.-c),0.,10.*s,c,0.,-s,0.,1.,0.,s,0.,c]);
    }
    let (m,_,_) = balayer(&trajet,&section,[0.25,0.5]).unwrap();
    assert_eq!(m.vertices.len(),54);
    assert!(volume(&m)>0.);
}

#[test]
fn refus_entrees_et_budget() {
    let trajet = [repere(0.),repere(10.)];
    for p in [vec![],vec![[1.,0.],[1.,2.]],vec![[0.,0.];257],
              vec![[0.,0.],[1.,0.],[1.,1.],[0.,0.]],vec![[0.,0.],[1.,0.],[2.,0.]],
              vec![[0.,0.],[1.,1.],[0.,1.],[1.,0.]],
              vec![[f64::NAN,0.],[1.,0.],[1.,1.]],vec![[1e6+1.,0.],[1.,0.],[1.,1.]]] {
        assert!(balayer(&trajet,&p,[1.;2]).is_err());
    }
    for n in [0,1,4098] {
        assert!(balayer(&vec![repere(0.);n],&RECTANGLE,[1.;2]).is_err());
    }
    let trop = balayer(&vec![repere(0.);4097],&[[0.,0.];25],[1.;2]).err().unwrap();
    assert!(trop.contains("200 000"));
    for e in [[0.,1.],[1.,-2.],[0.0009,1.],[1.,1001.],[f64::NAN,1.]] {
        assert!(balayer(&trajet,&RECTANGLE,e).is_err());
    }
    for (k,v) in [(0,1e6+1.),(1,f64::INFINITY),(3,2.),(7,-1.),(4,1e-3),(11,0.)] {
        let mut mauvais = trajet;
        mauvais[0][k]=v;
        assert!(balayer(&mauvais,&RECTANGLE,[1.;2]).is_err());
    }
    for z in [0.,-1.] {
        assert!(balayer(&[repere(0.),repere(z)],&RECTANGLE,[1.;2]).is_err());
    }
    let mut limite = trajet;
    for r in &mut limite { r[0]=1e6; }
    assert!(balayer(&limite,&RECTANGLE,[1.;2]).is_err());
    assert!(balayer(&trajet,&RECTANGLE,[0.001,1000.]).is_ok());
}

#[test]
fn refus_retournement_local_et_auto_intersection_distante() {
    let mut courbe = [repere(0.),repere(1.)];
    let (s,c) = (std::f64::consts::FRAC_PI_4).sin_cos();
    courbe[1][3..6].copy_from_slice(&[c,0.,-s]);
    courbe[1][9..12].copy_from_slice(&[s,0.,c]);
    let erreur = balayer(&courbe,&RECTANGLE,[1.;2]).err().unwrap();
    assert!(erreur.contains("retourné"),"{erreur}");
    let mut huit = vec![];
    for i in -4..=20 {
        let t = std::f64::consts::PI*(f64::from(i)/16.);
        let (dx,dy) = (t.cos(),2.*(2.*t).cos());
        let norme = dx.hypot(dy);
        let (x,y) = (dx/norme,dy/norme);
        huit.push([12.*t.sin(),12.*(2.*t).sin(),0.,0.,0.,1.,y,-x,0.,x,y,0.]);
    }
    let erreur = balayer(&huit,&RECTANGLE,[0.1;2]).err().unwrap();
    assert!(erreur.contains("auto-intersection"),"{erreur}");
}
