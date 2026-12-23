"""Tests géométriques indépendants du moteur et de son vérificateur de preuves."""
import math
import subprocess
import sys
from pathlib import Path


def parse(fmt, data):
    vertices, faces, normals, lookup = [], [], [], {}
    if fmt == "obj":
        for line in data.splitlines():
            if line.startswith("#"):
                continue
            tag, x, y, z = line.split()
            if tag == "v":
                vertices.append((float(x), float(y), float(z)))
            else:
                assert tag == "f"
                faces.append((int(x)-1, int(y)-1, int(z)-1))
    else:
        assert data.startswith("solid galbe\n") and data.endswith("endsolid galbe\n")
        tri = []
        for line in data.splitlines():
            fields = line.split()
            if fields[:2] == ["facet", "normal"]:
                assert not tri
                normals.append(tuple(map(float, fields[2:])))
            elif fields[0] == "vertex":
                point = tuple(map(float, fields[1:]))
                if point not in lookup:
                    lookup[point] = len(vertices)
                    vertices.append(point)
                tri.append(lookup[point])
            elif fields[0] == "endfacet":
                assert len(tri) == 3
                faces.append(tuple(tri))
                tri = []
        assert not tri and len(normals) == len(faces)
    assert vertices and faces and len(set(vertices)) == len(vertices)
    assert all(math.isfinite(x) for v in vertices for x in v)
    return vertices, faces, normals


def inspect(fmt, data, euler=None):
    v, faces, normals = parse(fmt, data)
    edges, volume = {}, 0.0
    for i, (a, b, c) in enumerate(faces):
        assert min(a, b, c) >= 0 and max(a, b, c) < len(v)
        A, B, C = v[a], v[b], v[c]
        u, y, w = (j-k for j, k in zip(B, A))
        p, q, r = (j-k for j, k in zip(C, A))
        cross = (y*r-w*q, w*p-u*r, u*q-y*p)
        length = math.hypot(*cross)
        assert length > 0
        if normals:
            assert math.dist(normals[i], [x/length for x in cross]) < 1e-6
        volume += sum(x*y for x, y in zip(A, cross)) / 6
        for start, end in ((a,b), (b,c), (c,a)):
            key = min(start, end), max(start, end)
            edges.setdefault(key, []).append(start < end)
    assert all(sorted(directions) == [False, True] for directions in edges.values())
    assert volume > 0
    if euler is not None:
        assert len(v) - len(edges) + len(faces) == euler
    return v, volume


def main():
    def run(recipe, fmt, cells=24):
        return subprocess.run([sys.argv[1], fmt, str(cells)], input=recipe,
                              encoding="utf-8", capture_output=True, timeout=30)

    pi = math.pi
    win = run("\ufeff+ sphere 0 0 0 10\r\n", "obj")
    assert win.returncode == 0 and win.stdout == run("+ sphere 0 0 0 10\n", "obj").stdout
    cases = [
        ("+ sphere 3 -2 5 10", 4*pi*1000/3, 2),
        ("+ torus 0 0 0 8 3", 2*pi*pi*8*9, 0),
        ("+ box 0 0 0 20 20 20 0\n- cylz 0 0 0 4 24", 8000-pi*16*20, 0),
        ("+ sphere -3 0 0 7\n+ sphere 3 0 0 7", 8*pi*343/3-pi*34*64/12, 2),
        ("+ sphere 0 0 0 8\n& sphere 4 0 0 8", pi*36*144/12, 2),
        ("+ capsule 1 0 2 6 12 rot 13 42 21", pi*36*12+4*pi*216/3, 2),
        ("+ ellipsoid 0 0 0 12 8 5 rot 0 30 90", 4*pi*12*8*5/3, 2),
        ("+ cone 0 0 0 10 5 18 rot 0 90 0", pi*18*(100+50+25)/3, 2),
        ("+ cone 0 0 0 10 0 18", pi*18*100/3, 2),
    ]
    for recipe, expected, euler in cases:
        for fmt in ("obj", "stl"):
            result = run(recipe, fmt)
            assert result.returncode == 0, (recipe, result.stderr)
            vertices, vol = inspect(fmt, result.stdout, euler)
            assert abs(vol/expected-1) < .06, (recipe, vol, expected)
            if recipe == cases[0][0]:
                center = [(min(a)+max(a))/2 for a in zip(*vertices)]
                assert math.dist(center, [3, -2, 5]) < .01
            assert run(recipe, fmt).stdout == result.stdout
        print("OBJ et STL valides —", recipe.replace("\n", "  "))

    for recipe, expected, euler in cases[:2]:
        result = run(recipe, "obj", 36)
        assert result.returncode == 0, result.stderr
        _, vol = inspect("obj", result.stdout, euler)
        assert abs(vol/expected-1) < .01, (recipe, vol, expected)

    # Les arêtes fermées ne suffisent pas à repérer des ponts indésirables entre deux solides.
    for name, euler in (("bride", -12), ("noeud", -8), ("orbite", -4)):
        path = Path(__file__).resolve().parents[1] / f"examples/{name}.galbe"
        for n in (36, 44):
            result = run(path.read_text(encoding="utf-8"), "obj", n)
            assert result.returncode == 0, result.stderr
            vertices, vol = inspect("obj", result.stdout, euler)
            count = result.stdout.count("\nf ")
            assert count < 20000, (name, n, count)
            if name == "noeud":
                assert all(abs(max(axis)-min(axis)-60) < 1e-6 for axis in zip(*vertices))
            print(f"{name} à {n} — {count} triangles, volume approché {vol:.1f} mm³")

    invalid = ["", "# seul", "+ sphere 0 0 0 NaN", "+ sphere 0 0 0 inf",
               "+ capsule 0 0 0 1 -1", "+ cone 0 0 0 0 0 3", "+ ellipsoid 0 0 0 1 0 2",
               "+ sphere 0 0 0 1 rot 2 3", "+ sphere 0 0 0 1 rot 2 3 NaN",
               "+ sphere 0 0 0 -1", "+ sphere 0 0 0 0", "+ box 0 0 0 2 2 2 3",
               "+ cylx 0 0 0 2", "+ torus 0 0 0 3 4", "- sphere 0 0 0 2",
               "+ sphere 0 0 0 2\n- sphere 0 0 0 3", "+ cube 0 0 0 1",
               "+ sphere 0 0 0 1\n" * 65, "#" * 16385]
    rejected = [(s, "obj", 24) for s in invalid]
    rejected += [(cases[0][0], fmt, n) for fmt, n in (("ply", 24), ("obj", 11), ("stl", 97))]
    for recipe, fmt, n in rejected:
        result = run(recipe, fmt, n)
        assert result.returncode == 2 and not result.stdout and result.stderr.startswith("Galbe"), recipe[:80]
    print(len(rejected), "rejets sans sortie partielle")


if __name__ == "__main__":
    main()
