#![allow(dead_code)]
mod mesh;
mod maillage;
mod croisements;
mod proximite;
mod enveloppe;

use enveloppe::enveloppe;
use mesh::Mesh;

fn nuage(vertices: Vec<[f64;3]>) -> Mesh {
    Mesh { vertices, faces: Vec::new() }
}

fn cube() -> Mesh {
    let mut m = nuage(Vec::new());
    for x in [-1.,1.] { for y in [-1.,1.] { for z in [-1.,1.] {
        m.vertices.push([x,y,z]);
    } } }
    m
}

fn controler(m: &Mesh, r: &Mesh) {
    maillage::verifier(r,true).unwrap();
    croisements::verifier(r).unwrap();
    assert_eq!(r.faces.len()+4,2*r.vertices.len());
    for f in &r.faces {
        let [a,b,c] = f.map(|i| r.vertices[i]);
        for &p in &m.vertices { assert!(croisements::orient3(a,b,c,p) >= 0); }
    }
}

fn refus(m: &Mesh, motif: &str) {
    let erreur = enveloppe(m).err().expect("un refus était attendu");
    assert!(erreur.contains(motif),"{erreur}");
}

#[test]
fn cube_ouvert_ferme_et_points_de_face() {
    let mut m = cube();
    let attendu = enveloppe(&m).unwrap();
    controler(&m,&attendu);
    assert_eq!((attendu.vertices.len(),attendu.faces.len()),(8,12));
    let ferme = enveloppe(&attendu).unwrap();
    assert_eq!(attendu.faces,ferme.faces);
    assert_eq!(attendu.vertices,ferme.vertices);
    m.faces.push([0,2,4]);
    for i in -4..=4 { for j in -4..=4 {
        let (u,v) = (i as f64/4.,j as f64/4.);
        for s in [-1.,1.] { m.vertices.extend([[s,u,v],[u,s,v],[u,v,s]]); }
    } }
    m.vertices.extend([[0.,0.,0.],[-0.,0.,0.],[-1.,-1.,-1.]]);
    for k in [3,17,31] {
        m.vertices.reverse();
        m.vertices.rotate_left(k);
        let r = enveloppe(&m).unwrap();
        controler(&m,&r);
        assert_eq!(attendu.vertices,r.vertices);
        assert_eq!(attendu.faces,r.faces);
    }
}

#[test]
fn prisme_concave_et_facettes_obliques() {
    let mut m = nuage(Vec::new());
    for z in [0.,1.] {
        for [x,y] in [[0.,0.],[3.,0.],[3.,1.],[1.,1.],[1.,3.],[0.,3.],[2.,2.]] {
            m.vertices.push([x+y-z,2.*y+z,x+2.*z]);
        }
    }
    let r = enveloppe(&m).unwrap();
    controler(&m,&r);
    assert_eq!((r.vertices.len(),r.faces.len()),(10,16));
}

#[test]
fn tetraedre_minuscule_hauteur_et_nuage_irregulier() {
    let tetra = nuage(vec![[0.,0.,0.],[1.,0.,1.],[0.,1.,1.],[0.25,0.25,0.5+f64::EPSILON]]);
    let r = enveloppe(&tetra).unwrap();
    controler(&tetra,&r);
    assert_eq!(r.faces.len(),4);
    let mut graine = 19u32;
    let m = nuage((0..175).map(|_| std::array::from_fn(|_| {
        graine = graine.wrapping_mul(1664525).wrapping_add(1013904223);
        (graine>>12) as f64/1024.
    })).collect());
    controler(&m,&enveloppe(&m).unwrap());
}

#[test]
fn degenerescences_coordonnees_et_limites() {
    refus(&nuage(vec![]),"quatre points");
    refus(&nuage(vec![[0.;3];50]),"quatre points");
    for d in [[1.,2.,3.],[0.,0.,1.]] {
        refus(&nuage((0..12).map(|i| d.map(|x| x*i as f64)).collect()),"colinéaires");
    }
    refus(&nuage(vec![[0.,0.,0.],[1.,0.,1.],[0.,1.,1.],[1.,1.,2.]]),"coplanaires");
    for x in [f64::NAN,f64::INFINITY,1e6+1.] {
        let mut m = cube();
        m.vertices.push([x,0.,0.]);
        refus(&m,"coordonnée");
    }
    let mut m = cube();
    m.vertices.resize(300_000,[0.;3]);
    assert_eq!(enveloppe(&m).unwrap().vertices.len(),8);
    m.vertices.push([0.;3]);
    refus(&m,"budget");
    let mut m = cube();
    m.faces.resize(200_001,[0,1,2]);
    refus(&m,"budget");
}

#[test]
fn budget_de_recherche() {
    let m = nuage((0..3100).map(|i| {
        let t = (i as f64-1550.)/1024.;
        [t,t*t,t*t*t]
    }).collect());
    refus(&m,"budget de recherche");
}
