# Galbe

Build a 3D turbine from [one text recipe](examples/Turbine.json). Play the animation offline, then edit the blade profile in the recipe and render your own version.

**[Download the offline workshop](https://raw.githubusercontent.com/hichembenamara/galbe/main/downloads/Galbe-22ea1cb.zip)** (ZIP, 2.5 MiB) · [Watch the 4-second animation](docs/turbine.mp4) · [Build from source](#build-and-try)

[![Twelve turbine blades, an orange rim and a dark blue hub rendered by Galbe](docs/turbine.png)](docs/turbine.mp4)

## Try it without installing anything

1. Extract the ZIP and open `Galbe/galbe.html` in a recent desktop browser. The interface is in French.
2. Select **Scène → Ouvrir…** and choose `Turbine.galbescene` from the same folder.
3. Press **Lecture** to spin the rotor. Drag in the viewport to orbit the nine-part assembly.

The ZIP also contains the Node.js tools and the recipe. See `START-HERE.txt` for the two commands that reproduce the still image. The download was built from [22ea1cb](https://github.com/hichembenamara/galbe/tree/22ea1cb454f130a0d569da818bfc80479e24cec0) with Rust 1.100.1 for WebAssembly.

<details>
<summary>Verify the ZIP with SHA-256</summary>

```text
78468aa465a285aae265ad1df60a634af92a3defed8e44e16ecf86a3bc69ca80  Galbe-22ea1cb.zip
```

</details>

## About the experiment

I started Galbe as a small experiment to try Rattle, Anthropic’s experimental programming language. I left the project unfinished and it is unmaintained. I directed Codex and Claude during development. Galbe is independent of Anthropic and has no affiliation with it.

Galbe turns text recipes into 3D meshes. Its offline browser workshop can edit meshes, assign materials, animate objects with keyframes, and export GLB. The Node CLI can build scenes from JSON, export them, and render PNG previews. The workshop and CLI messages are in French.

No license has been selected for the original Galbe code or assets. Third-party components retain their [own terms](THIRD_PARTY.md).

## Build and try

Use Python 3, [Rust](https://rust-lang.github.io/rustup/cross-compilation.html) (edition 2024) with the `wasm32-unknown-unknown` target, and Node.js 22 or later. Run these commands from the repository root.

```sh
python3 -IB portable/build.py web host
python3 -IB studio/assembler.py
out=$(mktemp -d)
node dist/galbe-agent.cjs --vide --requete examples/Turbine.json --sortie "$out/Turbine.galbescene"
node dist/galbe-rendu.cjs "$out/Turbine.galbescene" --sortie "$out/Turbine.png" --largeur 640 --echantillons 4
```

Open `dist/galbe.html` directly in a modern browser and choose a recipe from the examples menu. The image above comes from the [turbine recipe](examples/Turbine.json).

## Native Rattle CLI

On x86-64 Linux, use Bazel 9.3.1 and the [pinned Rattle toolchain](https://github.com/anthropics/rattle/tree/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle#building-from-source). Set `RATTLE_DIR` to that checkout’s `rattle` directory, which contains `build/rattle`. Run these commands in Bash to build the CLI with proof checking disabled.

```bash
bazel --batch build "--override_module=rattle=$RATTLE_DIR" --output_groups=code @rattle//library/{core,os,access,heap,global,alloc,std}
mkdir -p dist
args=()
for crate in core os access heap global alloc std; do
    args+=("$crate=bazel-bin/external/rattle+/library/$crate/$crate.rti")
done
"$RATTLE_DIR/build/rattle" build --unproved --crate-name galbe --output dist/galbe-native \
    --library-crates core,os,access,heap,global,alloc,std "${args[@]}" galbe=src/main.rt,core,std
dist/galbe-native stats 36 < examples/noeud.galbe
```

The optional `bash tests/verifier.sh "$RATTLE_DIR"` path checks proofs and runs the native tests. Its Bazel build was interrupted while checking the Rattle standard library during this release check.

The [grid contract](src/main.rt) covers the conversion from cells to grid points. The portable build compiles the same geometry sources with Rust after removing the Rattle contract. Mesh behavior has its own tests. The project lacks a CAD constraint solver and direct `.blend` editing. See [third-party credits and licenses](THIRD_PARTY.md).

## En français

[Télécharger Galbe](https://raw.githubusercontent.com/hichembenamara/galbe/main/downloads/Galbe-22ea1cb.zip) · [Voir la turbine en mouvement](docs/turbine.mp4)

Décompressez l’archive, ouvrez `Galbe/galbe.html` dans un navigateur sur ordinateur, puis choisissez **Scène → Ouvrir…**. Sélectionnez `Turbine.galbescene` et cliquez sur **Lecture**. L’atelier fonctionne hors ligne, sans installation.

Galbe est un petit essai inachevé et non maintenu, commencé pour tester Rattle. J’ai dirigé Codex et Claude pendant le développement. L’atelier et les commandes locales construisent des maillages à partir de recettes, animent des scènes et produisent des exports GLB et des rendus PNG.
