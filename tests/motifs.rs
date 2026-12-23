mod motifs;

use motifs::cuire;

fn graphe(lignes: &[&[f64]]) -> Vec<f64> {
    let mut p = vec![0.0;12*lignes.len()];
    for (i,ligne) in lignes.iter().enumerate() {
        p[12*i..12*i+ligne.len()].copy_from_slice(ligne);
    }
    p
}

#[test]
fn operations_et_cartes_en_lumiere_lineaire() {
    let p = graphe(&[
        &[0.,0.25], &[0.,0.75], &[0.,0.5], &[4.,0.,1.,2.], &[5.,3.,1.],
        &[6.,4.,0.75,0.25], &[7.,5.,5.], &[8.,3.,5.,6.,8.,0.,255.,32.,255.,0.,32.],
    ]);
    let cartes = cuire(5,3,&p).unwrap();
    assert_eq!(cartes.len(),135);
    for (carte,rvb) in cartes.chunks_exact(45).zip([[188,188,32],[255,191,255],[128,128,255]]) {
        assert!(carte.chunks_exact(3).all(|c| c == rvb));
    }
    let mut p = p;
    p[7*12+2] = 6.0;
    assert_eq!(cuire(2,2,&p).unwrap()[13],255);
}

#[test]
fn pixels_centres_modulation_et_normales_rebouclees() {
    for axe in 0..2 {
        let p = graphe(&[
            &[0.,0.25], &[3.,(axe==0) as u8 as f64,(axe==1) as u8 as f64,0.125,0.,-1.],
            &[8.,1.,1.,1.,2.,0.,0.,0.,255.,255.,255.],
        ]);
        let cartes = cuire(4,4,&p).unwrap();
        for y in 0..4 {
            for x in 0..4 {
                let j = 3*(y*4+x);
                let (r,n) = if axe == 0 { ([128,255,128,0][x],[37,128,218,128][x]) }
                             else { ([0,128,255,128][y],[128,218,128,37][y]) };
                assert_eq!(cartes[48+j+1],r);
                assert_eq!(cartes[96+j+axe],n);
                assert_eq!(cartes[96+j+1-axe],128);
                assert_eq!(cartes[96+j+2],if n == 128 {255} else {218});
            }
        }
    }
}

#[test]
fn champs_periodiques_de_reference() {
    let sortie = [8.,0.,0.,0.,1.];
    let (w,h) = (9,7);
    for op in [1.0,2.0] {
        let freq = if op == 1.0 { 2.0 } else { 1.0 };
        let mut p = graphe(&[&[op,freq,0.],&sortie]);
        let cartes = cuire(w,h,&p).unwrap();
        for y in 0..h {
            for x in 0..w {
                let u = (x as f64+0.5)/w as f64;
                let v = 1.0-(y as f64+0.5)/h as f64;
                let attendu = if op == 1.0 {
                    // Poids de l'indice 1 pour chaque axe d'une grille périodique 2×2.
                    let poids = |t: f64| { let d = 2.0*t.min(1.0-t); d*d*(3.0-2.0*d) };
                    let (a,b) = (poids(u),poids(v));
                    (a*(1.0-b)*1834104592.0+(1.0-a)*b*3298878556.0+a*b*857305552.0)/4294967296.0
                } else {
                    // À fréquence un, un seul site et ses copies sur le tore.
                    let dv = (v-2258784160.0/4294967296.0).abs();
                    (u.min(1.0-u).powi(2)+dv.min(1.0-dv).powi(2)).sqrt()
                };
                assert_eq!(cartes[3*(w*h+y*w+x)+1],(255.0*attendu).round() as u8);
            }
        }
        assert_eq!(cartes,cuire(w,h,&p).unwrap());
        p[2] = u32::MAX as f64;
        assert_ne!(cartes,cuire(w,h,&p).unwrap());
    }
}

#[test]
fn refus_des_graphes_invalides_et_des_depassements() {
    let sortie = [8.,0.,0.,0.,8.,0.,0.,0.,255.,255.,255.];
    let p = graphe(&[&[0.,0.],&sortie]);
    for (w,h) in [(0,2),(2,1),(1025,2),(2,usize::MAX)] { assert!(cuire(w,h,&p).is_err()); }
    for p in [&[][..],&p[..12],&p[..23]] { assert!(cuire(2,2,p).is_err()); }
    for (index,valeur) in [(0,8.),(0,0.5),(1,-0.01),(2,1e-300),(12,0.),(13,1.),
                           (14,-1.),(15,0.5),(16,8.01),(17,0.5),(22,256.),(23,f64::NAN)] {
        let mut q = p.clone(); q[index] = valeur; assert!(cuire(2,2,&q).is_err());
    }
    for ligne in [&[1.,0.5,0.][..],&[2.,129.,0.],&[2.,1.,4294967296.],&[1.,1.,1.2],
                  &[3.,0.,0.,0.,1.,0.],&[3.,0.,-129.,0.,0.,1.],&[3.,0.,0.,17.,0.,1.],
                  &[3.,0.,0.,0.,0.,-17.],&[4.,0.,0.,1.],&[5.,0.,1.],&[6.,0.,0.5,0.5],
                  &[6.,0.,0.,1.1],&[7.,1.,0.],&[12.]] {
        assert!(cuire(2,2,&graphe(&[&[0.,1.],ligne,&sortie])).is_err());
    }
    let mut q = vec![0.;64*12]; q.extend_from_slice(&p[12..]);
    assert!(cuire(2,2,&q).is_ok());
    assert!(cuire(1024,1024,&q).is_err());
    q.splice(0..0,[0.;12]); assert!(cuire(2,2,&q).is_err());
}
