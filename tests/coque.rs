#![allow(dead_code)]
mod mesh;
mod coque;
mod croisements;

use coque::{solidifier, solidifier_constant};
use mesh::Mesh;
use std::collections::BTreeMap;

fn proche(a: f64, b: f64) {
    assert!((a-b).abs() <= 1e-10 * b.abs().max(1.0), "{a} ≠ {b}");
}

fn volume_ferme(m: &Mesh) -> f64 {
    let mut aretes = BTreeMap::new();
    let mut volume = 0.0;
    for &[a,b,c] in &m.faces {
        for (u,v) in [(a,b),(b,c),(c,a)] {
            let compte = aretes.entry((u.min(v),u.max(v))).or_insert([0,0]);
            compte[usize::from(u > v)] += 1;
        }
        let [p,q,r] = [a,b,c].map(|i| m.vertices[i]);
        volume += p[0]*(q[1]*r[2]-q[2]*r[1]) + p[1]*(q[2]*r[0]-q[0]*r[2])
                + p[2]*(q[0]*r[1]-q[1]*r[0]);
    }
    assert!(aretes.values().all(|&compte| compte == [1,1]));
    volume / 6.0
}

fn plaque() -> Mesh {
    Mesh { vertices: vec![[0.,0.,0.],[3.,0.,0.],[3.,2.,0.],[0.,2.,0.]],
           faces: vec![[0,1,2],[0,2,3]] }
}

fn cube() -> Mesh {
    let vertices = vec![[-1.,-1.,-1.],[1.,-1.,-1.],[1.,1.,-1.],[-1.,1.,-1.],
                        [-1.,-1.,1.],[1.,-1.,1.],[1.,1.,1.],[-1.,1.,1.]];
    let faces = vec![[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],
                     [1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]];
    Mesh { vertices, faces }
}

#[test]
fn plaque_deux_peaux_et_quatre_flancs() {
    for decalage in [-1., -0.5, 0., 0.5, 1.] {
        let coque = solidifier(&plaque(), 2., decalage).unwrap();
        assert_eq!((coque.vertices.len(), coque.faces.len()), (8,12));
        let z: Vec<_> = coque.vertices.iter().map(|p| p[2]).collect();
        assert_eq!(z.iter().filter(|&&v| v == decalage+1.).count(), 4);
        assert_eq!(z.iter().filter(|&&v| v == decalage-1.).count(), 4);
        proche(volume_ferme(&coque), 12.);
    }
}

#[test]
fn cube_epaisseur_exacte_sur_chaque_plan() {
    let solide = cube();
    for mode in [solidifier, solidifier_constant] {
        for decalage in [-1., 0., 1.] {
            let coque = mode(&solide, 0.4, decalage).unwrap();
            let ext: f64 = 1. + 0.2*(decalage+1.);
            let int = ext-0.4;
            assert_eq!((coque.vertices.len(), coque.faces.len()), (16,24));
            for (i,p) in coque.vertices.iter().enumerate() {
                for k in 0..3 {
                    proche(p[k], solide.vertices[i%8][k] * if i<8 { ext } else { int });
                }
            }
            proche(volume_ferme(&coque), 8.*(ext.powi(3)-int.powi(3)));
        }
    }
}

#[test]
fn plaque_percee_fermeture_des_deux_contours() {
    let mut m = Mesh { vertices: Vec::new(), faces: Vec::new() };
    for r in [2.,1.] {
        for [x,y] in [[-r,-r],[r,-r],[r,r],[-r,r]] { m.vertices.push([x,y,3.]); }
    }
    for i in 0..4 {
        let j = (i+1)%4;
        m.faces.extend([[i,j,j+4],[i,j+4,i+4]]);
    }
    let coque = solidifier(&m, 1.25, 0.).unwrap();
    assert_eq!((coque.vertices.len(), coque.faces.len()), (16,32));
    proche(volume_ferme(&coque), (16.-4.)*1.25);
}

#[test]
fn cylindre_ouvert_epaisseur_radiale_et_volume() {
    let n = 24;
    let angle = std::f64::consts::TAU / n as f64;
    let mut m = Mesh { vertices: Vec::new(), faces: Vec::new() };
    for z in [0.,5.] {
        for i in 0..n {
            let t = i as f64 * angle;
            m.vertices.push([2.*t.cos(), 2.*t.sin(), z]);
        }
    }
    for i in 0..n {
        let j = (i+1)%n;
        m.faces.extend([[i,j,j+n],[i,j+n,i+n]]);
    }
    let coque = solidifier(&m, 0.5, -1.).unwrap();
    let int: f64 = 2. - 0.5/(angle*0.5).cos();
    for p in &coque.vertices[2*n..] { proche(p[0].hypot(p[1]), int); }
    proche(volume_ferme(&coque), 5.*0.5*(n as f64)*angle.sin()*(4.-int.powi(2)));
}

#[test]
fn refus_des_epaisseurs_invalides_et_des_ecrasements() {
    for x in [0.,-1.,f64::NAN,f64::INFINITY] { assert!(solidifier(&plaque(), x, 0.).is_err()); }
    for d in [-1.1,1.1,f64::NAN] { assert!(solidifier(&plaque(), 1., d).is_err()); }
    assert!(solidifier(&cube(), 1., -1.).is_err());
    assert!(solidifier(&cube(), 3., -1.).is_err());
    assert!(solidifier(&cube(), 0.99, -1.).is_ok());
    let mut m = plaque();
    for p in &mut m.vertices { p[2] = 10000.; }
    assert!(solidifier(&m, f64::EPSILON, 0.).is_err());
}

#[test]
fn limites_de_sortie_sommets_triangles_et_flancs() {
    let mut m = plaque();
    m.vertices.resize(150_001, [0.;3]);
    assert!(solidifier(&m, 1., 0.).err().unwrap().contains("budget"));
    let mut m = plaque();
    m.faces.resize(100_001, [0,1,2]);
    assert!(solidifier(&m, 1., 0.).err().unwrap().contains("budget"));
    let mut m = Mesh { vertices: Vec::new(), faces: Vec::new() };
    for i in 0..25_001 {
        let x = 2. * (i % 160) as f64;
        let y = 2. * (i / 160) as f64;
        m.vertices.extend([[x,y,0.],[x+1.,y,0.],[x,y+1.,0.]]);
        m.faces.push([3*i,3*i+1,3*i+2]);
    }
    assert!(solidifier(&m, 1., 0.).err().unwrap().contains("flancs"));
    m.faces.pop();
    m.vertices.truncate(3 * 25_000);
    let limite = solidifier(&m, 1., 0.).unwrap();
    assert_eq!((limite.vertices.len(), limite.faces.len()), (150_000, 200_000));
}

fn pli_asymetrique() -> Mesh {
    Mesh {
        vertices: vec![[0.,0.,0.],[3.,0.,0.],[0.2,2.,1.],[2.7,-1.,3.]],
        faces: vec![[0,1,2],[1,0,3]],
    }
}

fn projection(p: [f64; 3], q: [f64; 3], normale: [f64; 3]) -> f64 {
    (0..3).map(|k| (q[k] - p[k]) * normale[k]).sum()
}

#[test]
fn epaisseur_constante_sur_les_deux_plans_inclines() {
    let maille = pli_asymetrique();
    let normales = [
        [0., -1., 2.].map(|x| x / 5_f64.sqrt()),
        [0., 3., 1.].map(|x| x / 10_f64.sqrt()),
    ];
    let coque = solidifier_constant(&maille, 0.4, 0.5).unwrap();
    let ancienne = solidifier(&maille, 0.4, 0.5).unwrap();
    assert_eq!(coque.faces, ancienne.faces);
    assert!(volume_ferme(&coque) > 0.);
    assert!(normales.iter().any(|&n| {
        (projection(maille.vertices[0], ancienne.vertices[0], n) - 0.3).abs() > 1e-3
    }));
    for (normale, face) in normales.into_iter().zip(&maille.faces) {
        for &i in face {
            let p = maille.vertices[i];
            for (cote, distance) in [0.3, -0.1].into_iter().enumerate() {
                let q = coque.vertices[i + cote * maille.vertices.len()];
                proche(projection(p, q, normale), distance);
                proche(p[0], q[0]);
                if i >= 2 {
                    for k in 0..3 { proche(q[k] - p[k], distance * normale[k]); }
                }
            }
        }
    }
}

fn pyramide(demi_x: f64) -> Mesh {
    Mesh {
        vertices: vec![
            [0.,0.,2.],[-demi_x,-1.,0.],[demi_x,-1.,0.],[demi_x,1.,0.],[-demi_x,1.,0.],
        ],
        faces: vec![[0,1,2],[0,2,3],[0,3,4],[0,4,1],[1,3,2],[1,4,3]],
    }
}

#[test]
fn quatre_plans_compatibles_ou_incompatibles_au_sommet() {
    let coque = solidifier_constant(&pyramide(1.), 0.2, 1.).unwrap();
    let [x, y, z] = coque.vertices[0];
    proche(x, 0.);
    proche(y, 0.);
    proche(z, 2. + 0.2 * 5_f64.sqrt());
    assert!(volume_ferme(&coque) > 0.);

    let erreur = solidifier_constant(&pyramide(2.), 0.2, 1.).err().unwrap();
    assert!(erreur.contains("plans incompatibles"), "{erreur}");
}

#[test]
fn epaisseur_lineaire_a_decalage_fixe() {
    for maille in [pli_asymetrique(), cube(), pyramide(1.)] {
        let [min, milieu, max] = [0.05, 0.2, 0.35].map(|epaisseur| {
            solidifier_constant(&maille, epaisseur, 0.3).unwrap()
        });
        assert_eq!(min.faces, milieu.faces);
        assert_eq!(milieu.faces, max.faces);
        for ((a, b), c) in min.vertices.into_iter().zip(milieu.vertices).zip(max.vertices) {
            for k in 0..3 { proche(b[k], (a[k] + c[k]) * 0.5); }
        }
    }
}

#[test]
fn refus_constant_du_pli_aigu_de_l_inversion_et_de_la_perte_de_precision() {
    let mut maille = pli_asymetrique();
    maille.vertices[2] = [0.2, 1., 0.];
    maille.vertices[3] = [2.7, 1., 1e-9];
    let erreur = solidifier_constant(&maille, 0.1, 0.).err().unwrap();
    assert!(erreur.contains("pli trop aigu"), "{erreur}");

    for epaisseur in [1., 3.] {
        let erreur = solidifier_constant(&cube(), epaisseur, -1.).err().unwrap();
        assert!(erreur.contains("écrasant ou retournant"), "{erreur}");
    }

    let mut maille = plaque();
    for p in &mut maille.vertices { p[2] = 100_000.; }
    let erreur = solidifier_constant(&maille, 1e-8, 1.).err().unwrap();
    assert!(erreur.contains("précision insuffisante"), "{erreur}");
}

#[test]
fn refus_des_peaux_qui_se_recoupent() {
    let mut maille = plaque();
    let autre = plaque();
    maille.vertices.extend(autre.vertices.into_iter().map(|[x,y,_]| [x+1.,y+1.,0.5]));
    maille.faces.extend(autre.faces.into_iter().map(|face| face.map(|i| i+4)));
    assert!(solidifier_constant(&maille, 0.2, 0.).is_ok());
    let erreur = solidifier_constant(&maille, 1., 0.).err().unwrap();
    assert!(erreur.contains("auto-intersection"), "{erreur}");
}
