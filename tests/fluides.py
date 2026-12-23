"""Contrôle les solides exportés par les deux simulations natives de Galbe."""
import json
from math import isclose
from pathlib import Path
import subprocess
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from meshes import inspect


def cli(fmt, recette, succes=True):
    resultat = subprocess.run([sys.argv[1], fmt, *map(str, recette)],
                              stdin=subprocess.DEVNULL, capture_output=True,
                              encoding="utf-8", timeout=90)
    if succes:
        assert resultat.returncode == 0, (recette, resultat.stderr)
    else:
        assert resultat.returncode == 2 and resultat.stderr and not resultat.stdout, recette
    return resultat.stdout


def verifier_obj(recette, euler=None):
    obj = cli("obj", recette)
    sommets, volume = inspect("obj", obj, euler)
    stats = json.loads(cli("stats", recette))
    assert stats["sommets"] == len(sommets) and stats["triangles"] == obj.count("\nf "), stats
    assert (stats["bords"], stats["conflits"], stats["degeneres"]) == (0, 0, 0), stats
    assert isclose(stats["volumeSigneMm3"], volume, rel_tol=1e-10), stats
    return obj, sommets, volume


def main():
    bassin = ["liquide", 24, 120, 8, 80, 3, 2000, -20, 10, 4]
    precedent = None
    for pose in range(9):
        recette = [*bassin, pose]
        obj, sommets, volume = verifier_obj(recette, 2)
        attendu = 19200 + min(1, pose / 4) * 2000
        assert isclose(volume, attendu, rel_tol=1e-10), (pose, volume, attendu)
        assert obj != precedent, pose
        precedent = obj
        if pose == 0:
            assert {z for x, y, z in sommets} == {0, 3}
    assert cli("obj", recette) == obj
    _, volume_stl = inspect("stl", cli("stl", recette), 2)
    assert isclose(volume_stl, volume, rel_tol=1e-10)

    panache = ["fumee", 32, 30, 80, 0.06, 0.01, 0, 0.85, 0.12, 17]
    obj, sommets, volume = verifier_obj(panache)
    assert all(abs(x) < 40 and abs(y) < 40 and 0 <= z < 80 for x, y, z in sommets)
    assert max(z for x, y, z in sommets) > 50
    assert cli("obj", panache) == obj
    assert cli("obj", [*panache[:-1], 18]) != obj
    _, volume_stl = inspect("stl", cli("stl", panache))
    assert isclose(volume_stl, volume, rel_tol=1e-10)

    liquide = [*bassin, 0]
    for base, erreurs in [
        (liquide, [(1, 5), (1, 49), (2, 0), (2, 119), (3, 0), (3, 9), (4, 0),
                   (5, 0), (6, -1), (7, -41), (8, 41), (9, 0), (10, -1),
                   (10, 9), (10, "0.5")]),
        (panache, [(1, 11), (1, 49), (2, 0), (2, 300), (3, 0), (4, "NaN"),
                   (5, "inf"), (7, -0.1), (7, 1.1), (8, 0), (9, -1), (9, 2**32)]),
    ]:
        for index, valeur in erreurs:
            invalide = base.copy()
            invalide[index] = valeur
            cli("obj", invalide, False)
        cli("stats", base[:-1], False)
        cli("stl", [*base, "surplus"], False)
    print("Bassin aux neuf poses et panache vérifiés en OBJ, STL et stats.")


if __name__ == "__main__":
    main()
