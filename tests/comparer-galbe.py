"""Compare l'inspection de GLB autonomes par Galbe et Blender 5.3.1 sous Linux."""
import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import time

RACINE = Path(__file__).resolve().parents[1]
AGENT = RACINE / "dist/galbe-agent.cjs"
SONDE = RACINE / "tests/comparer-blender.py"
TOLERANCE_MM = 0.001


def reference(donnees):
    magic, version, taille, longueur, type_chunk = struct.unpack_from("<4sIII4s", donnees)
    if (magic, version, taille, type_chunk) != (b"glTF", 2, len(donnees), b"JSON"):
        raise ValueError("En-tête GLB 2 invalide.")
    doc = json.loads(donnees[20:20 + longueur])
    if any("uri" in r for k in ("buffers", "images") for r in doc.get(k, [])):
        raise ValueError("Le comparateur exige des ressources intégrées au GLB.")
    # Une instance compte pour un objet dans chacun des deux lecteurs.
    objets = []
    for noeud in doc["nodes"]:
        if "mesh" not in noeud:
            continue
        triangles = 0
        bornes = {"min": [], "max": []}
        for p in doc["meshes"][noeud["mesh"]]["primitives"]:
            pos = doc["accessors"][p["attributes"]["POSITION"]]
            count = doc["accessors"][p["indices"]]["count"] if "indices" in p else pos["count"]
            if p.get("mode", 4) != 4 or count <= 0 or count % 3:
                raise ValueError("Une primitive de triangles est requise.")
            triangles += count // 3
            # glTF (x,y,z) en mètres vers Galbe/Blender (x,-z,y) en mm.
            for cle, oppose in (("min", "max"), ("max", "min")):
                x, y, _ = pos[cle]
                bornes[cle].append([1000*x, -1000*pos[oppose][2], 1000*y])
        for cle, fn in (("min", min), ("max", max)):
            bornes[cle] = [fn(axe) for axe in zip(*bornes[cle])]
        objets.append({"triangles": triangles, "bornes": bornes})
    if not objets:
        raise ValueError("Aucun nœud de maillage dans le GLB.")
    return objets


def ecart(objet, autre):
    differences = [abs(a-b) for cle in ("min", "max")
                   for a, b in zip(objet["bornes"][cle], autre["bornes"][cle], strict=True)]
    if len(differences) != 6 or not all(map(math.isfinite, differences)):
        raise ValueError("Bornes locales invalides.")
    return max(differences)


def verifier(attendus, lus):
    if len(lus) != len(attendus):
        raise ValueError(f"{len(lus)} objets de maillage lus, {len(attendus)} attendus.")
    if sorted(o["triangles"] for o in lus) != sorted(o["triangles"] for o in attendus):
        raise ValueError("Nombre de triangles par maillage différent du GLB source.")
    restants = list(lus)
    maximum = 0
    for objet in attendus:
        # Blender peut renommer les objets homonymes. Apparier par géométrie locale.
        candidats = [(ecart(objet, lu), i) for i, lu in enumerate(restants)
                     if lu["triangles"] == objet["triangles"]]
        distance, i = min(candidats)
        if distance > TOLERANCE_MM:
            raise ValueError(f"Écart de bornes locales {distance:g} mm > {TOLERANCE_MM:g} mm.")
        maximum = max(maximum, distance)
        restants.pop(i)
    return maximum


def mesurer(commande):
    # wait4 donne le pic RSS de ce processus précis en Kio sous Linux.
    with tempfile.TemporaryFile() as sortie:
        debut = time.perf_counter_ns()
        with subprocess.Popen(commande, stdin=subprocess.DEVNULL, stdout=sortie,
                              stderr=subprocess.STDOUT) as processus:
            _, statut, usage = os.wait4(processus.pid, 0)
            processus.returncode = os.waitstatus_to_exitcode(statut)
        duree = (time.perf_counter_ns() - debut) / 1e6
        sortie.seek(0)
        texte = sortie.read().decode("utf-8", errors="replace")
        if processus.returncode:
            raise ValueError(f"{Path(commande[0]).name} termine avec le code "
                             f"{processus.returncode}\n{texte[-2000:]}")
    return texte, {"dureeMs": duree, "picRssKio": usage.ru_maxrss}


def comparer(fichier, blender, sortie, repetitions):
    donnees = fichier.read_bytes()
    attendus = reference(donnees)
    bilan = {"fichier": fichier.name, "octets": len(donnees), "sha256": hashlib.sha256(donnees).hexdigest(),
             "objetsMaillage": len(attendus), "triangles": sum(o["triangles"] for o in attendus),
             "galbe": {"mesures": []}, "blender": {"mesures": []}}
    version = None
    for n in range(repetitions):
        for lecteur in (("galbe", "blender") if n % 2 == 0 else ("blender", "galbe")):
            if lecteur == "galbe":
                texte, mesure = mesurer(["node", AGENT, fichier])
                resultat = json.loads(texte)
                if not resultat.get("ok"):
                    raise ValueError(f"Galbe a refusé la scène : {resultat.get('erreur')}")
            else:
                sortie.unlink(missing_ok=True)
                _, mesure = mesurer([blender, "--background", "--factory-startup", "--disable-autoexec",
                                     "--python-exit-code", "1", "--python", SONDE, "--", fichier, sortie])
                resultat = json.loads(sortie.read_text(encoding="utf-8"))
                version = resultat["version"]
            try:
                maximum = verifier(attendus, resultat["objets"])
            except ValueError as exc:
                raise ValueError(f"{lecteur}, répétition {n+1} : {exc}") from exc
            bilan[lecteur]["ecartMaxBornesMm"] = max(bilan[lecteur].get("ecartMaxBornesMm", 0), maximum)
            bilan[lecteur]["mesures"].append(mesure)
    return bilan, version


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--blender", type=Path, required=True, help="exécutable Blender 5.3.1")
    parser.add_argument("--repetitions", type=int, default=3)
    parser.add_argument("fichiers", type=Path, nargs="*", help="GLB locaux à inspecter")
    args = parser.parse_args()
    if args.repetitions < 1:
        parser.error("--repetitions doit être positif.")
    if sys.platform != "linux":
        parser.error("Le pic RSS est mesuré en Kio sous Linux.")
    blender = args.blender.resolve()
    if not blender.is_file() or not os.access(blender, os.X_OK):
        parser.error(f"Blender absent ou non exécutable : {blender}")
    fichiers = args.fichiers or [RACINE / "dist" / (nom + ".glb") for nom in ("Portee", "Aster", "Geste")]
    versions = {"node": subprocess.check_output(["node", "--version"], text=True).strip(),
                "galbeAgentSha256": hashlib.sha256(AGENT.read_bytes()).hexdigest()}
    rapport = {"versions": versions, "repetitions": args.repetitions, "toleranceBornesMm": TOLERANCE_MM,
               "operation": "Import et inspection de la base locale au repos, démarrage inclus",
               "ordre": "Galbe puis Blender aux répétitions impaires, ordre inversé aux paires",
               "scenes": []}
    with tempfile.TemporaryDirectory() as temporaire:
        sortie = Path(temporaire) / "blender.json"
        for fichier in fichiers:
            try:
                scene, versions["blender"] = comparer(fichier.resolve(), blender, sortie, args.repetitions)
            except (ValueError, KeyError, IndexError, TypeError, struct.error, OSError) as exc:
                raise SystemExit(f"{fichier} : {exc}") from exc
            rapport["scenes"].append(scene)
    print(json.dumps(rapport, indent=2, ensure_ascii=False, allow_nan=False))


if __name__ == "__main__":
    main()
