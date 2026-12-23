mod filtre;
#[test]
fn flux() {
    let a=[4.,0.,1.,0.,0.,1.,42.,1.];
    let b=[0.,0.,1.,0.,0.,1.,42.,1.];
    let mut p=[a,b].concat();
    let sortie=filtre::filtrer(&p,2,1,1.).unwrap();
    assert!((sortie[3]-0.5).abs()<1e-14 && (sortie[0]+sortie[3]-4.).abs()<1e-14);
    for (i,v) in [(7,2.),(7,0.),(6,43.),(5,-1.)] {
        p[8+i]=v;
        assert_eq!(filtre::filtrer(&p,2,1,1.).unwrap(),[4.,0.,1.,0.,0.,1.]);
        p[8+i]=b[i];
    }
    assert!(filtre::filtrer(&p,2,1,0.).is_err());
    assert!(filtre::filtrer(&p,1,1,1.).is_err());
    p[0]=f64::NAN;
    assert!(filtre::filtrer(&p,2,1,1.).is_err());
}
