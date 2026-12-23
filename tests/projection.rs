#![allow(dead_code)]
mod mesh;
mod maillage;
mod proximite;

use mesh::Mesh;
use proximite::correspondances;

#[test]
fn occlusion_hemisphere_et_horizon() {
    let mut m = triangle([[-4.,-4.,0.],[4.,-4.,0.],[0.,4.,0.]]);
    let lignes = [0.,0.,0.1,0.,0.,1., 8.,0.,0.,0.,0.,1.];
    let libre = proximite::occlusion(&m,&lignes,0.2,1.,64.).unwrap();
    assert_eq!(libre[5],1.);
    assert_eq!(&libre[6..],&[-1.,0.,0.,0.,0.,1.]);
    // Un plafond à R/2 bloque les directions dont cos(theta) >= 1/2, soit 3/4 du disque.
    m.vertices.extend([[-4.,-4.,0.5],[4.,-4.,0.5],[0.,4.,0.5]]);
    m.faces.push([3,5,4]);
    for k in [4.,16.,64.] {
        let impacts = proximite::occlusion(&m,&lignes,0.2,1.,k).unwrap();
        assert_eq!(impacts[5],0.25);
        assert_eq!(&impacts[..5],&libre[..5]);
        assert_eq!(proximite::occlusion(&m,&lignes,0.2,0.4,k).unwrap()[5],1.);
    }
    // L'autre face derrière le plan ne doit pas masquer les rayons sortants.
    m.faces[0].swap(1,2);
    assert_eq!(proximite::occlusion(&m,&lignes,0.2,1.,16.).unwrap()[5],1.);
}

#[test]
fn occlusion_parametres_et_budget() {
    let m = triangle([[0.,0.,0.],[1.,0.,0.],[0.,1.,0.]]);
    let ligne = [0.2,0.3,1.,0.,0.,1.];
    for (r,n) in [(0.,8.),(f64::NAN,8.),(1.,f64::INFINITY),(1.,2.),(1.,4.5),(1.,65.)] {
        assert!(proximite::occlusion(&m,&ligne,1.,r,n).is_err());
    }
    assert!(proximite::occlusion(&m,&ligne.repeat(65537),1.,1.,64.).unwrap_err().contains("budget"));
}

#[test]
fn texels_dans_les_deux_sens() {
    let m = triangle([[0.,0.,0.],[2.,0.,0.],[0.,2.,0.]]);
    let rayons = [0.5,0.5,1.,0.,0.,1., 1.,1.,-1.,0.,0.,1., 5.,1.,1.,0.,0.,1.];
    assert_eq!(proximite::rayons(&m,&rayons,1.).unwrap(),
        [0.,0.5,0.25,0.25,-1., 0.,0.,0.5,0.5,1., -1.,0.,0.,0.,0.]);
    assert_eq!(proximite::rayons(&m,&rayons[..6],0.5).unwrap(),[-1.,0.,0.,0.,0.]);
    for r in [&rayons[..5],&[0.;6],&[f64::NAN,0.,0.,0.,0.,1.],&[0.,0.,0.,1.,1.,0.]] {
        assert!(proximite::rayons(&m,r,1.).is_err());
    }
}

#[test]
fn bvh_choisit_la_couche_la_plus_proche() {
    let mut m = Mesh { vertices:vec![], faces:vec![] };
    for z in 0..10 {
        let i = m.vertices.len();
        m.vertices.extend([[0.,0.,z as f64],[2.,0.,z as f64],[0.,2.,z as f64]]);
        m.faces.push([i,i+1,i+2]);
    }
    let l = [0.5,0.5,4.75,0.,0.,-1., 0.5,0.5,4.5,0.,0.,-1.];
    assert_eq!(proximite::rayons(&m,&l,20.).unwrap(),
        [5.,0.5,0.25,0.25,-0.25, 4.,0.5,0.25,0.25,0.5]);
}

fn triangle(v:[[f64;3];3])->Mesh { Mesh {vertices:v.into(),faces:vec![[0,1,2]]} }

fn check(target:&Mesh, source:&Mesh, expected:&[[f64;5]]) {
    let output = correspondances(target,source).unwrap();
    assert_eq!(output.len(),target.vertices.len()*5);
    assert_eq!(expected.len(),target.vertices.len());
    for ((row,&p),wanted) in output.chunks_exact(5).zip(&target.vertices).zip(expected) {
        for (x,y) in row.iter().zip(wanted) { assert!((x-y).abs()<1e-10,"{row:?} ≠ {wanted:?}"); }
        assert!(row[1..4].iter().all(|w| (0.0..=1.0).contains(w)));
        assert!((row[1..4].iter().sum::<f64>()-1.).abs()<1e-15);
        let v = source.faces[row[0] as usize].map(|i| source.vertices[i]);
        let d = (0..3).map(|k| {
            let q: f64 = (0..3).map(|i| row[1+i]*v[i][k]).sum();
            (p[k]-q).powi(2)
        }).sum::<f64>().sqrt();
        assert!((row[4]-d).abs()<1e-10,"{row:?}, {d}");
    }
}

#[test]
fn interieur_arete_et_sommet() {
    let source=triangle([[0.,0.,0.],[4.,0.,0.],[0.,4.,0.]]);
    let target=triangle([[1.,2.,-3.],[3.,3.,1.],[-1.,-2.,2.]]);
    check(&target,&source,&[[0.,0.25,0.25,0.5,3.],[0.,0.,0.5,0.5,3_f64.sqrt()],
                            [0.,1.,0.,0.,3.]]);
}

#[test]
fn indice_original_apres_partition_du_bvh() {
    let mut source=Mesh{vertices:vec![],faces:vec![]};
    for x in [80.,20.,30.,70.,0.,100.,40.,90.,10.,60.,50.] {
        let i=source.vertices.len();
        source.vertices.extend([[x,0.,0.],[x+2.,0.,0.],[x,2.,0.]]);
        source.faces.push([i,i+1,i+2]);
    }
    let target=triangle([[50.5,0.5,1.],[0.5,0.5,2.],[80.5,0.5,3.]]);
    check(&target,&source,&[[10.,0.5,0.25,0.25,1.],[4.,0.5,0.25,0.25,2.],
                            [0.,0.5,0.25,0.25,3.]]);
}

#[test]
fn triangle_vertical_tres_effile() {
    let h=2_f64.powi(-30);
    let source=triangle([[100.,0.,0.],[100.,1.,0.],[100.,1.,h]]);
    let target=triangle([[106.,0.5,h*0.25],[101.,0.,0.],[98.,1.,h]]);
    check(&target,&source,&[[0.,0.5,0.25,0.25,6.],[0.,1.,0.,0.,1.],[0.,0.,0.,1.,2.]]);
}

#[test]
fn erreurs_de_geometrie_et_plafonds_cumules() {
    let good=triangle([[0.,0.,0.],[0.,1.,0.],[1.,0.,0.]]);
    let mut bad=triangle([[0.,0.,0.],[1.,1.,0.],[2.,2.,0.]]);
    assert!(correspondances(&good,&bad).is_err());
    assert!(correspondances(&bad,&good).is_err());
    bad.faces[0][2]=5;
    assert!(correspondances(&good,&bad).is_err());
    for x in [f64::NAN,f64::INFINITY,1e6+1.] {
        let invalid=triangle([[0.,0.,0.],[0.,1.,0.],[1.,x,0.]]);
        assert!(correspondances(&invalid,&good).is_err());
    }
    let too_many=Mesh{vertices:vec![[0.;3];299_998],faces:vec![]};
    assert!(correspondances(&too_many,&good).unwrap_err().contains("cumulé"));
    let too_many=Mesh{vertices:vec![],faces:vec![[0;3];200_000]};
    assert!(correspondances(&good,&too_many).unwrap_err().contains("cumulé"));
}


#[test]
fn triangle_minuscule_avec_carre_de_norme_sous_normal() {
    let source=triangle([[0.,0.,0.],[1e-160,0.,0.],[0.,1.,0.]]);
    let target=triangle([[0.,0.25,1.],[0.5e-160,-1.,0.],[1e-160,0.,1.]]);
    check(&target,&source,&[[0.,0.75,0.,0.25,1.],[0.,0.5,0.5,0.,1.],[0.,0.,1.,0.,1.]]);
}

#[test]
fn recherche_pathologique_bornee() {
    let repeated = |points:[[f64;3];3]| {
        let mut mesh=Mesh{vertices:vec![],faces:vec![]};
        for _ in 0..800 {
            let i=mesh.vertices.len();
            mesh.vertices.extend(points);
            mesh.faces.push([i,i+1,i+2]);
        }
        mesh
    };
    let source=repeated([[0.,0.,1.],[0.,1.,0.],[1.,0.,0.]]);
    let target=repeated([[0.1,0.1,0.1],[0.2,0.1,0.1],[0.1,0.2,0.1]]);
    assert!(correspondances(&target,&source).unwrap_err().contains("budget de recherche"));
}
