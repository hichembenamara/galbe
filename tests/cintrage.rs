#![allow(dead_code)]
mod cintrage;
mod croisements;
mod maillage;
mod mesh;
mod proximite;
mod rail;

use cintrage::deformer;
use maillage::Point;
use mesh::Mesh;

const O: Point = [0.;3];
const DROITE: [Point;4] = [O,O,O,[0.,0.,12.]];
const COUDE: [Point;4] = [[8.,0.,0.],[8.,4.418278,0.],[4.418278,8.,0.],[0.,8.,0.]];

fn ruban(axe: usize, n: usize, rayon: f64) -> Mesh {
    let mut m = Mesh { vertices:vec![], faces:vec![] };
    for i in 0..n {
        for cote in [-rayon,rayon] {
            let mut p = [0.;3];
            p[axe] = 5.+i as f64;
            p[(axe+1)%3] = 12.+cote;
            p[(axe+2)%3] = -3.;
            m.vertices.push(p);
        }
        let j = 2*i;
        if i>0 { m.faces.extend([[j-2,j,j-1],[j-1,j,j+1]]); }
    }
    m
}

fn proche(x: f64,y: f64) { assert!((x-y).abs()<2e-10,"{x} ≠ {y}"); }

#[test]
fn trois_axes_centrage_et_torsion_sur_intervalle() {
    for axe in 0..3 {
        let m = ruban(axe,9,2.);
        let faces = m.faces.clone();
        let (m,l) = deformer(m,&DROITE,axe,[1.,0.,0.],-90.,0.25,0.75).unwrap();
        proche(l,12.);
        assert_eq!(m.faces,faces);
        for (i,p) in m.vertices.iter().enumerate() {
            let f = 0.25+(i/2) as f64/16.;
            let cote = if i%2==0 { -2. } else { 2. };
            let (s,c) = (-90.*f).to_radians().sin_cos();
            proche(p[0],c*cote);
            proche(p[1],s*cote);
            proche(p[2],f*l);
        }
    }
}

#[test]
fn coude_garde_longueur_sections_et_indices() {
    let m = ruban(2,13,1.5);
    let faces = m.faces.clone();
    let (m,longueur) = deformer(m,&COUDE,2,[1.,0.,0.],0.,0.,1.).unwrap();
    let (reperes,l) = rail::echantillonner(&COUDE,13,[1.,0.,0.],0.,0.,1.).unwrap();
    assert_eq!(l,longueur);
    assert_eq!(faces,m.faces);
    for (paire,r) in m.vertices.chunks_exact(2).zip(reperes) {
        let d = maillage::sub(paire[1],paire[0]);
        proche(maillage::dot(d,d),9.);
        for k in 0..3 { proche((paire[0][k]+paire[1][k])*0.5,r[k]); }
    }
}

#[test]
fn rayon_trop_court_et_croisement_distant() {
    let err = deformer(ruban(0,15,12.),&COUDE,0,[1.,0.,0.],0.,0.,1.).err().unwrap();
    assert!(err.contains("retourné"),"{err}");
    let boucle = [[24.,-9.,0.],[-8.,13.,0.],[-8.,-13.,0.],[24.,9.,0.]];
    let err = deformer(ruban(0,129,0.1),&boucle,0,[0.,0.,1.],0.,0.,1.).err().unwrap();
    assert!(err.contains("auto-intersection"),"{err}");
}

#[test]
fn parametres_maillage_et_limites() {
    for (axe,ori,torsion,debut,fin) in [(3,O,0.,0.,1.),(0,O,36001.,0.,1.),
        (0,O,0.,0.7,0.2),(0,[0.,0.,1.],0.,0.,1.),(0,O,0.,0.,f64::NAN)] {
        assert!(deformer(ruban(0,3,1.),&DROITE,axe,ori,torsion,debut,fin).is_err());
    }
    assert!(deformer(ruban(0,3,1.),&[O;4],0,O,0.,0.,1.).is_err());
    assert!(deformer(ruban(0,3,1.),&DROITE,2,O,0.,0.,1.).is_err());
    let mut m = ruban(0,3,1.);
    m.faces[0][0]=200;
    assert!(deformer(m,&DROITE,0,O,0.,0.,1.).is_err());
    let limite = DROITE.map(|[_,y,z]| [1e6,y,z]);
    assert!(deformer(ruban(0,3,1.),&limite,0,O,0.,0.,1.).is_err());
    assert!(deformer(ruban(0,4100,1.),&DROITE,0,O,0.,0.,1.).is_ok());
}
