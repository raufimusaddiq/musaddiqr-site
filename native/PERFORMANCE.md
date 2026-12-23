# Caldera Reef • original 23 December 2026 measurements

These historical measurements apply to `d4ad4ce`, before the shared artwork change.

Blood 0.0.19, release mode with `--opt 3`. Linux x86-64, AMD EPYC 9754 VM, four vCPUs. All tests use software graphics. The machine also ran other services. Results are measurements from this machine, not guarantees for another machine.

## Renderer frame time in milliseconds

Six warm-up frames, then 60 measured frames per scene at fixed 1/60-second simulation steps. Median and nearest-rank p95. Native timing covers update and drawing. Wasmtime 51.0.0 timing includes calling the export from a test harness and writing RGBA to aligned linear memory. Neither includes window presentation, screenshots, or startup. The return row reuses the warmed renderer for the hero after the other sections.

| Size | Scene | Native median | Native p95 | Wasm median | Wasm p95 |
|---|---|---:|---:|---:|---:|
| 390×844 | opening | 10.55 | 12.81 | 13.07 | 19.87 |
| 390×844 | hero | 8.53 | 11.08 | 12.75 | 18.07 |
| 390×844 | work | 8.68 | 13.40 | 13.0 | 18.46 |
| 390×844 | agents | 8.58 | 10.54 | 13.48 | 19.11 |
| 390×844 | scenario | 7.01 | 8.71 | 11.4 | 16.83 |
| 390×844 | return | 7.87 | 8.86 | 12.82 | 20.63 |
| 390×844 | sonar | 8.30 | 9.29 | 12.56 | 15.88 |
| 1280×800 | opening | 21.08 | 26.26 | 27.04 | 29.94 |
| 1280×800 | hero | 28.59 | 37.54 | 38.61 | 52.02 |
| 1280×800 | work | 20.61 | 25.00 | 41.47 | 57.5 |
| 1280×800 | agents | 24.21 | 30.01 | 44.84 | 59.65 |
| 1280×800 | scenario | 16.38 | 20.14 | 23.92 | 32.38 |
| 1280×800 | return | 22.98 | 30.24 | 38.69 | 50.78 |
| 1280×800 | sonar | 18.91 | 22.53 | 29.32 | 43.48 |

The native benchmark recorded zero Blood heap allocations inside the measured drawing loops. The native process peaked at 121 MiB RSS at 1280×800. Wasm memory stayed at the same size within each run. The Wasm module has zero imports. The aligned 390-pixel row pitch is 1,792 bytes; the tight pitch is 1,560 bytes. Decoded images from both pitches matched.

## Window observations at 1280×800

The existing portfolio at 97da37f ran in Chromium with hardware acceleration and WebGPU disabled. The native executable ran directly against a local X11 server. Each run used a separate 24-bit Xvfb display. The sequence was browser, native, native, browser. I sampled a four-pixel-high horizontal strip at 55% of the display height roughly 220 times per second. Each observation lasted five seconds after a warm-up. A change is counted when that strip differs from the last sample. This estimates visible motion and can miss identical frames or count partial updates. It is not a GPU timer or a hardware FPS benchmark. PSS is the proportional memory of the full process tree, including the browser itself.

| Application | Scene | Visible changes/s, run 1 | Run 2 | Mean | Mean PSS (MiB) |
|---|---|---:|---:|---:|---:|
| Blood / X11 | opening | 41.4 | 42.2 | 41.8 | 119.5 |
| Blood / X11 | intro | 32.6 | 37.2 | 34.9 | 119.5 |
| Chromium / Canvas 2D | opening | 22.2 | 25.4 | 23.8 | 421.2 |
| Chromium / Canvas 2D | intro | 32.8 | 34.6 | 33.7 | 522.7 |

The website uses a sliced manta image for this fallback and the Blood version projects its own mesh. Texture filtering and lighting differ, too. The comparison measures these builds as used, not the speed of the languages in isolation. The full asset bundle is local on disk. No physical GPU, mobile device, power, battery or thermal measurements were made.

## Correctness

- All 38 Blood tests passed. `blood check` and `blood lint` completed; the image package emits advisory lints.
- Native and Wasm RGB output matched at all 12 fixed poses tested: opening, hero, Richmod, first study, blocked review and contact at both sizes above. This compares the two Blood builds, not their output against the original shaders.
- Tested tight and aligned RGBA, close/release, input, pause, resize, the two coffee decisions and eight scenario combinations. The native window also accepted synthetic keyboard and resize events under Xvfb.
- `gpu.RowLayout` supplies texture row layout only. All lighting, shadows, text, and edge filtering run in software. No WebGPU or WebGL canvas is attached to the standalone Wasm module.

## Reproduce native timing

Run `./reef --bench 390 844 60` and `./reef --bench 1280 800 60` from the extracted directory. Output is microseconds per frame. For Wasm, follow `README.md`, use `reef_scene` before each phase and time `reef_frame` with `aligned=1` and `dt=1/60`. Use the shipped trusted `reef.art` with the matching module.
