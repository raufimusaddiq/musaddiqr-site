# Caldera Reef · Blood edition

Raufi Musaddiq’s portfolio as a native Linux application and a standalone Wasm module. The two targets share the renderer, layout, controls, content and interaction model. Both use software rasterization. All application code is in Blood. The two package dependencies, `image` and `gpu`, are pinned to the official [Blood 0.0.19 release](https://github.com/anomalyco/blood/tree/v0.0.19).

## Try it

From the extracted folder containing `art/`, run `./reef`. The supplied executable is for Linux x86-64-v3 with glibc 2.36 or newer and a local 24-bit TrueColor X11 display. XWayland can supply this display on a Wayland desktop. The window uses the X protocol over a local socket. Keys assume a standard Linux X11 keyboard mapping. Choose a desktop window of at least 840 × 600 or a tall window around 390 × 844.

- Click, scroll, or press Enter to descend from the opening. Move the pointer to steer the parallax and scatter fish.
- Press **S** or click **Sonar**. A pulse gathers 1,664 points into a manta. Move through it to disturb the formation. Click for a radial splash or hold to draw the points toward you. Hover over a colored signal for its preview in wide windows. Click a signal or press **1–6** to open the corresponding project. Escape returns from Sonar.
- Use the wheel, ↑ / ↓ or Page Up / Page Down to scroll. ← / → move between projects. Home and End jump to the hero and contact. Click the Soundloop ribbon to enlarge it, then drag to rotate it. Click a screenshot to enlarge it.
- **P** pauses motion. **R** toggles reduced motion. Drag the reef current control to scrub the phase. Escape dismisses the current dialog or closes the window.
- In Richmod, compare the two coffee records. In the workflow player, switch between Handoff, Review, Watch and Release, then choose All good or Break it.
- Outbound links use `xdg-open` on demand. The app offers the address through the X clipboard if launch fails. Clipboard ownership lasts while the app stays open. The Share dialog also displays a QR code. Privacy and Terms are summaries of the website documents.

No window is required for PNG export or the benchmark:

```sh
./reef --shot 1280 800 opening manta.png
./reef --shot 1280 800 sonar sonar.png
./reef --shot 1280 800 11 gate.png 1 break
./reef --bench 1280 800 60
```

`--shot` accepts fractional viewport positions. Position 0 is the hero, 1 the work title and 2–7 the six projects. In a wide viewport the studies occupy 8–10, the scenario player 11, About 12 and Contact 13. In a compact viewport the corresponding positions are 8–13, 14, 15 and 16. The optional scenario path is 0–3.

## Build from source

Use Blood 0.0.19 and Clang 16+ with `wasm-ld` available to the compiler. Commands run from the package directory. The first build fetches the two pinned packages.

```sh
blood pkg fetch
blood test --release
blood check
blood lint
blood build --release --opt 3 -o reef
blood build reef --release --opt 3 --emit cdylib --target wasm32-unknown-unknown -o reef.wasm
./reef --pack reef.art
```

## Rendering and limits

`manta.blood` projects the animated wing mesh and five tendrils, shades the surface, casts an offset shadow and softens silhouette edges. `ocean.blood` animates the reef layers, fish and shafts of light. `paint.blood` uses bilinear interpolation and mip levels for screenshots. `font.blood` reads the packaged TrueType outlines and builds coverage masks in Blood. `models.blood` draws the moving workflow diagrams with shaded vector shapes. `sonar.blood` contains the interactive point cloud.

The reef uses the same generated branch geometry as the web renderer. `caldera.blood` calculates the original opening relief from two height fields. `reef_fallback.blood` draws the software version of the ocean. `soundloop.blood` projects a twisted ribbon for the first project. The browser adds WebGL2 shading and wave simulation. Blood's `gpu.RowLayout` computes the frame-transfer pitch. Its simulator does not rasterize. There is no JavaScript, Node, browser document, GPU driver, third-party window toolkit or graphics library in the app.

Use the bundled, trusted assets only. The desktop app reads `art/` in the launch directory or `../art/` from the native source directory. Blood’s `image.decode` reads WebP, PNG and JPEG directly. The font code is specific to their TrueType tables and character set. This is an experimental port built with a pre-alpha compiler. The live site remains separate.

## Wasm interface

The Wasm archive includes `reef.wasm` and the matching `reef.art`. A Wasm runtime with SIMD and a frame consumer are required. The module imports nothing; it does not contain a browser page. `surface.blood` defines the exported interface. Arguments below are Wasm integers except `f64` coordinates and times, and the opaque `i64` handle. Pass lengths in bytes. Keep the handle's full 64-bit pattern, including its high bit.

1. Instantiate without imports. Call `__wasm_call_ctors()` once. Reserve space using `blood_alloc(length,16)`, copy the exact `.art` bytes into `memory`, and call `reef_open(width,height,ptr,length)`. A zero handle signals failure. Release the upload buffer with `blood_free(ptr,length)`. Use only the packaged art; it is a trusted resource.
2. `reef_stride(width,aligned)` returns RGBA8 row pitch. `aligned=0` gives tight rows, `1` pads rows to 256 bytes for WebGPU copies. Reserve `pitch * height` bytes. A dimension must be at most 4096, with a minimum width of 320 and height of 380.
3. `reef_frame(handle,dtSeconds:f64,aligned,outPtr,capacity)` advances the scene and fills the output with top-to-bottom RGBA8. It returns the required written size or zero on failure. Ignore row padding. Reacquire memory views after calls that can grow Wasm memory. Use `dt=0` for a fixed frame.
4. `reef_event(handle,kind,a:f64,b:f64)` accepts 1 pointer move (pixels), 2 scroll (viewport delta in a), 3 click (pixels), 4 key (key code in a), 5 release, 6 action ID, 7 resize. Recompute stride and capacity on resize. A nonzero result is an action ID. Actions 1, 7, 42 are enter, pause, Sonar. Actions 14–19 select projects, 20–23 select workflows and 24–25 change the outcome. Host-only operations such as opening links and clipboard are returned to the caller.
5. `reef_scene(handle,position:f64,seconds:f64,path,broken)` sets a deterministic pose. Position -1 selects the opening. For Sonar, set the hero, send action 42 and advance at least 1.34 seconds. `reef_close(handle)` retires the session. Free the output buffer with `blood_free`.

The `.art` file is `REEF` followed by 40 little-endian lengths and their byte payloads. Empty slots preserve the original image numbering. The fonts are in slots 37–39. No external assets are fetched by the module.
