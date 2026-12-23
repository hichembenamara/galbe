"""Le HDR d'une rampe est lu comme des RVB linéaires, sans image sur disque."""
import struct
import subprocess
import sys

def lancer(donnees, code=0):
    r = subprocess.run([sys.argv[1], "panorama"], input=donnees, capture_output=True, timeout=30)
    assert r.returncode == code, r.stderr[:200]
    return r.stdout

entete = b"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 4 +X 8\n"
ligne = bytes([2, 2, 0, 8, 8, *range(128, 136), 136, 64, 136, 32, 136, 131])
brut = b"".join(bytes((r, 64, 32, 131)) for r in range(128, 136))
rgb = b"".join(struct.pack("<fff", r/32, 2, 1) for r in range(128, 136))
for pixels in [ligne, brut]:
    assert lancer(entete+pixels*4) == struct.pack("<II", 8, 4)+rgb*4
for fichier in [b"", entete+ligne*3, entete+ligne*4+b"\0", entete+bytes([2, 2, 0, 8, 137, 64]),
                entete.replace(b"-Y", b"+Y")+brut*4, entete+bytes([255, 0, 0, 255])*32]:
    assert not lancer(fichier, 2)
print("HDR natif, rampe brute et RLE, valeurs linéaires et refus OK.")
