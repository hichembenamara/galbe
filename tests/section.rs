#![allow(dead_code)]
mod mesh;
mod maillage;
mod croisements;
mod proximite;
mod profil;
mod reparation;
mod section;

use mesh::Mesh;
use section::couper;

fn cube() -> Mesh {
    profil::construire("@ extrude 2 0 0 2 0 2 2 0 2",8).unwrap()
}

fn ajouter(a: &mut Mesh, b: Mesh) {
    let base = a.vertices.len();
    a.vertices.extend(b.vertices);
    a.faces.extend(b.faces.into_iter().map(|f| f.map(|v| v+base)));
}

fn proche(x: f64, y: f64) {
    assert!((x-y).abs()<1e-10,"{x} != {y}");
}

fn refus(m: &Mesh, n: [f64;3], d: f64, motif: &str) {
    let err = couper(m,n,d).err().expect("un refus était attendu");
    assert!(err.contains(motif),"{err}");
}

#[test]
fn cube_deux_moities() {
    let m = cube();
    for sens in [-1.,1.] {
        let n = [0.,0.,sens*7.];
        let (r,b) = couper(&m,n,sens).unwrap();
        assert_eq!(b,[1.,6.,4.,8.,4.]);
        assert_eq!(r.vertices.len(),12);
        assert!(r.vertices.iter().all(|p| sens*(p[2]-1.)>=0.));
        maillage::verifier(&r,true).unwrap();
        croisements::verifier(&r).unwrap();
        let (bis,b2) = couper(&m,n,sens).unwrap();
        assert_eq!((r.vertices,r.faces,b),(bis.vertices,bis.faces,b2));
    }
}

#[test]
fn oblique_et_decalage_en_mm() {
    let m = cube();
    let (r,b) = couper(&m,[1.,1.,1.],3_f64.sqrt()).unwrap();
    proche(b[2],3.*3_f64.sqrt());
    proche(b[4],4.);
    assert!(r.vertices.iter().all(|p| p.iter().sum::<f64>()>=3.-1e-12));
    let (_,b) = couper(&m,[0.,9e305,0.],0.25).unwrap();
    assert_eq!(b,[1.,6.,4.,8.,7.]);
}

#[test]
fn concave_et_composants_disjoints() {
    let mut m = profil::construire("@ extrude 2 0 0 3 0 3 1 1 1 1 3 0 3",8).unwrap();
    let (_,b) = couper(&m,[0.,0.,1.],0.75).unwrap();
    assert_eq!(b,[1.,10.,5.,10.,6.25]);
    let mut autre = cube();
    for p in &mut autre.vertices { p[0] += 5.; }
    ajouter(&mut m,autre);
    let (_,b) = couper(&m,[0.,0.,1.],0.75).unwrap();
    assert_eq!(b,[2.,16.,9.,18.,11.25]);
}

#[test]
fn imbrique_axial_et_oblique() {
    let mut m = cube();
    let mut creux = cube();
    for p in &mut creux.vertices { *p = p.map(|x| x/2.+0.5); }
    for f in &mut creux.faces { f.swap(1,2); }
    ajouter(&mut m,creux);
    refus(&m,[0.,0.,1.],1.,"imbriqué");
    refus(&m,[1.,0.4,0.7],1.6,"imbriqué");
    let (_,b) = couper(&m,[0.,0.,1.],0.25).unwrap();
    assert_eq!(b,[1.,6.,4.,7.,6.]);
}

#[test]
fn refus_tangent_sans_coupe_et_source_invalide() {
    let mut m = cube();
    refus(&m,[0.;3],0.,"normale");
    refus(&m,[1.,f64::NAN,0.],0.,"normale");
    refus(&m,[1.,0.,0.],f64::INFINITY,"décalage");
    refus(&m,[1.,0.,0.],2.,"tangent");
    refus(&m,[1.,1.,0.],2_f64.sqrt(),"sommet");
    refus(&m,[1.,0.,0.],3.,"sans coupe");
    let mut autre = cube();
    for p in &mut autre.vertices { p[0] += 5.; }
    ajouter(&mut m,autre);
    refus(&m,[1.,0.,0.],3.,"sans coupe");
    m.faces.pop();
    refus(&m,[1.,0.,0.],1.,"fermé");
}

#[test]
fn diagonales_des_faces_planes_sur_35_coupes_obliques() {
    let m = cube();
    for i in 1..36 {
        let t = i as f64;
        let n = [t.cos(),t.sin(),(t*0.863).sin()];
        let d = n.iter().sum::<f64>()/maillage::dot(n,n).sqrt()+0.217;
        let (r,b) = couper(&m,n,d).unwrap();
        let (_,autre) = couper(&m,n.map(|x| -x),-d).unwrap();
        proche(b[4]+autre[4],8.);
        proche(b[2],autre[2]);
        for f in r.faces.iter().rev().take(b[1] as usize) {
            let [p,q,r] = f.map(|v| r.vertices[v]);
            let normal = maillage::normal(p,q,r);
            assert!(maillage::dot(normal,normal).sqrt()>1e-12);
        }
    }
}

#[test]
fn refus_autointersection_et_budget_du_contour() {
    let mut m = cube();
    let mut autre = cube();
    for p in &mut autre.vertices { *p = p.map(|x| x+0.9); }
    ajouter(&mut m,autre);
    refus(&m,[0.,0.,1.],0.5,"auto-intersection");
    let mut recette = String::from("@ extrude 2");
    for i in 0..129 {
        let t = i as f64*std::f64::consts::TAU/129.;
        recette.push_str(&format!(" {} {}",t.cos(),t.sin()));
    }
    let m = profil::construire(&recette,8).unwrap();
    refus(&m,[0.,0.,1.],1.,"256 côtés");
}
