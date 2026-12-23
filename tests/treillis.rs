#![allow(dead_code)]
mod treillis;
mod croisements;
mod maillage;
mod mesh;
mod proximite;

use mesh::Mesh;
use treillis::deformer;

fn tetra() -> Mesh {
    Mesh { vertices: vec![[-0.,0.,0.],[2.,0.,0.],[0.,2.,2.],[1.25,0.75,0.625]],
        faces: vec![[0,2,1],[0,1,3],[0,3,2],[1,2,3]] }
}

#[test]
fn identite_et_translation_masquee() {
    let source = tetra();
    for (controles,masque) in [(vec![0.;24],vec![]),([1.,2.,3.].repeat(8),vec![0.;4])] {
        let m = deformer(tetra(),[2;3],&controles,&masque).unwrap();
        assert_eq!(m.faces,source.faces);
        for (p,q) in m.vertices.iter().zip(&source.vertices) {
            assert_eq!(p.map(f64::to_bits),q.map(f64::to_bits));
        }
    }
    let delta = [0.125,-0.0625,0.03125];
    for masque in [vec![],vec![0.,0.25,0.5,1.]] {
        let m = deformer(tetra(),[8;3],&delta.repeat(512),&masque).unwrap();
        assert_eq!(m.faces,source.faces);
        for (i,p) in m.vertices.iter().enumerate() {
            let w = masque.get(i).unwrap_or(&1.);
            assert_eq!(*p,std::array::from_fn(|k| source.vertices[i][k]+w*delta[k]));
        }
    }
}

#[test]
fn controle_interieur_et_ordre_xyz() {
    let mut controles = vec![0.;3*3*4*5];
    let debut = 3*(2+3*(2+4));
    controles[debut..debut+3].copy_from_slice(&[0.125,0.25,-0.125]);
    let m = deformer(tetra(),[3,4,5],&controles,&[]).unwrap();
    let w = 0.25*0.125*0.75;
    assert_eq!(m.vertices[..3],tetra().vertices[..3]);
    assert_eq!(m.vertices[3],[1.25+w*0.125,0.75+w*0.25,0.625-w*0.125]);
}

fn etages() -> Mesh {
    Mesh { vertices: vec![[0.,0.,0.],[1.,0.,0.],[0.,1.,0.],[0.,0.,1.],[1.,0.,1.],[0.,1.,1.]],
        faces: vec![[0,1,2],[3,4,5]] }
}

#[test]
fn ecrasement_retournement_et_collision() {
    for dx in [-1.,-2.] {
        let mut c = [0.;24];
        for i in [1,3,5,7] { c[3*i]=dx; }
        let err = deformer(etages(),[2;3],&c,&[]).err().unwrap();
        assert!(err.contains("aplati ou retourné"),"{err}");
    }
    let masque = [1.,1.,1.,0.,0.,0.];
    let err = deformer(etages(),[2;3],&[0.,0.,1.].repeat(8),&masque).err().unwrap();
    assert!(err.contains("auto-intersection"),"{err}");
    let mut m = etages();
    m.vertices[3][2]=-1.;
    let err = deformer(m,[2;3],&[0.;24],&[]).err().unwrap();
    assert!(err.contains("auto-intersection"),"{err}");
}

#[test]
fn limites_et_entrees_invalides() {
    for grille in [[1,2,2],[2,9,2],[2,2,usize::MAX]] {
        assert!(deformer(tetra(),grille,&[0.;24],&[]).is_err());
    }
    for n in [0,23,25] {
        assert!(deformer(tetra(),[2;3],&vec![0.;n],&[]).is_err());
    }
    for x in [f64::NAN,f64::INFINITY,1e6+1.,-1e6-1.] {
        let mut c = [0.;24];
        c[23]=x;
        assert!(deformer(tetra(),[2;3],&c,&[]).is_err());
    }
    for masque in [vec![0.;3],vec![0.;5],vec![f64::NAN;4],vec![-0.1;4],vec![1.1;4]] {
        assert!(deformer(tetra(),[2;3],&[0.;24],&masque).is_err());
    }
    let mut m = etages();
    m.faces.pop();
    m.vertices.truncate(3);
    assert!(deformer(m,[2;3],&[0.;24],&[]).err().unwrap().contains("plate"));
    let mut m = tetra();
    m.faces[0][0]=usize::MAX;
    assert!(deformer(m,[2;3],&[0.;24],&[]).is_err());
    let mut m = tetra();
    m.vertices[2][0]=f64::NAN;
    assert!(deformer(m,[2;3],&[0.;24],&[]).is_err());
    assert!(deformer(tetra(),[2;3],&[1e6,0.,0.].repeat(8),&[]).is_err());
    let mut m = tetra();
    m.vertices.resize(300001,[0.;3]);
    assert!(deformer(m,[2;3],&[0.;24],&[]).is_err());
    let mut m = tetra();
    m.faces.resize(200001,[0,1,2]);
    assert!(deformer(m,[2;3],&[0.;24],&[]).is_err());
}
