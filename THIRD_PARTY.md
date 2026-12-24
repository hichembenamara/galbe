# Third-party credits

## Included material

[A pinned example from Anthropic’s Rattle repository](https://github.com/anthropics/rattle/tree/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/tests/outside) is the upstream reference for `BUILD.bazel`, `essai/BUILD.bazel`, and `MODULE.bazel`. The two targets have Galbe-specific names, and the module uses a command-line override for the local Rattle checkout. [The upstream default proof tactic import](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/tests/dialect/earliest/proofs/Lib.antt) is also used in `proofs/Lib.antt` and `essai/proofs/Lib.antt`. Those files carry the upstream Apache-2.0 terms. See the [license](docs/licenses/rattle/LICENSE) and [upstream notice](docs/licenses/rattle/NOTICE).

The noise function in `cinema/shaders/commun.glsl` adapts David Hoskins’s *Hash without Sine*. The [MIT notice preserved with the upstream attribution](https://gist.github.com/davidar/5f9677a0ccfbd63d7a8657ad9af3a856) is included in [hoskins-MIT.txt](docs/licenses/hoskins-MIT.txt). The tone curve in `cinema/shaders/fin.frag` adapts [Krzysztof Narkowicz’s ACES fit](https://knarkowicz.wordpress.com/2016/01/06/aces-filmic-tone-mapping-curve/), which the author offers under CC0 1.0 or MIT. Galbe uses the CC0 option for that contribution.

The renderer uses two published mathematical recipes. [Jorge Jimenez’s interleaved gradient noise](https://www.iryoku.com/next-generation-post-processing-in-call-of-duty-advanced-warfare/) provides the dithering formula in `studio/image.cjs` and `studio/lumiere.js`. [Martin Roberts’s R₂ sequence](https://math.stackexchange.com/questions/2360055/combining-low-discrepancy-sets-to-produce-a-low-discrepancy-set) provides the sampling increments in `studio/lumiere.js`.

The retained examples are Galbe recipes and test fixtures. The README image is rendered by Galbe from `examples/Turbine.json`. The examples include a synthetic studio panorama in `examples/Prisme.json` and a small RGB normal map in `examples/Orion.json`. The browser uses system fonts. The source files include no vendored fonts, external models, Blender inventory or Blender manual text. The downloadable archive is a separate build, described below. The retained command descriptions and examples in `studio/commandes.json` describe Galbe. The original Blender identifiers and mappings were removed.

## Portable download

[Galbe-22ea1cb.zip](downloads/Galbe-22ea1cb.zip) contains the offline editors, three Node.js scripts, an example recipe and its editable scene. The WebAssembly embedded in the build uses the Rust 1.100.1 standard library. The archive includes the Rust copyright, MIT and Apache-2.0 texts and the standard library dependency notices under `docs/licenses/rust/`, alongside the Rattle and shader notices in `docs/licenses/`. Keep the notices with the files.

Galbe rendered the frames of [the turbine animation](docs/turbine.mp4) from [the same recipe](examples/Turbine.json) as the still. FFmpeg encoded the silent H.264 video. No encoder is bundled.

## External tools and references

- [Rattle](https://github.com/anthropics/rattle) is an external build dependency under Apache-2.0 with separately licensed third-party components. Its [upstream notices](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/NOTICE) list those components.
- [Bazel](https://github.com/bazelbuild/bazel/blob/9.3.1/LICENSE), [Python](https://docs.python.org/3/license.html), and [Rust](https://www.rust-lang.org/policies/licenses) are external build tools. Their licenses are Apache-2.0, the PSF license and notices, and MIT or Apache-2.0, respectively.
- [Node.js](https://github.com/nodejs/node/blob/v22.22.1/LICENSE) runs the CLI and tests. [Playwright](https://github.com/microsoft/playwright/blob/main/LICENSE) runs optional browser tests. Node.js is MIT with bundled-component notices, and Playwright is Apache-2.0. No copies are distributed here.
- [Sculta](https://github.com/wrong-nebula/sculta) inspired the idea of text-driven modeling. Blender served as a behavior reference in development, including for subdivision creases. Neither program is required by this copy.

No license has been selected for the original Galbe code or assets.
