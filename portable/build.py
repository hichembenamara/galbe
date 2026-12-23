"""Compile les mêmes sources .rt pour le navigateur, le système hôte ou les quatre CLI."""
import argparse
import os
from pathlib import Path
import shlex
import shutil
import subprocess
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
TARGETS = {
    "Mac-AppleSilicon": ("aarch64-apple-darwin", "aarch64-macos"),
    "Mac-Intel": ("x86_64-apple-darwin", "x86_64-macos"),
    "Windows-x64": ("x86_64-pc-windows-gnullvm", "x86_64-w64-mingw32-clang"),
    "Windows-ARM64": ("aarch64-pc-windows-gnullvm", "aarch64-w64-mingw32-clang"),
}


def sources(tmp):
    # Échouer si le contrat ou les marqueurs ont changé. Ne retirer aucun code exécutable.
    for stem in ("main", "scene", "mesh", "profil", "reseau", "maillage", "volume",
                 "section", "catmull", "reparation", "coque", "proximite", "croisements", "contacts", "reduction", "peau", "liquide", "fumee", "motifs", "champs", "rail", "balayage", "panorama", "racines", "fibres", "cadrage", "filtre", "enveloppe", "treillis", "cintrage", "espacement", "courbure", "alignement", "chemins", "criteres", "vrille", "glisser", "plan", "cercle", "ajustement"):
        src = (ROOT / f"src/{stem}.rt").read_text(encoding="utf-8")
        markers = ["#![dialect(Rust)]\n"]
        if stem == "main":
            markers += ["#[total]\n", "    ensures { result ≡ cells + 1 }\n"]
        for marker in markers:
            if src.count(marker) != 1:
                raise ValueError(f"{stem}.rt — vérifier la traduction de {marker.strip()}")
            src = src.replace(marker, "")
        (tmp / f"{stem}.rs").write_text(src, encoding="utf-8")


def build(tmp, name):
    args = [os.getenv("RUSTC", "rustc"), "--edition=2024", "-Copt-level=3",
            "-Cpanic=abort", "-Cstrip=symbols", "--crate-name", "galbe"]
    source = tmp / "main.rs"
    if name == "web":
        source = tmp / "browser.rs"
        source.write_text((tmp / "main.rs").read_text(encoding="utf-8") +
                          (ROOT / "portable/wasm.rs").read_text(encoding="utf-8"), encoding="utf-8")
        args += ["--target=wasm32-unknown-unknown", "--crate-type=cdylib", "-Adead_code"]
        output = DIST / "galbe.wasm"
    elif name == "host":
        output = DIST / ("galbe-host.exe" if os.name == "nt" else "galbe-host")
    else:
        target, arch = TARGETS[name]
        if "windows" in target:
            linker = shutil.which(arch)
            if not linker:
                raise SystemExit(f"LLVM-MinGW requis dans PATH — {arch}")
        else:
            zig = shutil.which(os.getenv("ZIG", "zig"))
            if not zig:
                raise SystemExit("Zig requis pour la compilation croisée depuis Linux.")
            linker = tmp / "clang"
            linker.write_text(f'#!/bin/sh\nexec {shlex.quote(zig)} cc -target {arch} "$@"\n')
            linker.chmod(0o700)
        args += [f"--target={target}", f"-Clinker={linker}"]
        output = DIST / name / ("galbe.exe" if "windows" in target else "galbe")
    output.parent.mkdir(exist_ok=True, parents=True)
    subprocess.run([*args, str(source), "-o", str(output)], check=True)
    print(output, flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("names", nargs="+", choices=["web", "host", *TARGETS])
    with TemporaryDirectory() as directory:
        tmp = Path(directory)
        sources(tmp)
        for name in parser.parse_args().names:
            build(tmp, name)
