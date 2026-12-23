"""Exécute sur dist les suites Node sans navigateur ni programme natif."""
from pathlib import Path
import subprocess

racine = Path(__file__).resolve().parents[1]
natif = {"portable", "section-wasm", "catmull-wasm", "reparation-wasm", "champs-wasm", "fluides-wasm", "matieres-wasm", "rails-wasm", "panorama-wasm", "contacts-wasm", "projection-wasm", "garnir-wasm", "cadrage-wasm", "filtre-wasm", "treillis-wasm", "cintrage-wasm", "criteres-wasm", "trajet-wasm", "glisser-wasm", "ajustement-wasm"}
navigateur = {"creation", "lecteur", "studio"}
suites = [f for f in sorted((racine / "tests").glob("*.cjs"))
          if not f.stem.startswith("atelier-") and f.stem not in natif | navigateur]
if not suites:
    raise SystemExit("Aucune suite trouvée.")
# Les exemples sources produisent les fichiers nécessaires aux tests d'import.
fichiers = [f"{nom}.glb" for nom in
            ("Balancier", "Bassin", "Etincelles", "Geste", "Helice", "Main", "Optique", "Orion", "Voile")]
for fichier in [*fichiers, "Orion.galbescene"]:
    sortie = racine / "dist" / fichier
    if not sortie.exists():
        subprocess.run(["node", "dist/galbe-agent.cjs", "--vide", "--requete",
                        f"examples/{sortie.stem}.json", "--sortie", str(sortie)], cwd=racine, check=True)
for suite in suites:
    print("==", suite.name, flush=True)
    subprocess.run(["node", str(suite)], cwd=racine, check=True)
    print("PASS", suite.name, flush=True)
print(len(suites), "suites Node validées.")
