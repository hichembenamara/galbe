mod panorama;

use panorama::decoder;

const ENTETE: &str = "#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 4 +X 8\n";

fn fichier(entete: &str, pixels: &[u8]) -> Vec<u8> {
    [entete.as_bytes(), pixels].concat()
}

#[test]
fn brut_lineaire_oriente_et_borne() {
    let mut brut = [128, 64, 32, 129].repeat(32);
    brut[..4].copy_from_slice(&[0, 0, 1, 1]);
    brut[4..8].copy_from_slice(&[255, 128, 64, 0]);
    brut[124..].copy_from_slice(&[128, 0, 0, 145]);
    let entete = ENTETE.replace("#?RADIANCE", "#?RGBE\n# essai").replace('\n', "\r\n");
    let (w, h, rgb) = decoder(&fichier(&entete, &brut)).unwrap();
    assert_eq!((w, h, rgb.len()), (8, 4, 96));
    assert_eq!(&rgb[..6], &[0., 0., f32::from_bits(1 << 14), 0., 0., 0.]);
    for pixel in rgb[6..93].chunks_exact(3) { assert_eq!(pixel, [1., 0.5, 0.25]); }
    assert_eq!(&rgb[93..], &[65536., 0., 0.]);
    for pixel in [[0, 129, 0, 145], [0, 0, 1, 255], [1, 1, 1, 2]] {
        brut[124..].copy_from_slice(&pixel);
        assert!(decoder(&fichier(&entete, &brut)).is_err());
    }
}

#[test]
fn rle_paquets_par_canal_et_coordonnees() {
    let mut rle = Vec::new();
    let mut attendu = Vec::new();
    for y in 0..4 {
        rle.extend([2, 2, 0, 8, 3, 0, 1, 2, 133, 3, 136, y, 136, 17, 136, 136]);
        for x in 0..8 {
            attendu.extend([x.min(3) as f32, f32::from(y), 17.0]);
        }
    }
    let hdr = fichier(ENTETE, &rle);
    assert_eq!(decoder(&hdr).unwrap().2, attendu);
    for fin in 0..hdr.len() { assert!(decoder(&hdr[..fin]).is_err()); }
    for (indice, valeur) in [(3, 9), (4, 0), (4, 9), (8, 134)] {
        let mut mauvais = rle.clone();
        mauvais[indice] = valeur;
        assert!(decoder(&fichier(ENTETE, &mauvais)).is_err());
    }
    rle.push(0);
    assert!(decoder(&fichier(ENTETE, &rle)).is_err());
}

#[test]
fn rle_litteral_de_128_et_largeur_maximale() {
    let mut ligne = vec![2, 2, 4, 0];
    for canal in [135, 120, 10, 136] {
        for _ in 0..8 {
            ligne.push(128);
            ligne.extend([canal; 128]);
        }
    }
    let hdr = fichier(&ENTETE.replace("-Y 4 +X 8", "-Y 512 +X 1024"), &ligne.repeat(512));
    let (w, h, rgb) = decoder(&hdr).unwrap();
    assert_eq!((w, h, rgb.len()), (1024, 512, 3*1024*512));
    assert!(rgb.chunks_exact(3).all(|p| p == [135., 120., 10.]));
}

#[test]
fn refus_des_entetes_et_dimensions_invalides() {
    let brut = [128, 0, 0, 128].repeat(32);
    for (avant, apres) in [
        ("#?RADIANCE", "#?HDR"),
        ("FORMAT=32-bit_rle_rgbe\n", ""),
        ("FORMAT=", "FORMAT=32-bit_rle_rgbe\nFORMAT="),
        ("32-bit_rle_rgbe", "32-bit_rle_xyze"),
        ("-Y 4 +X 8", "+Y 4 -X 8"),
        ("-Y 4 +X 8", "-Y 4 +X 8 9"),
        ("-Y 4 +X 8", "-Y 3 +X 6"),
        ("-Y 4 +X 8", "-Y 4 +X 9"),
        ("-Y 4 +X 8", "-Y 5 +X 8"),
        ("-Y 4 +X 8", "-Y 513 +X 1026"),
        ("-Y 4 +X 8", "-Y 184467440737095516150 +X 8"),
    ] {
        assert!(decoder(&fichier(&ENTETE.replace(avant, apres), &brut)).is_err());
    }
    let entete_long = ENTETE.replace("FORMAT=", &format!("#{}\nFORMAT=", "x".repeat(8192)));
    assert!(decoder(&fichier(&entete_long, &brut)).is_err());
    let mut hdr = fichier(ENTETE, &brut);
    assert!(decoder(&hdr[..hdr.len()-1]).is_err());
    hdr.push(0);
    assert!(decoder(&hdr).is_err());
    hdr.resize(4*1024*1024+1, 0);
    assert!(decoder(&hdr).unwrap_err().contains("4 Mio"));
}
