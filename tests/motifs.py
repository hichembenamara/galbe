"""Contrôle du flux RGB brut produit par la commande Rattle."""
import subprocess
import sys

def lancer(lignes, w=13, h=7, accepte=True):
    p = subprocess.run([sys.argv[1], "matiere", str(w), str(h)], input=lignes.encode(),
                       capture_output=True, timeout=15)
    if accepte:
        assert p.returncode == 0 and len(p.stdout) == w*h*9, p.stderr
    else:
        assert p.returncode and not p.stdout and p.stderr
    return p.stdout

def ligne(*valeurs):
    return " ".join(map(str, (*valeurs, *([0]*(12-len(valeurs)))))) + "\n"

gris = ligne(0, .5) + ligne(8, 0, 0, 0, 5, 0, 0, 0, 255, 255, 255)
assert lancer(gris) == b"".join(bytes(c)*91 for c in [(188,188,188), (255,128,255), (128,128,255)])
vagues = ligne(1, 3, 5) + ligne(2, 4, 97) + ligne(3, 2, 4, .1, 0, .4) + ligne(8, 0, 1, 2, 2, 5, 61, 93, 220, 203, 24)
a = lancer(vagues)
assert a == lancer(vagues) and a != lancer(vagues.replace("97", "98"))
for erreur in ("", "1 2 3\n", gris+"0\n", ligne(0, "nan")+gris, ligne(4,0,0,0)+gris,
               ligne(1,3,7,9)+gris, ligne(0,1)*65+gris, " "*32769+gris):
    lancer(erreur, accepte=False)
for w, h in ((0,3),(1025,4),(1,8),(2,-2)):
    lancer(gris, w, h, False)
print("Matières Rattle, cartes RVB, déterminisme et refus sans sortie partielle.")
