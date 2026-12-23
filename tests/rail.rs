mod rail;
use rail::echantillonner;

const O: [f64;3] = [0.;3];
const DROITE: [[f64;3];4] = [O,O,O,[30.,40.,0.]];

fn proche(a: f64,b: f64,tol: f64) { assert!((a-b).abs()<tol,"{a} ≠ {b}"); }

fn ortho(r: &[f64;12]) {
    let (x,y,z) = (&r[3..6],&r[6..9],&r[9..12]);
    for v in [x,y,z] { proche(v.iter().map(|k| k*k).sum(),1.,5e-14); }
    for i in 0..3 {
        let (j,k) = ((i+1)%3,(i+2)%3);
        proche(x[j]*y[k]-x[k]*y[j],z[i],5e-14);
    }
}

#[test]
fn droite_poignees_nulles_intervalle_et_axe_projete() {
    for inverse in [false,true] {
        let mut points = DROITE;
        if inverse { points.reverse(); }
        let (reperes,l) = echantillonner(&points,61,[0.,1.,0.],0.,0.,1.).unwrap();
        proche(l,50.,1e-12);
        for (i,r) in reperes.iter().enumerate() {
            let f = (if inverse { 60-i } else { i }) as f64/60.;
            let signe = if inverse { -1. } else { 1. };
            for (v,w) in r.iter().zip([30.*f,40.*f,0.,-0.8,0.6,0.,0.,0.,signe,0.6*signe,0.8*signe,0.]) {
                proche(*v,w,1e-10);
            }
            ortho(r);
        }
    }
}

#[test]
fn torsion_signee_sur_verticale_et_zone_recoupee() {
    let points = [O,[0.,0.,1.],[0.,0.,2.],[0.,0.,9.]];
    for torsion in [360.,-90.,36000.] {
        let (reperes,l) = echantillonner(&points,3,O,torsion,0.25,0.75).unwrap();
        proche(l,9.,1e-13);
        for (r,f) in reperes.iter().zip([0.25,0.5,0.75]) {
            let (s,c) = (torsion*f).to_radians().sin_cos();
            for (a,b) in r.iter().zip([0.,0.,9.*f,c,s,0.,-s,c,0.,0.,0.,1.]) {
                proche(*a,b,1e-11);
            }
        }
    }
}

#[test]
fn abscisses_de_la_parabole_comparees_a_sa_primitive() {
    let points = [O,[20.,0.,0.],[40.,10.,0.],[60.,30.,0.]];
    let arc = |t: f64| 30.*(t*(1.+t*t).sqrt()+t.asinh());
    let (reperes,longueur) = echantillonner(&points,501,[0.,0.,1.],0.,0.,1.).unwrap();
    proche(longueur,arc(1.),1e-10);
    for (i,r) in reperes.iter().enumerate() {
        let t = r[0]/60.;
        proche(arc(t),i as f64/500.*longueur,1e-9);
        proche(r[1],30.*t*t,1e-11);
        proche(r[3],0.,1e-14);
        proche(r[5],1.,1e-14);
        proche(r[10]/r[9],t,1e-13);
        ortho(r);
    }
}

#[test]
fn transport_depuis_origine_independant_du_nombre_et_du_troncon() {
    let points = [O,[0.,0.,1.],[2.,4.,5.],[3.,5.,4.],
        [3.,5.,4.],[5.,7.,2.],[9.,1.,8.]];
    let (tout,l) = echantillonner(&points,257,O,-140.,0.,1.).unwrap();
    let (milieu,longueur) = echantillonner(&points,17,O,-140.,0.25,0.75).unwrap();
    assert_eq!(l,longueur);
    for (i,r) in milieu.iter().enumerate() { assert_eq!(r,&tout[64+8*i]); }
    let (sans_torsion,_) = echantillonner(&points,257,O,0.,0.,1.).unwrap();
    for r in &tout { ortho(r); }
    for v in sans_torsion.windows(2) {
        proche(v[0][3]*v[1][3]+v[0][4]*v[1][4]+v[0][5]*v[1][5],1.,0.015);
    }
}

#[test]
fn inflexion_verticale_sans_bascule() {
    let points = [O,[0.,2.,2.],[0.,-2.,4.],[0.,0.,6.]];
    let (r,_) = echantillonner(&points,513,O,0.,0.,1.).unwrap();
    for trame in r {
        proche(trame[3],1.,1e-14);
        proche(trame[4],0.,1e-14);
        proche(trame[5],0.,1e-14);
        ortho(&trame);
    }
}

#[test]
fn rejets_de_cuspides_raccords_demi_tours_et_segments_nuls() {
    for pts in [
        vec![O,[-1.,2.,0.],[-0.5,-0.5,0.],[1.5,1.5,0.]],
        vec![O,[1.,0.,0.],[-1.,0.,0.],[3.,0.,0.]],
        vec![O,O,O,[0.,3.,0.],[1.,3.,0.],[2.,3.,0.],[3.,3.,0.]],
        vec![O,O,O,[0.,3.,0.],[0.,2.,0.],[0.,1.,0.],[0.,-1.,0.]],
        vec![O,O,O,O,O,O,[2.,0.,0.]],
        vec![O,[1.,0.,0.],[1.,1.,0.],O],
    ] {
        assert!(echantillonner(&pts,2,O,0.,0.,1.).is_err(),"{pts:?}");
    }
    let mut pts = vec![O];
    pts.extend((1..=192).map(|i| [i as f64,0.,0.]));
    assert_eq!(echantillonner(&pts,4097,O,0.,0.,1.).unwrap().0.len(),4097);
    pts.extend([[193.,0.,0.];3]);
    assert!(echantillonner(&pts,2,O,0.,0.,1.).is_err());
}

#[test]
fn rejets_des_parametres_invalides() {
    for (n,axe,torsion,a,b) in [(1,O,0.,0.,1.),(4098,O,0.,0.,1.),(2,[3.,4.,0.],0.,0.,1.),
        (2,[f64::NAN,0.,0.],0.,0.,1.),(2,[1e7,0.,0.],0.,0.,1.),(2,O,36001.,0.,1.),
        (2,O,f64::NAN,0.,1.),(2,O,0.,0.5,0.5),(2,O,0.,-0.1,1.),(2,O,0.,0.5,0.4),
        (2,O,0.,0.,1.1),(2,O,0.,0.,f64::NAN)] {
        assert!(echantillonner(&DROITE,n,axe,torsion,a,b).is_err());
    }
    for points in [vec![],vec![O;3],vec![O;5],vec![O,O,O,[0.,0.,f64::NAN]],vec![O,O,O,[0.,0.,1e7]]] {
        assert!(echantillonner(&points,2,O,0.,0.,1.).is_err());
    }
}

#[test]
fn deux_virages_orthogonaux_transportent_x_vers_moins_z() {
    let points = [O,[0.,0.,1.],[0.,0.,2.],[1.,0.,2.],[2.,0.,2.],[3.,0.,2.],[3.,1.,2.]];
    let (r,_) = echantillonner(&points,2,O,0.,0.,1.).unwrap();
    let attendu = [3.,1.,2.,0.,0.,-1.,-1.,0.,0.,0.,1.,0.];
    for (&x,y) in r[1].iter().zip(attendu) { proche(x,y,1e-13); }
}
