"""Contrôles analytiques des opérations natives sur OBJ triangulés."""
import json
from math import isclose, pi
import subprocess
import sys


def cli(args, source, success=True):
    proc = subprocess.run([sys.argv[1], *args.split()], input=source, text=True,
                          capture_output=True, timeout=90)
    if success:
        assert proc.returncode == 0, (args, proc.stderr)
    else:
        assert proc.returncode == 2 and proc.stderr and not proc.stdout, args
    return proc.stdout


def stats(args, source):
    return json.loads(cli("stats " + args, source))


def cube(x):
    vertices = [(0,0,0),(2,0,0),(2,2,0),(0,2,0),(0,0,2),(2,0,2),(2,2,2),(0,2,2)]
    faces = [(1,3,2),(1,4,3),(5,6,7),(5,7,8),(1,2,6),(1,6,5),
             (2,3,7),(2,7,6),(3,4,8),(3,8,7),(4,1,5),(4,5,8)]
    return ("".join(f"v {a+x} {b} {c}\n" for a,b,c in vertices)
            + "".join(f"f {i} {j} {k}\n" for i,j,k in faces))


def closed(m, expected, tolerance):
    assert (m["bords"], m["conflits"], m["degeneres"], m["euler"]) == (0,0,0,2), m
    assert isclose(m["volumeSigneMm3"], expected, rel_tol=tolerance), m


a = cube(0)
def second(x, inverse):
    lignes = []
    for ligne in cube(0).splitlines():
        tag, *p = ligne.split()
        if tag == "v":
            q = [float(v)/2 + t for v,t in zip(p,[x,0.5,0.5])]
        else:
            q = [int(v)+8 for v in p]
            if inverse:
                q.reverse()
        lignes.append(tag+" "+" ".join(map(str,q)))
    return a+"\n".join(lignes)+"\n"

# Le volume total reste positif dans les quatre cas.
for x in [0.5,3.0]:
    cli("stats reduire 24 65",second(x,x==0.5))
    cli("stats reduire 24 65",second(x,x!=0.5),False)
# Le dessus manque et le fond a deux orientations différentes.
ouvert = a.replace("f 5 6 7\n", "").replace("f 5 7 8\n", "").replace("f 1 3 2", "f 1 2 3")
bouche = stats("reparer 4 3 0.0001", ouvert)
closed(bouche, 8, 1e-10)
assert bouche["reparation"]["trianglesRetournes"] == 1
assert bouche["reparation"]["trianglesAjoutes"] == 2
assert bouche["reparation"]["trous"] == 1
cli("stats reparer 3 3 0.0001", ouvert, False)
cavite = stats("reparer 4 3 0", second(0.5,False))
assert cavite["reparation"]["cavites"] == 1 and isclose(cavite["volumeSigneMm3"], 7)
pair = a + "---\r\n" + cube(1)
for op, expected in [("union",12),("intersection",4),("difference",4)]:
    closed(stats(op+" 36", pair), expected, 0.02)

sphere = cli("obj", "@ ico 10 3\n")
sphere_volume = 4*pi*1000/3
closed(stats("remailler 36", sphere), sphere_volume, 0.05)
reduced = stats("reduire 200 65", sphere)
closed(reduced, sphere_volume, 0.08)
assert reduced["triangles"] == 200, reduced

dense = cli("obj", "@ ico 18 7\n")
assert dense.count("\nf ") == 81920
face = next(l for l in dense.splitlines(keepends=True) if l.startswith("f "))
restauree = stats("reparer 3 2 0", dense.replace(face, "", 1))
closed(restauree, 4*pi*18**3/3, 0.005)
assert restauree["triangles"] == 81920 and restauree["reparation"]["trous"] == 1
for operation in ("reduire 8000 60", "remailler 48"):
    mesure = stats(operation,dense)
    closed(mesure,4*pi*18**3/3,0.005)
    if operation.startswith("reduire"):
        assert mesure["triangles"] == 8000

plane = "v 0 0 0\nv 2 0 0\nv 0 3 0\nf 1 2 3\n"
upper = "v 0 0 4\nv 2 0 4\nv 0 3 4\nf 1 2 3\n"
closed(stats("solidifier 2 -1", plane), 6, 1e-10)
p = stats("projeter 1 0 1", plane+"---\n"+upper)
assert p["min"] == [0,0,4] and p["max"] == [2,3,4] and p["aireMm2"] == 3, p
delta = stats("ecart", plane+"---\n"+upper)
assert delta == dict(allerMm=4, retourMm=4, rmsMm=4, echantillons=8), delta
assert cli("stl solidifier 2 -1", plane).startswith("solid galbe\n")

for args, source in [
    ("stats union", pair), ("stats union 36", a), ("stats union 97", pair),
    ("stats union 12.5", pair), ("stats intersection 36", a+"---\n"+cube(4)),
    ("stats remailler 36", plane), ("stats solidifier 2", plane),
    ("stats reparer 4 4 0", plane),
    ("stats solidifier NaN 0", plane), ("stats reduire 4 65 extra", a),
    ("obj ecart", pair), ("stats ecart", pair+"---\n"+a),
    ("stats remailler 36", a+"f -1 2 3\n"), ("stats remailler 36", a+"f 1 2 3 4\n"),
    ("stats remailler 36", a+"f 1 2 99\n"), ("stats remailler 36", "#"*(48*1024*1024+1)),
]:
    cli(args, source, False)
print("Neuf opérations natives vérifiées sur cubes, sphère et surfaces ouvertes.")
