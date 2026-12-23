"""Contrôle du mode stats contact sur deux tétraèdres, sans dépendance au portage."""
import json
import subprocess
import sys


def tetra(x, y=0, z=0, d=1):
    points = [(x,y,z), (x+d,y,z), (x,y+d,z), (x,y,z+d)]
    return "".join(f"v {a} {b} {c}\n" for a,b,c in points) + "f 1 3 2\nf 1 2 4\nf 1 4 3\nf 2 3 4\n"


def mesure(b, marge="0", inclusion="1", valide=True):
    p = subprocess.run([sys.argv[1], "stats", "contact", marge, inclusion], input=tetra(0)+"---\n"+b,
                       text=True, capture_output=True, timeout=15)
    if not valide:
        assert p.returncode == 2 and not p.stdout and p.stderr, (p, b)
        return
    assert p.returncode == 0, p.stderr
    return json.loads(p.stdout)


for x, etat in [(0.8, "croisement"), (1, "contact"), (1.125, "separe")]:
    r = mesure(tetra(x))
    assert r["etat"] == etat and r["distanceMm"] == max(x-1, 0), r
    assert len(r["faces"]) == 2 and all(0 <= i < 4 for i in r["faces"])
r = mesure(tetra(1.125), "0.125")
assert r["etat"] == "contact" and r["contacts"] == 0
r = mesure(tetra(0.125, 0.125, 0.125, 0.125))
assert r["etat"] == "inclusion" and r["interieurs"] == [0, 4] and r["distanceMm"] == 0.125
ouvert = tetra(3).split("f 2 3 4")[0]
assert mesure(ouvert, inclusion="0")["etat"] == "separe"
for objet in ("", ouvert, tetra(1).replace("1 3 2", "1 3 7"), tetra(0)+"---\n"+tetra(1)):
    mesure(objet, valide=False)
for marge, inclusion in [("-1","1"), ("nan","1"), ("0","2"), ("1","nan")]:
    mesure(tetra(1), marge, inclusion, False)
print("Contacts natifs, marge, inclusion, surface ouverte et huit refus OK.")
