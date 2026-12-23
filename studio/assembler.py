"""Assemble le moteur local, les recettes et l'interface en un fichier hors ligne."""
import base64
import json
import zlib
from runpy import run_path
from pathlib import Path

root = Path(__file__).resolve().parents[1]
studio = root / "studio"


def insert(template, marker, value):
    if template.count(marker) != 1:
        raise ValueError(f"Marqueur absent ou ambigu — {marker}")
    return template.replace(marker, value)


def noyau(module, debut=None, fin=None):
    """Garder les fonctions de calcul partagées. Une borne renommée bloque le build."""
    code = (studio / f"{module}.js").read_text(encoding="utf-8")
    if debut:
        code = code[code.index(f"\nfunction {debut}("):]
    if fin:
        borne = code.index(f"\nfunction {fin}(")
        code = code[:code.rindex("\n}", 0, borne) + 2]
    return code


models = []
for stem, name in (("noeud", "Nœud"), ("bride", "Bride"), ("orbite", "Orbite"),
                   ("vase", "Vase · révolution"), ("conduit", "Conduit · Bézier"),
                   ("etrier", "Étrier · extrusion"), ("rotule", "Rotule · booléens"),
                   ("turbine", "Turbine · réseau radial"), ("ressort", "Ressort · vis"),
                   ("pignon", "Pignon · denture droite"), ("coque", "Coque · sections elliptiques")):
    recipe = (root / f"examples/{stem}.galbe").read_text(encoding="utf-8").strip()
    models.append(dict(name=name, recipe=recipe))

wasm = (root / "dist/galbe.wasm").read_bytes()
source = (root / "portable/moteur.js").read_text(encoding="utf-8")
engine = insert(source, "/*WASM*/", base64.b64encode(wasm).decode("ascii"))
# Node peut décompresser directement dans un Buffer au premier calcul Rattle.
compact = base64.b64encode(zlib.compress(wasm, 9)).decode("ascii")
node_engine = insert(source, "Uint8Array.from(atob('/*WASM*/'), c => c.charCodeAt(0))",
                     "require('node:zlib').inflateSync(Buffer.from('" + compact +
                     "', 'base64'), {maxOutputLength:" + str(len(wasm)) + "})")
html = (studio / "atelier.html").read_text(encoding="utf-8")
cinema = run_path(str(root / "cinema/assembler.py"))["cinema"]
film = cinema(engine, "\n".join([noyau("rendu"), noyau("import"), noyau("uv", fin="verifierCoutures")]))
(root / "dist/Galbe-Cinema.html").write_text(film, encoding="utf-8")
html = insert(html, "/*CINEMA*/", json.dumps(film).replace("<", "\\u003c"))
html = insert(html, "<!--ASSEMBLAGE-->", (studio / "assemblage.html").read_text(encoding="utf-8"))
fiches = json.loads((studio / "commandes.json").read_text(encoding="utf-8"))
outils = insert((studio / "outils.js").read_text(encoding="utf-8"), "/*FICHES*/[]",
                json.dumps(fiches, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c"))
html = insert(html, "/*UI_SCENE*/", outils + (studio / "assemblage.js").read_text(encoding="utf-8"))
orion = json.loads((root / "examples/Orion.json").read_text(encoding="utf-8"))
html = insert(html, "/*ORION*/{}", json.dumps(orion, separators=(",", ":")).replace("<", "\\u003c"))
modules = ("attaches", "epaisseur", "camera", "calage", "cadrage", "panorama", "filtre-hdr", "plateau", "import", "trianguler", "polygones", "lire-ply", "ecrire-ply", "normales", "rendu", "sculpture", "animation", "lumiere", "projet",
           "modificateurs", "operations", "separation", "glb", "conteneur-glb", "geometrie-glb", "cartes-glb", "pistes-glb", "plateau-glb", "import-glb", "uv", "texture", "png", "scene", "elements", "attributs", "propagation", "attributs-pile", "biseau", "boucles",
           "glissement", "pont", "decoupe", "perforation", "ajustement", "insertion", "diagonale", "bord", "depliage", "visibilite", "disparite", "contacts", "mesure-ancrage", "commande", "cinematique", "dynamique", "rigides", "tissu", "particules", "semis", "ancrages", "toison", "garnissage", "pinceau", "couleurs", "pigment", "matieres", "champs", "cartes-uv", "fluides", "trajectoire", "prevision", "graphe", "catmull", "surfaces", "transfert-uv", "transfert-peau", "transfert-couleur", "retopologie", "ossements", "mouvement", "pilotes", "pistes-pilotes", "formes", "squelette", "prises", "transfert-pose", "charniere", "cuisson", "profil-svg", "alignement", "cheminement", "suivi-face", "construction")
html = insert(html, "/*RENDU*/", "\n".join(
    (studio / f"{module}.js").read_text(encoding="utf-8") for module in modules))
html = insert(html, "/*MAIN*/", (root / "cinema/peau.js").read_text(encoding="utf-8"))
html = insert(html, "/*CREATION*/", (studio / "creation.js").read_text(encoding="utf-8"))
html = insert(html, "/*MOTEUR*/", engine)
html = insert(html, "/*MODELES*/[]", json.dumps(models).replace("<", "\\u003c"))
corolle = (root / "examples/Corolle.galbe3d").read_text(encoding="utf-8")
html = insert(html, "/*COROLLE*/", corolle.replace("<", "\\u003c"))
for nom in ("Aster", "Topologie", "Depliage"):
    scene = (root / f"examples/{nom}.galbescene").read_text(encoding="utf-8")
    html = insert(html, f"/*{nom.upper()}*/", scene.replace("<", "\\u003c"))
(root / "dist/galbe.html").write_text(html, encoding="utf-8")

agent = (studio / "agent.cjs").read_text(encoding="utf-8")
commun = [noyau("attaches"), noyau("epaisseur"), noyau("panorama"), noyau("plateau"), noyau("animation", "transformer", "creerAPNG"), noyau("modificateurs"),
          noyau("uv", fin="choisirIlots"), noyau("texture", fin="enteteTexture"), noyau("attributs", fin="champAttribut")]
calcul = "\n".join([
    node_engine, outils, noyau("camera"), noyau("calage"), noyau("cadrage"), (root / "cinema/peau.js").read_text(encoding="utf-8"), noyau("normales"),
    noyau("rendu", fin="rendre"), noyau("import"), noyau("lire-ply"), noyau("ecrire-ply"), *commun,
    noyau("lumiere", fin="creerRendu"), noyau("scene", fin="reunirScene"), noyau("scene", "historiqueScene"), noyau("glb"), noyau("formats"),
    noyau("elements", fin="axesElements"), noyau("operations"), noyau("separation"), noyau("sculpture", fin="subdiviser"),
    noyau("attributs", "champAttribut"), noyau("propagation"), noyau("attributs-pile"),
    noyau("uv", "transformerUV"),
    *(noyau(m) for m in ("biseau", "boucles", "glissement", "pont", "decoupe", "perforation", "ajustement", "insertion", "diagonale", "bord", "depliage", "visibilite", "disparite", "contacts", "mesure-ancrage", "commande", "cinematique", "dynamique", "rigides", "tissu", "particules", "semis", "ancrages", "toison", "garnissage", "pinceau", "couleurs", "pigment", "matieres", "champs", "cartes-uv", "fluides", "trajectoire", "prevision", "graphe", "catmull", "surfaces", "transfert-uv", "transfert-peau", "transfert-couleur", "retopologie", "ossements", "mouvement", "pilotes", "pistes-pilotes", "formes", "squelette", "prises", "transfert-pose", "charniere", "cuisson", "profil-svg", "alignement", "cheminement", "suivi-face", "construction")),
    *(noyau(m) for m in ("conteneur-glb","geometrie-glb","cartes-glb","pistes-glb","plateau-glb","import-glb")),
    noyau("png"), noyau("trianguler"), noyau("polygones"), *((studio / f"{m}.cjs").read_text(encoding="utf-8") for m in ("polygones", "instances", "schemas", "actifs", "session")),
])
(root / "dist/galbe-agent.cjs").write_text(insert(agent, "/*CALCUL*/", calcul), encoding="utf-8")

image = (studio / "image.cjs").read_text(encoding="utf-8")
rendu = "\n".join([*((studio / f"{m}.cjs").read_text(encoding="utf-8") for m in ("passes", "exr", "audio", "avi", "obturateur", "montage", "suivi")), noyau("png"), noyau("traits"), noyau("composition"), noyau("graphe-compo"), noyau("filtre-hdr"), node_engine, noyau("ossements"), noyau("mouvement"), noyau("pilotes"), noyau("formes", fin="construireMouvement"), noyau("squelette", fin="mesurerPose"), noyau("camera"), noyau("animation", "creerAPNG"), noyau("normales"), noyau("rendu", fin="rendre"), *commun,
                    noyau("elements", fin="sommetsElements"), noyau("boucles", fin="opposeBoucles"), noyau("polygones", fin="verifierDeltaPolygone"), noyau("catmull"), noyau("attributs-pile"), noyau("prevision"), noyau("graphe", fin="produireGraphe"), noyau("scene", fin="historiqueScene"), noyau("lumiere")])
(root / "dist/galbe-rendu.cjs").write_text(insert(image, "/*CALCUL*/", rendu), encoding="utf-8")
(root / "dist/galbe-serie.cjs").write_bytes((studio / "serie.cjs").read_bytes())
