# Caldera Reef in a browser

The production portfolio runs as Blood compiled to WebAssembly, using the official Blood 0.0.19 browser host and a WebGPU shader with a Canvas 2D fallback. `web/` is its source and build directory; `site/` is the Caddy-served production root.

## Open the preview

Build `dist/` (below), then serve its contents over HTTPS or localhost. For example:

```sh
cd dist
python3 -m http.server 8000 --bind 127.0.0.1
```

Open `http://127.0.0.1:8000/`. Any static server that serves ES modules and `.wasm` files works. An ordinary `file://` tab blocks module and Wasm requests.

Click, tap or scroll to dive. The manta dissolves into 3,664 points that spell Raufi Musaddiq. Hover over the name to stir the lettering. Press the name to turn it back into a manta and open the project map. The manta logo in the top left replays the entrance. Tap again during the transition to skip it. Use the wheel, drag vertically or press Page Up / Page Down to move between sections. `S` opens Sonar; click a signal or use `1` through `6` to open a project. Move over the manta to disturb its points. Escape dismisses Sonar and dialogs. Click a project screenshot to enlarge it. `P` toggles motion, `R` toggles reduced motion, and dragging the reef current changes the animation phase. The app reads the browser's reduced-motion preference on startup.

Use the **Work** link or Sonar to get to Richmod and try the coffee demo. Under **Agents**, try Handoff, Review, Watch or Release with both All good and Break it. The links in the contact and share sections are ordinary HTML links. Sharing uses the QR image; the browser host has no clipboard or native share command.

To check which renderer is active in Chromium, look at the hidden `#status` element in the Elements panel. `Blood / Wasm / WebGPU` means the host created the WebGPU pipeline. `Blood / Wasm / Canvas 2D` means it selected the fallback. Both paths require the upstream host modules.

## Rebuild

Install [Blood 0.0.19](https://github.com/anomalyco/blood/releases/tag/v0.0.19) and its Clang/wasm-ld toolchain. From the repository root, run `./web/build.sh test`. The script checks the six upstream module hashes, stages the shared Blood files into `.build/`, runs the web package's tests, check and lint, builds a zero-import `wasm32-unknown-unknown` module optimized for size (`z`), and assembles `dist/`. `./web/build.sh` skips the tests. It requires Bash, `sha256sum`, `cp` and `cat`. There is no package manager, bundler or Node step.

The source archive includes the files used by this build, in the same relative locations as the repository. The separate native desktop package has its own instructions and renderer.

The separate ledger check (`web/replay/README.md` in the source archive) tests 768 combinations of duplicates, additional purchases and conflicting amounts in an independently runnable package.

The production home is staged from `dist/` by `scripts/stage-blood.sh site`. Validate the build on a non-live branch first; never run the stage script on the live branch before validation. `python3 scripts/check-blood.py site` validates the staged output, and `python3 scripts/measure-blood.py web/dist` records measurements for the build.

## Architecture

- `native/{geometry,wing,ledger,model,models,agents,layout,gallery,sonar}.blood` provide the geometry, interactions, project gallery, studies and Sonar shared with Linux. The Richmod demo assigns purchase IDs from the visitor’s choice, sums whole rupiah once per purchase and flags conflicting amounts. Its tests replay a record 100 times. All records are local examples.
- `src/surface.blood` implements the frame interface consumed by `pkg/ui/web/js/window.js` (ABI 2). It uses handles owned by `std.hot`. Coordinates arrive in sixteenths of a CSS pixel and timestamps in nanoseconds. Only the five populated planes need readers: quads, runs, UTF-8 text, controls and accessible names. This app has no editable fields.
- `src/paint.blood` packs the fixed-size records, linear premultiplied colors and text runs. The upstream renderer draws the runs on a transparent 2D label canvas even in WebGPU mode. The upstream host creates and updates its accessibility mirror.
- `lettering/` samples Dela’s TrueType contours using the same Blood rasterizer as the native build. `src/signature.blood` animates the sampled letters.
- `src/ocean.blood` sends the scene parameters, manta grid, fish, beams and particles as instances. `src/ui.wgsl`, prefixed at build time with the site's `lighting.wgsl`, implements the host's `quad_vs` and `quad_fs` entry points. It adapts the site's `principles.wgsl` projection, lighting and derivative filtering, including five animated tendrils, a three-sample offset wing shadow and anti-aliased eyespots. It uses the upstream render pass with its existing uniform, storage and clip bindings.
- `host/*.js` are byte-for-byte copies of [anomalyco/blood v0.0.19, pkg/ui/web/js](https://github.com/anomalyco/blood/tree/v0.0.19/pkg/ui/web/js). `host.sha256` and `notices/` accompany them. The application supplies its own Blood, WGSL, static HTML/CSS and the original artwork. No custom JavaScript or JavaScript graphics bridge is included; the staged home adds no JavaScript beyond the upstream host.

## Water and lighting

The three images in `water/` were rendered offline from the live site's own `lighting.wgsl` and `ocean.wgsl` at phase 0.103 with the interface and moving foreground fish excluded. They include the dark basin, light shafts, distant shoals, coral and its projected shadows. The matching plate is selected by viewport aspect ratio. On WebGPU the shader recomputes the waves above the sunlit part of the water on every animated frame. It uses the live site's noise, refraction and lighting equations, blending out over the static plate. The animated patch covers up to 68% of the width and 22.3% of the height. Pointer movement shifts the light and steers the moving fish. Canvas 2D uses the static water plate with the Blood shapes.

## Scope

The browser build emits drawing commands rather than uploading the standalone CPU renderer's framebuffer. The upstream host exposes one instanced pass without an image sampler, a depth attachment or arbitrary extra render passes. CSS composites the Caldera and reef plates and positions project artwork on the host’s controls. The hero uses Dela, and the other text uses the host's system font. The reef background, fish, lighting and workflow illustrations differ from the historical JavaScript home. The 3D manta uses a smaller mesh and fewer shadow samples. Canvas 2D uses graduated strips and simple shapes; there is no WebGL backend.

The staged production home carries production metadata (title, description, canonical URL, Open Graph and Twitter tags) and a static text version with fragment links, so text and section links remain available without relying on the canvas. It uses no additional JavaScript beyond the upstream Blood host. The accessible mirror covers actions. Verify the actual phone, browser and GPU combinations before changing the renderer, particularly at high device pixel ratios. The stock host uses up to 3× pixel density and can fall back to Canvas at initialization. A runtime device loss requires reloading the page. Performance measurements describe only the recorded conditions; see `BENCHMARK.md`.
