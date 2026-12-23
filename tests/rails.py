"""Oracle indépendant du rail droit, de son balayage, de ses UV et des refus du CLI."""
import json
import math
import subprocess
import sys

ligne = "\ufeff0 0 0\r\n0 0 0\r\n0 0 0\r\n0 0 50\r\n"
profil = "---\r\n-2 -1\r\n2 -1\r\n2 1\r\n-2 1\r\n"
options = [9, 1, 0, 0, 0, .1, .9, 1, 2]


def lancer(source, fmt="stats", args=options, refus=False):
    r = subprocess.run([sys.argv[1], fmt, "rail", *map(str, args)], input=source.encode(),
                       capture_output=True, timeout=15)
    if refus:
        assert r.returncode == 2 and r.stderr and not r.stdout, (args, r.stderr)
    else:
        assert not r.returncode, r.stderr
        return json.loads(r.stdout) if fmt == "stats" else r.stdout.decode().splitlines()


rep = lancer(ligne)
assert math.isclose(rep["longueurMm"], 50) and len(rep["reperes"]) == 9
for i, p in enumerate(rep["reperes"]):
    assert math.dist(p, [0, 0, 5 + i*5, 1, 0, 0, 0, 1, 0, 0, 0, 1]) < 1e-6
tube = ligne + profil
s = lancer(tube)
assert [s[k] for k in ("sommets", "triangles", "euler", "bords", "conflits", "degeneres")] == [36, 68, 2, 0, 0, 0]
assert math.isclose(s["volumeSigneMm3"], 40*8*7/3, rel_tol=1e-8)
obj = lancer(tube, "obj")
uv = [list(map(float, l.split()[1:])) for l in obj if l.startswith("vt ")]
faces = [l.split()[1:] for l in obj if l.startswith("f ")]
assert len(uv) == 204 and len(faces) == 68 and all(0 <= v <= 1 for p in uv for v in p)
assert [int(c.split("/")[1]) for f in faces for c in f] == list(range(1, 205))
assert sum(l.startswith("facet normal") for l in lancer(tube, "stl")) == 68
for i, invalide in [(0, 1), (0, 4098), (1, "NaN"), (4, 36001), (5, .99), (6, 0), (7, 0), (8, "inf")]:
    args = options.copy()
    args[i] = invalide
    lancer(tube, args=args, refus=True)
for faux in ("", ligne+"---", ligne+"1 2 3", tube+"---", tube+"1 2 3", ligne+"---\n0 0\n0 1\n1 0\n1 1", " "*65537):
    lancer(faux, refus=True)
lancer(ligne, "obj", refus=True)
print("Rail, repères, tronc, UV, OBJ, STL et bornes du CLI OK.")
