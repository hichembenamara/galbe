"""Assemblage autonome, sans dépendance de rendu pour l'utilisateur."""
import json
from pathlib import Path


def cinema(moteur, rendu):
    dossier = Path(__file__).resolve().parent
    def lire(p):
        return (dossier/p).read_text(encoding="utf-8")
    shaders = {p.name: lire(p) for p in (dossier/"shaders").iterdir()
               if p.suffix in (".vert", ".frag", ".glsl")}
    noms = "axe jonc vis coque paume plaque manchette pont rotule phalange pulpe orbe"
    recettes = {n: lire(f"segments/{n}.galbe") for n in noms.split()}
    modules = [moteur, rendu, "const recettes="+json.dumps(recettes)+";",
               "const shaders="+json.dumps(shaders)+";"]
    modules.extend(lire(m+".js") for m in ("peau","collection","scene","moteur","mp4","editeur"))
    return lire("atelier.html").replace("/*MODULES*/", "\n".join(modules))
