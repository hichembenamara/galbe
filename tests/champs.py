"""Oracles analytiques du calcul de champ sur un carré ouvert."""
import json
import subprocess
import sys

plan = "v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nf 1 2 3\nf 1 3 4\n"
param = [1, 0, 0, 0, 2, 0, 0, 0, 2, 0, 1, 4]


def calcul(mode=1, entree=plan, fmt="stats", valeurs=param, refus=False):
    p = subprocess.run([sys.argv[1], fmt, "champ", str(mode), *map(str, valeurs[1:])],
                       input=entree, capture_output=True, text=True, timeout=30)
    if refus:
        assert p.returncode == 2 and p.stderr and not p.stdout, p
        return
    assert p.returncode == 0, p.stderr
    return json.loads(p.stdout)["valeurs"] if fmt == "stats" else p.stdout


assert calcul() == [0, .5, .5, 0]
assert calcul(valeurs=param[:9] + [2, 1, 4]) == [0, 1, 1, 0]
assert calcul(4, plan + "#champ 0 1 2 4\n#masque 1 .5 .5 0\n") == [0, .25, .5, 0]
assert calcul(2, valeurs=param[:4] + [0, 0, 1] + param[7:]) == [.5] * 4
double = plan + "---\n" + plan.replace(" 0\nv", " 1\nv").replace(" 0\nf", " 1\nf")
assert calcul(3, double) == [.5] * 4
assert [float(l.split()[3]) for l in calcul(fmt="obj").splitlines() if l.startswith("v ")] == [0, 2, 2, 0]
assert calcul(fmt="stl").count("facet normal") == 2
calcul(5, double, refus=True)
calcul(3, refus=True)
calcul(4, plan + "#champ 1 1 1\n", refus=True)
calcul(4, plan + "#champ 1 1 1 1 1\n", refus=True)
calcul(4, plan + "#champ NaN 0 0 0\n", refus=True)
calcul(1, plan + "#masque 1 -1 0 1\n", refus=True)
calcul(valeurs=param[:7] + [2] + param[8:], refus=True)
print("Champs natifs, déplacements, profils, surface ouverte et refus atomiques OK.")
