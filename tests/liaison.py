"""Contrôles de la déformation native sur un triangle ouvert."""
import json
import subprocess
import sys


def cli(fmt, source, exponent="2", success=True):
    proc = subprocess.run([sys.argv[1], fmt, "deformer", exponent], input=source,
                          capture_output=True, text=True, timeout=30)
    if success:
        assert proc.returncode == 0, proc.stderr
    else:
        assert proc.returncode == 2 and proc.stderr and not proc.stdout, proc
    return proc.stdout


mesh = "v 0 0 0\nv 0 1 0\nv 0 0 1\nf 1 2 3\n"
identity = "1 0 0 0 0 1 0 0 0 0 1 0"
left = "-1 0 0 -1 1 0 1 "
right = "1 0 0 1 1 0 1 "
source = mesh + "---\n"
assert cli("obj", source + left + identity).splitlines()[1:] == mesh.splitlines()

# Rotation autour de Z et translation sur trois axes.
affine = "0 -1 0 2 1 0 0 3 0 0 1 4"
assert cli("obj", source + left + affine).splitlines()[1:] == [
    "v 2 3 4", "v 1 3 4", "v 2 3 5", "f 1 2 3"]
posed = (source + left + identity + "\n" + right + "1 0 0 6 0 1 0 0 0 0 1 0\n")
stats = json.loads(cli("stats", posed.replace("\n", "\r\n")))
assert stats["min"] == [3,0,0] and stats["max"] == [3,1,1]
assert "vertex 3 1 0" in cli("stl", posed)

for invalid in (mesh, source, source + left, source + left + identity + " 0",
                source + "---\n", source + (left + identity + "\n") * 65,
                source + left + identity.replace("1", "nan", 1),
                source + left + "0 0 0 0 " * 3,
                source.replace("f 1 2 3", "f 1 1 3") + left + identity,
                source.replace("f 1 2 3", "f -1 2 3") + left + identity):
    cli("obj", invalid, success=False)
cli("stats", posed, exponent="0", success=False)

def formes(texte):
    return subprocess.run([sys.argv[1], "obj", "formes"], input=source + texte,
                          capture_output=True, text=True, timeout=30)


melange = formes("0.5 0 4 0 0 1 4 0 0\n0.25 1 0 8 0\n")
assert melange.returncode == 0, melange.stderr
assert melange.stdout.splitlines()[1:] == ["v 2 0 0", "v 2 3 0", "v 0 0 1", "f 1 2 3"]
for erreur in ("", "1", "1 0 3 3", "1 0 0 0 0 0 0 1 0", "1 3 0 0 2", "1 1 0 -1 0",
               "2 0 1 1 1", "nan 1 1 1 1", "0 0 0 0 0\n" * 9):
    refus = formes(erreur)
    assert refus.returncode == 2 and refus.stderr and not refus.stdout, refus
