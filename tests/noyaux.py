"""Tests unitaires des noyaux géométriques .rt en dialecte Rust, sans réseau."""
from pathlib import Path
import os
import runpy
import subprocess
import tempfile

racine = Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as dossier:
    tmp = Path(dossier)
    runpy.run_path(str(racine / "portable/build.py"))["sources"](tmp)
    for nom in ("section", "catmull", "reparation", "coque", "proximite", "projection", "reduction", "croisements", "contacts", "peau", "fluides", "motifs", "champs", "rail", "balayage", "panorama", "racines", "fibres", "cadrage", "filtre", "enveloppe", "treillis", "cintrage", "espacement", "courbure", "alignement", "chemins", "criteres", "vrille", "glisser", "plan", "cercle", "ajustement"):
        test = tmp / "essai.rs"
        test.write_bytes((racine / f"tests/{nom}.rs").read_bytes())
        exe = tmp / ("essai.exe" if os.name == "nt" else "essai")
        subprocess.run([os.environ.get("RUSTC", "rustc"), "--edition=2024", "-O",
                        "--test", str(test), "-o", str(exe)], check=True)
        subprocess.run([str(exe), "--include-ignored"], check=True)
