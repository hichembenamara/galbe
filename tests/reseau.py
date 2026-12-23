"""Vérifie les réseaux et transformations via le CLI Galbe."""
import math
from pathlib import Path
import subprocess
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from meshes import inspect


def main():
    cli = str(Path(sys.argv[1]).resolve())
    profil = "@ extrude 2 0 0 2 0 0 1"

    def run(recipe, fmt="obj"):
        return subprocess.run([cli, fmt, "24"], input=recipe, encoding="utf-8",
                              capture_output=True, timeout=30)

    def lire(recipe, fmt, euler):
        result = run(recipe, fmt)
        assert result.returncode == 0, (recipe, result.stderr)
        vertices, volume = inspect(fmt, result.stdout, euler)
        return vertices, volume, result.stdout

    def comparer(vertices, expected):
        assert len(vertices) == len(expected)
        assert all(math.dist(a, b) < 1e-10 for a, b in zip(vertices, expected))

    base, volume, obj = lire(profil, "obj", 2)
    triangles = obj.count("\nf ")
    cas = [
        ("! ligne 3 10 -3 1", 3, 1, [
            (x + 10*i, y - 3*i, z + i) for i in range(3) for x, y, z in base]),
        ("! deplacer 8 0 0\n! radial 4 -90 0", 4, 1,
         [(x+8, y, z) for x, y, z in base] + [(y, -x-8, z) for x, y, z in base]
         + [(-x-8, -y, z) for x, y, z in base] + [(-y, x+8, z) for x, y, z in base]),
        ("! radial 4 120 4", 4, 1, [
            (x*math.cos(i*math.tau/3) - y*math.sin(i*math.tau/3),
             x*math.sin(i*math.tau/3) + y*math.cos(i*math.tau/3), z + 4*i)
            for i in range(4) for x, y, z in base]),
        ("! miroir x 5", 2, 1, base + [(10-x, y, z) for x, y, z in base]),
        ("! miroir y 5", 2, 1, base + [(x, 10-y, z) for x, y, z in base]),
        ("! miroir z 5", 2, 1, base + [(x, y, 10-z) for x, y, z in base]),
        ("! echelle 2 3 4\n! tourner 90 90 90\n! deplacer -10 3 7", 1, 24, [
            (4*z-10, 3*y+3, -2*x+7) for x, y, z in base]),
        ("! transformer 1 2 3 2 3 4 0 0 90 5 -2 1", 1, 24, [
            (6-3*(y-2), 2*(x-1), 4+4*(z-3)) for x, y, z in base]),
        ("! ligne 2 10 0 0\n! miroir x 13", 4, 1, [
            (sign*x+offset, y, z) for sign, offset in [(1, 0), (1, 10), (-1, 26), (-1, 16)]
            for x, y, z in base]),
    ]
    for action, n, facteur, expected in cas:
        recipe = profil + "\n" + action
        vertices, real, output = lire(recipe, "obj", 2*n)
        comparer(vertices, expected)
        assert output.count("\nf ") == n*triangles
        assert math.isclose(real, volume*n*facteur, rel_tol=1e-10), recipe
        _, real_stl, _ = lire(recipe, "stl", 2*n)
        assert math.isclose(real_stl, real, rel_tol=1e-10), recipe

    csg = "+ box 0 0 0 6 6 6 0\n- sphere 0 0 0 1"
    base, volume, obj = lire(csg, "obj", 4)
    vertices, real, output = lire("\ufeff# réseau CSG\r\n" + csg + "\r\n\r\n ! ligne 2 15 0 0 # mm\r\n", "obj", 8)
    comparer(vertices, base + [(x+15, y, z) for x, y, z in base])
    assert output.count("\nf ") == 2*obj.count("\nf ")
    assert math.isclose(real, 2*volume, rel_tol=1e-10)

    plafond = run("@ tour 50000 2 0 0 3\n! ligne 2 10 0 0")
    assert plafond.returncode == 0 and plafond.stdout.count("\nf ") == 200000, plafond.stderr
    invalides = [
        ("! ligne 1 1 0 0", "nombre de copies hors limites"),
        ("! ligne 200001 1 0 0", "nombre de copies hors limites"),
        ("! ligne 2.5 1 0 0", "nombre entier de copies"),
        ("! ligne 2 0 -0 0", "pas de ligne nul"),
        ("! ligne 2 1 0", "paramètres de réseau"),
        ("! radial 3 360 0", "copies radiales superposées"),
        ("! radial 5 90 0", "copies radiales superposées"),
        ("! radial 3 120 NaN", "nombre non fini"),
        ("! miroir a 0", "axe de miroir"),
        ("! miroir x inf", "nombre non fini"),
        ("! echelle -1 1 1", "échelles strictement positives"),
        ("! echelle 1 0 1", "échelles strictement positives"),
        ("! echelle 1e308 1 1", "coordonnées transformées non finies"),
        ("! deplacer 1e20 0 0", "triangle dégénéré"),
        ("! tourner 0 0 0 90", "paramètres de réseau"),
        ("! transformer 1 2 3 0 1 1 0 0 90 5 -2 1", "échelles strictement positives"),
        ("! transformer 1 2 3 1 1 1 0 NaN 90 5 -2 1", "nombre non fini"),
        ("! transformer 1 2 3 1 1 1 0 0 90 5 -2", "paramètres de réseau"),
        ("! inconnu", "paramètres de réseau"),
    ]
    for action, message in invalides:
        result = run(profil + "\n" + action)
        assert result.returncode == 2 and not result.stdout and message in result.stderr, (action, result.stderr)
    result = run("@ tour 50001 2 0 0 3\n! ligne 2 10 0 0")
    assert result.returncode == 2 and not result.stdout and "200 000 triangles maximum" in result.stderr

    print(f"{len(cas)} réseaux OBJ et STL, réseau sur CSG, plafond à 200 000 triangles, {len(invalides)+1} rejets")


if __name__ == "__main__":
    main()
