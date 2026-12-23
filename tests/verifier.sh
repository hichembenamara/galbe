#!/usr/bin/env bash
set -euo pipefail

rattle=$(realpath "${1:?Indiquer le répertoire rattle qui contient build/rattle}")
test -x "$rattle/build/rattle" || { echo "Compilateur Rattle absent" >&2; exit 1; }
cd "$(dirname "$0")/.."
build=(bazel --batch build "--override_module=rattle=$rattle" --define=checked=off)
"${build[@]}" //:galbe //essai:volume
test "$(bazel-bin/essai/volume)" = '12 64 64'
python3 -IB tests/meshes.py "$PWD/bazel-bin/galbe"
python3 -IB tests/profil.py "$PWD/bazel-bin/galbe"
python3 -IB tests/sections.py "$PWD/bazel-bin/galbe"
python3 -IB tests/reseau.py "$PWD/bazel-bin/galbe"
python3 -IB tests/liaison.py "$PWD/bazel-bin/galbe"
python3 -IB tests/volumes.py "$PWD/bazel-bin/galbe"
python3 -IB tests/fluides.py "$PWD/bazel-bin/galbe"
python3 -IB tests/motifs.py "$PWD/bazel-bin/galbe"
python3 -IB tests/champs.py "$PWD/bazel-bin/galbe"
python3 -IB tests/rails.py "$PWD/bazel-bin/galbe"
python3 -IB tests/panorama.py "$PWD/bazel-bin/galbe"
python3 -IB tests/contacts.py "$PWD/bazel-bin/galbe"

# Seule une obligation de preuve sur le résultat de plafonner valide ce test.
tmp=$(mktemp -d temoin.XXXXXXXX)
trap 'rm -rf -- "$tmp"' EXIT
cp -R essai/. "$tmp/"
sed 's/else { limite }/else { demande }/' essai/src/main.rt > "$tmp/src/main.rt"
if "${build[@]}" "//$tmp:volume" > "$tmp/log" 2>&1; then
    echo "La version fautive a été acceptée." >&2
    exit 1
fi
if ! grep -Fq 'plafonner-ensures-as-written' "$tmp/log" || ! grep -Fq 'goal returns' "$tmp/log"; then
    cat "$tmp/log" >&2
    exit 1
fi
echo "Contrat vérifié et variante fautive rejetée sur le résultat."
