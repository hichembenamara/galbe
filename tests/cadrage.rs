mod cadrage;

use cadrage::{ajuster, enveloppe};

#[test]
fn permutations_et_fusion_de_blocs() {
    let a = [5., -4., 2.];
    let b = [-2., 7., 4.];
    let c = [3., 1., -1.];
    let attendu = [5., 1., 5., -3., -1.];
    for ordre in [[a,b,c], [a,c,b], [b,a,c], [b,c,a], [c,a,b], [c,b,a]] {
        let points = ordre.concat();
        assert_eq!(enveloppe(&points, 2., 0.5).unwrap(), attendu);
        for coupe in [3, 6] {
            let g = enveloppe(&points[..coupe], 2., 0.5).unwrap();
            let d = enveloppe(&points[coupe..], 2., 0.5).unwrap();
            let fusion = [g[0].max(d[0]), g[1].min(d[1]), g[2].max(d[2]),
                          g[3].min(d[3]), g[4].min(d[4])];
            assert_eq!(fusion, attendu);
        }
    }
}

#[test]
fn optimum_horizontal_vertical_et_avance() {
    let cas = [
        ([-4., 1., 2., 8., 3., 2.], [2., 2., 4.]),
        ([1., -6., 1., 5., 4., 1.], [3., -1., 9.]),
        ([-2., 0., 8., 2., 0., 8.], [0., 0., -6.]),
        ([-4., 1., -3., 8., 3., -3.], [2., 2., 9.]),
    ];
    for (points, attendu) in cas {
        let (sx, sy) = (1., 0.5);
        let e = enveloppe(&points, sx, sy).unwrap();
        let [dx, dy, recul] = ajuster(e, sx, sy).unwrap();
        assert_eq!([dx, dy, recul], attendu);
        for p in points.chunks_exact(3) {
            assert!((p[0] - dx).abs() <= sx * (p[2] + recul));
            assert!((p[1] - dy).abs() <= sy * (p[2] + recul));
        }
        let moindre = recul - 0.0001;
        assert!(e[0] - sx * moindre > e[1] + sx * moindre ||
                e[2] - sy * moindre > e[3] + sy * moindre);
    }
}

#[test]
fn garde_de_profondeur_et_bornes_inclusives() {
    for z in [-1e9, -3., 0., 3., 1e9] {
        let e = enveloppe(&[12., -7., z], 1., 1.).unwrap();
        let [dx, dy, recul] = ajuster(e, 1., 1.).unwrap();
        assert_eq!([dx, dy], [12., -7.]);
        assert!(z + recul >= 0.01);
        assert!(z + recul.next_down() < 0.01);
    }
    let points = [1e9, -1e9, 1e9].repeat(300_000);
    let e = enveloppe(&points, 1000., 1000.).unwrap();
    assert!(ajuster(e, 1000., 1000.).is_ok());
}

#[test]
fn refus_des_entrees_et_du_recul_infini() {
    for p in [&[][..], &[1., 2.], &[0., 0., 0., 0.], &vec![0.; 900_003]] {
        assert!(enveloppe(p, 1., 1.).is_err());
    }
    for v in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY, 1e9+1., -1e9-1.] {
        for i in 0..3 {
            let mut p = [0.; 3];
            p[i] = v;
            assert!(enveloppe(&p, 1., 1.).is_err());
        }
    }
    for s in [0., -1., 1000.1, f64::NAN, f64::INFINITY] {
        for (sx, sy) in [(s, 1.), (1., s)] {
            assert!(enveloppe(&[0.; 3], sx, sy).is_err());
            assert!(ajuster([0.; 5], sx, sy).is_err());
        }
    }
    for i in 0..5 {
        for v in [f64::NAN, f64::INFINITY, f64::MAX] {
            let mut e = [0.; 5];
            e[i] = v;
            assert!(ajuster(e, 1., 1.).is_err());
        }
    }
    let pente = f64::from_bits(1);
    let e = enveloppe(&[-1., 0., 0., 1., 0., 0.], pente, 1.).unwrap();
    assert!(ajuster(e, pente, 1.).is_err());
}
