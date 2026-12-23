# Caldera Reef for the web

Blood 0.0.19 compiles the portfolio to WebAssembly. The browser tries WebGL2 first, then WebGPU and Canvas 2D. Inspect the hidden `#status` field for the active renderer. Devices with a very short or narrow screen, or browsers that block Wasm or the module, can use the text edition at `/#work`.

## Run

Install [Blood 0.0.19](https://github.com/anomalyco/blood/releases/tag/v0.0.19), Clang, wasm-ld and `patch`. From the repository root:

```sh
./web/build.sh test
python3 -m http.server 8000 --bind 127.0.0.1 --directory web/dist
```

Open `http://127.0.0.1:8000/`. To test the production paths, run `scripts/stage-blood.sh site` in a non-live worktree and serve `site/` instead. Run `python3 scripts/check-blood.py site` and the browser smoke tests described in the main README.

Click, tap or scroll to enter. The manta breaks into 3,664 points that form the name. Tap the name or press **S** to open Sonar. Tap the water to splash it, hold to pull the points and release to let the manta reform. Choose a project signal or use 1–6. **Explore Soundloop** opens the first project. Drag its gold ribbon horizontally to turn it, or tap to open the larger viewer. The logo replays the entrance. **P** pauses and **R** toggles reduced motion. The coffee review uses local sample data. See [replay](replay/README.md) for its independent ledger test.

## Architecture

- `native/` contains shared Blood layout, project, interaction, Sonar and workflow logic. `art/` holds type, the portrait, other project screenshots and the QR share card.
- `lettering/` samples the Dela outlines with Blood’s own rasterizer and compresses the samples at build time. `src/signature.blood` animates the resulting points.
- `src/surface.blood` implements Blood’s ABI 2 event and frame interface. `src/paint.blood` emits 80-byte instances, label runs, controls and accessible names. `src/density.blood` keeps hit testing in logical coordinates while reducing the drawing buffer on dense phones.
- The six files in `host/` come from [anomalyco/blood v0.0.19](https://github.com/anomalyco/blood/tree/v0.0.19/pkg/ui/web/js). `host.sha256` checks those originals. The build applies `renderer/host.patch` to the staged host for WebGL2 selection and input pacing. `runtime.sha256` pins all seven distributed modules. Refresh it after reviewing intentional changes with `(cd web/dist && sha256sum host/*.js) > web/runtime.sha256`.
- The manta flies over the original Caldera contours. WebGL2 calculates the relief in `renderer/basin.frag`. WebGPU and Canvas 2D reuse the procedural Blood rasterizer in `native/caldera.blood` at each viewport size.
- `src/waves.blood` advances a 128×32 damped height field in fixed 1/120-second steps. On WebGL2, `renderer/basin.frag` uses its slopes and curvature to refract the procedural water surface. Swells, taps, dragging and holds drive the field. Its update rate is independent of the display refresh rate.
- `native/colony.blood` generates the branch skeleton once. The host reads 64-byte branch records and the 4 KiB surface from the last six words of the frame header and two additional plane readers. `renderer/webgl.js` builds a light-space depth map of the resting colony when it uploads the geometry. The coral shader samples it as the branches sway. It derives pores, ridges and shifting highlights from the local coordinates.
- `native/soundloop.blood` and the `reef.vert` and `reef.frag` shaders project the ribbon and its crossing in perspective. Projected filaments replace the mesh on software and WebGPU. `native/reef_fallback.blood` draws the simplified underwater scene for those backends. `src/ui.wgsl` and `src/lighting.wgsl` supply the WebGPU manta and water highlights.

## Phones

On high-density devices 356–560 CSS pixels wide, the host receives a half-sized surface expanded by the compositor. This reduces the canvas pixel count by 75% at the same display density. Vertical drags follow the finger, with velocity-based settling. The interactive view handles its own gestures. The text edition uses native document scrolling. The browser and hardware decide the display cadence.
