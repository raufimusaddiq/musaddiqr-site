# Caldera Reef for the web

Blood 0.0.19 compiles the portfolio to WebAssembly. The browser tries WebGL2 first, then WebGPU and Canvas 2D. Inspect the hidden `#status` field for the active renderer. Devices with a very short or narrow screen, or browsers that block Wasm or the module, can use the text edition at `/#work`.

## Run

Install [Blood 0.0.19](https://github.com/anomalyco/blood/releases/tag/v0.0.19), Clang, wasm-ld and `patch`. From the repository root:

```sh
./web/build.sh test
python3 -m http.server 8000 --bind 127.0.0.1 --directory web/dist
```

Open `http://127.0.0.1:8000/`. To test the production paths, run `scripts/stage-blood.sh site` in a non-live worktree and serve `site/` instead. Run `python3 scripts/check-blood.py site` and the browser smoke tests described in the main README.

Click, tap or scroll to enter. The manta breaks into 3,664 points that form the name. Tap the name or press **S** to open Sonar. Tap the water to splash it, hold to pull the points and release to let the manta reform. Choose a project signal or use 1–6. The logo replays the entrance. **P** pauses and **R** toggles reduced motion. The coffee review uses local sample data. See [replay](replay/README.md) for its independent ledger test.

## Architecture

- `native/` contains shared Blood layout, project, interaction, Sonar and workflow logic. `art/` holds the shared fonts and textures. The desktop app also reads the individual sprites in `art/native/`.
- `lettering/` samples the Dela outlines with Blood’s own rasterizer and compresses the samples at build time. `src/signature.blood` animates the resulting points.
- `src/surface.blood` implements Blood’s ABI 2 event and frame interface. `src/paint.blood` emits 80-byte instances, label runs, controls and accessible names. `src/density.blood` keeps hit testing in logical coordinates while reducing the drawing buffer on dense phones.
- The six files in `host/` come from [anomalyco/blood v0.0.19](https://github.com/anomalyco/blood/tree/v0.0.19/pkg/ui/web/js). `host.sha256` checks those originals. The build applies `renderer/host.patch` to the staged host for WebGL2 selection and input pacing. `runtime.sha256` pins all seven distributed modules. Refresh it after reviewing intentional changes with `(cd web/dist && sha256sum host/*.js) > web/runtime.sha256`.
- `renderer/webgl.js` submits the instance data to the WebGL2 shaders. `src/ui.wgsl` and `src/lighting.wgsl` implement the WebGPU path. Both project the manta in 3D, cast its shadow and animate surface highlights above the same artwork. Canvas 2D draws a simpler fallback.
- `src/seascape.blood` moves the distant water and foreground coral at different speeds. `water/` contains aligned wide, square and tall texture pairs exported from the earlier reef shaders. They retain the original lighting and coral shadows. The WebGL2 and WebGPU shaders recalculate the sunlit wave patch, while Blood updates fish and particle motion.

## Phones

On high-density devices 356–560 CSS pixels wide, the host receives a half-sized surface expanded by the compositor. This reduces the canvas pixel count by 75% at the same display density. Vertical drags follow the finger, with velocity-based settling. The interactive view handles its own gestures. The text edition uses native document scrolling. The browser and hardware decide the display cadence.
