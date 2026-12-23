"""Vérifie le loft de sections elliptiques via le CLI Galbe."""
import json
import math
from pathlib import Path
import subprocess
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from meshes import inspect


def main():
    cli = str(Path(sys.argv[1]).resolve())

    def run(recipe, fmt="obj", cells=36):
        return subprocess.run([cli, fmt, str(cells)], input=recipe,
                              encoding="utf-8", capture_output=True, timeout=30)

    aire = 6 * math.sin(math.tau / 12) * 2 * 3
    cases = [
        ("@ sections 3 2 -3 0 2 3 2 -3 5 2 3", 12,
         1.5 * math.sin(math.tau / 3) * 2 * 3 * 5),
        ("@ sections 12 -5 -3 -2 2 3 1 4 2 4 6 6 2 8 1 1.5", 72,
         aire * (4 * (1 + 2 + 4) + 6 * (4 + 1 + .25)) / 3),
        # Les aires successives du loft triangulé sont 12, 14 à mi-hauteur, puis 10.
        ("@ sections 4 0 0 0 2 3 10 -6 5 5 1", 16, 5 * (12 + 4 * 14 + 10) / 6),
    ]
    for recipe, triangles, expected in cases:
        for fmt in ("obj", "stl"):
            result = run(recipe, fmt)
            assert result.returncode == 0, (recipe, result.stderr)
            vertices, volume = inspect(fmt, result.stdout, 2)
            assert len(vertices) == triangles // 2 + 2
            assert math.isclose(volume, expected, rel_tol=1e-10), (recipe, volume, expected)
            repeat = run("\ufeff# sections\r\n" + recipe + " # mm\r\n", fmt, cells=96)
            assert repeat.returncode == 0 and repeat.stdout == result.stdout, recipe
        rapport = json.loads(run(recipe, "stats").stdout)
        assert rapport["euler"] == 2 and rapport["triangles"] == triangles
        assert rapport["bords"] == rapport["conflits"] == rapport["degeneres"] == 0
        assert math.isclose(rapport["volumeSigneMm3"], volume, rel_tol=1e-10)

    assert rapport["min"] == [-2, -7, 0] and rapport["max"] == [15, 3, 5]
    limite = run("@ sections 50000 0 0 0 1 1 0 0 1 1 1", "stats")
    assert limite.returncode == 0 and json.loads(limite.stdout)["triangles"] == 200000
    invalid = [
        ("@ sections 2 0 0 0 1 1 0 0 1 1 1", "entier hors limites"),
        ("@ sections 3.5 0 0 0 1 1 0 0 1 1 1", "entier attendu"),
        ("@ sections 3 0 0 0 1 1", "deux sections minimum"),
        ("@ sections 3 0 0 0 1 1 0 0 1 1", "coordonnées incomplètes"),
        ("@ sections 3 0 0 0 1 1 0 0 0 1 1", "strictement croissantes"),
        ("@ sections 3 0 0 0 1 1 0 0 -1 1 1", "strictement croissantes"),
        ("@ sections 3 0 0 0 0 1 0 0 1 1 1", "demi-axes strictement positifs"),
        ("@ sections 3 0 0 0 1 1 0 0 1 1 -1", "demi-axes strictement positifs"),
        ("@ sections 3 0 0 0 1 NaN 0 0 1 1 1", "nombre non fini"),
        ("@ sections 3 10001 0 0 1 1 0 0 1 1 1", "hors de"),
        ("@ sections 3 1 0 0 1e-30 1 0 0 1 1 1", "section dégénérée"),
        ("@ sections 50001 0 0 0 1 1 0 0 1 1 1", "200 000 triangles maximum"),
    ]
    for recipe, message in invalid:
        result = run(recipe)
        assert result.returncode == 2 and not result.stdout and message in result.stderr, (recipe, result.stderr)
    print(f"{len(cases)} lofts OBJ et STL, plafond à 200 000 triangles, {len(invalid)} rejets")


if __name__ == "__main__":
    main()
