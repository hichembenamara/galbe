"""Vérifie les surfaces paramétriques via le CLI Galbe."""
import math
import json
from pathlib import Path
import subprocess
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from meshes import inspect, parse


def main():
    cli = str(Path(sys.argv[1]).resolve())

    def run(recipe, fmt="obj", cells=36):
        return subprocess.run([cli, fmt, str(cells)], input=recipe,
                              encoding="utf-8", capture_output=True, timeout=30)

    angle = math.tau / 12
    unit_area = 6 * math.sin(angle)
    cases = [
        ("@ pignon 18 2 4 5 3", 1152, 0, None),
        ("@ pignon 48 1 4 6 1", 1536, 0, None),
        # Cylindre fermé par deux disques, cône avec pointe et bicone à deux pôles.
        ("@ tour 12 3 2 3 0", 48, 2, unit_area * 9 * 2),
        ("@ tour 12 2 0 0 3", 24, 2, unit_area * 4),
        ("@ tour 12 0 3 2 0 0 -3", 24, 2, unit_area * 8),
        # Contour radial explicitement fermé, avec trou sur l’axe.
        ("@ tour 12 1 0 3 0 3 2 1 2 1 0", 96, 0, unit_area * 8 * 2),
        # Contour horaire concave et point collinéaire conservé sur une arête.
        ("@ extrude 2 0 0 0 3 1 3 1 1 3 1 3 0 2 0 0 0", 24, 2, 10),
        ("@ tube 2 12 2 -1 4 5 3 16", 48, 2, unit_area * 4 * 13),
        ("@ tube 0.25 12 0 0 0 4 0 0 4 3 0 4 3 4", 96, 2, None),
        ("@ bezier 1 12 6 0 0 0 2 0 0 4 0 0 6 0 0 8 0 0 10 0 0 12 0 0", 312, 2, unit_area * 12),
        ("@ bezier 0.5 12 8 0 0 0 3 0 0 4 3 0 5 4 4", 216, 2, None),
        ("@ ico 12 1", 20, 2, None),
        ("@ ico 12 4", 1280, 2, None),
        ("@ vis 16 3 5 6 0 7 0 7 1 6 1", 388, 2, None),
        ("@ vis 8 1 -4 5 1 6 0 7 1", 50, 2, None),
    ]
    for recipe, triangles, euler, expected in cases:
        result = run(recipe)
        assert result.returncode == 0, (recipe, result.stderr)
        vertices, volume = inspect("obj", result.stdout, euler)
        assert len(vertices) == triangles // 2 + euler
        if recipe.startswith("@ ico"):
            assert all(abs(math.hypot(*p)-12) < 1e-10 for p in vertices)
        assert result.stdout.count("\nf ") == triangles
        if expected is not None:
            assert math.isclose(volume, expected, rel_tol=1e-10), (recipe, volume, expected)
        repeat = run("\ufeff# profil\r\n" + recipe + " # mm\r\n", cells=96)
        assert repeat.returncode == 0 and repeat.stdout == result.stdout, recipe
        stl = run(recipe, "stl")
        assert stl.returncode == 0, (recipe, stl.stderr)
        _, real = inspect("stl", stl.stdout, euler)
        assert math.isclose(volume, real, rel_tol=1e-10), recipe
        rapport = json.loads(run(recipe,"stats").stdout)
        assert rapport["euler"] == euler and rapport["triangles"] == triangles
        assert rapport["bords"] == rapport["conflits"] == rapport["degeneres"] == 0
        assert math.isclose(rapport["volumeSigneMm3"], volume, rel_tol=1e-10)
        assert rapport["min"] == list(map(min, zip(*vertices)))
        assert rapport["max"] == list(map(max, zip(*vertices)))

    grid, faces, _ = parse("obj", run("@ grille 4 6 30 20").stdout)
    assert len(grid) == 24 and len(faces) == 30
    stats = json.loads(run("@ grille 4 6 30 20","stats").stdout)
    assert stats['volumeSigneMm3'] is None and stats['bords'] == 16 and stats['euler'] == 1
    assert math.isclose(stats['aireMm2'], 600)
    assert grid[0] == (-15, -10, 0) and grid[-1] == (15, 10, 0)
    for a,b,c in faces:
        x,y,_ = grid[a]
        assert math.isclose((grid[b][0]-x)*(grid[c][1]-y)-(grid[c][0]-x)*(grid[b][1]-y), 40)
    limit = run("@ tour 100000 2 0 0 3")
    assert limit.returncode == 0 and limit.stdout.count("\nf ") == 200000, limit.stderr

    invalid = [
        ("@ pignon 17 2 4 5 3", "18 à 256"),
        ("@ pignon 18 1 4 8 3", "alésage"),
        ("@ pignon 18 2 0 5 3", "dimensions"),
        ("@ pignon 18 2 4 0 3", "dimensions"),
        ("@ pignon 18 2 4 5 13", "segments"),
        ("@ pignon 18 2 4 5 3 6", "cinq paramètres"),
        ("@ ico 2 8", "niveau"),
        ("@ vis 32 4 1 8 0 9 0 9 2 8 2", "pas insuffisant"),
        ("@ vis 200000 200000 1 2 0 4 0 4 1", "200 000"),
        ("@ grille 200000 200000 1 1", "triangles"),
        ("@ tour 2 2 0 0 3", "entier hors limites"),
        ("@ tour 12.5 2 0 0 3", "entier attendu"),
        ("@ tour 12 NaN 0 0 3", "nombre non fini"),
        ("@ tour 12 -1 0 1 2", "rayon négatif"),
        ("@ tour 12 2 0 0 1 2 2", "pôle hors"),
        ("@ tour 12 3 0 3 0", "contour"),
        ("@ tour 12 2 0 0 3 8", "coordonnées incomplètes"),
        ("@ tour 100001 2 0 0 3", "200 000 triangles maximum"),
        ("@ extrude 0 0 0 1 0 1 1", "hauteur positive"),
        ("@ extrude 2 0 0 3 3 0 3 3 0", "contour auto-intersecté"),
        ("@ extrude 2 0 0 1 0 1 0 1 1", "arête dégénérée"),
        ("@ tube inf 12 0 0 0 1 1 1", "nombre non fini"),
        ("@ tube 1 12 0 0 0 0 0 0", "direction dégénérée"),
        ("@ tube 1 12 0 0 0 2 0 0 1 0 0", "demi-tour"),
        ("@ tube 3 12 0 0 0 2 0 0 2 2 0", "rayon trop grand"),
        ("@ bezier 1 12 8 0 0 0 2 0 0 4 0 0", "3n+1"),
        ("@ bezier 1 12 99999 0 0 0 2 0 0 4 0 0 5 0 0", "200 000 triangles maximum"),
        ("@ inconnu 1", "forme inconnue"),
        ("@ tube 1 12 0 0 0 1 0 0\n+ sphere 0 0 0 1", "une seule commande"),
        ("@ tube 1 12 0 0 0 1 0 0\n@ tour 12 2 0 0 3", "une seule commande"),
    ]
    for recipe, message in invalid:
        result = run(recipe)
        assert result.returncode == 2 and not result.stdout and message in result.stderr, (recipe, result.stderr)
    print(f"{len(cases)} profils OBJ et STL, plafond à 200 000 triangles, {len(invalid)} rejets")


if __name__ == "__main__":
    main()
