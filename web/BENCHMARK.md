# Caldera Reef: browser measurements

23 December 2026 · Chromium 158.0.8127.18 · Linux x86-64 on an AMD EPYC VM · Blood 0.0.19

The comparison uses the public [musaddiqr.com](https://musaddiqr.com/) page and the browser preview served on localhost. The production scripts `sections.js` and `ocean.js`, stylesheet `sections.css`, and shaders `principles.wgsl` and `lighting.wgsl` matched the checkout at `97da37f`. The CDN rewrote the email link and added its email decoder. No production files were changed.

## WebGPU · queue submissions per second

Chromium reported Google SwiftShader, a software adapter. Both pages used WebGPU. The table shows the mean of two four-second windows per scene and build. A higher rate and shorter gaps are better. The p95 columns use the nearest-rank 95th percentile of the combined intervals between consecutive submissions within each window.

| CSS viewport | Scene | Live backing | Blood backing | Live per second | Blood per second | Difference | Live p95 | Blood p95 |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| 1280×800 | opening | 839×524 | 1280×800 | 6.62 | 3.25 | -51.0% | 267.0 ms | 482.7 ms |
| 1280×800 | hero | 839×524 | 1280×800 | 2.62 | 4.12 | +57.2% | 691.4 ms | 273.6 ms |
| 390×844 | opening | 448×971 | 390×844 | 8.87 | 8.87 | 0.0% | 213.5 ms | 237.8 ms |
| 390×844 | hero | 448×971 | 390×844 | 1.87 | 12.37 | +560.0% | 1028.6 ms | 158.2 ms |

## Canvas 2D · drawings per second

A second Chromium configuration disabled WebGPU. The table uses two four-second windows per scene and build. The test counted the live renderer’s specific #041929 background fill and the Blood renderer’s base canvas clear, once per scene frame. During an earlier trial, the live reef had three full-size fills per frame. This run counts only the base color. Each count is checked against animation callbacks. The fallback uses simpler art, especially for the manta.

| CSS viewport | Scene | Live backing | Blood backing | Live per second | Blood per second | Difference | Live p95 | Blood p95 |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| 1280×800 | opening | 1472×920 | 1280×800 | 23.49 | 60.00 | +155.5% | 58.5 ms | 17.9 ms |
| 1280×800 | hero | 1472×920 | 1280×800 | 32.82 | 59.25 | +80.5% | 42.8 ms | 17.0 ms |
| 390×844 | opening | 448×971 | 390×844 | 52.38 | 60.00 | +14.6% | 25.2 ms | 17.2 ms |
| 390×844 | hero | 448×971 | 390×844 | 58.44 | 58.41 | -0.1% | 21.6 ms | 19.4 ms |

## Sonar in the Blood preview

The website has no equivalent Sonar scene. One window per size and renderer gives a preliminary rate.

| Viewport | Renderer | Per second | Median gap | p95 gap |
|---|---|---:|---:|---:|
| 1280×800 | Canvas 2D | 50.92 | 18.7 ms | 26.5 ms |
| 390×844 | Canvas 2D | 59.06 | 16.7 ms | 22.2 ms |
| 1280×800 | WebGPU | 4.25 | 237.1 ms | 420.6 ms |
| 390×844 | WebGPU | 8.75 | 112.8 ms | 196.5 ms |

## How to read the numbers

- Each sample used a fresh headless Chromium process, a single foreground page, device pixel ratio 1, motion enabled and the same viewport. The live measurements and the final preview measurements ran in separate batches on the same machine. The public page was also paired with the previous revision during development. Other services were using this VM. Short windows and low sample counts make small differences inconclusive.
- The test harness installed timing probes before page load. It verified the active renderer, waited for at least four frames and another 1.7 seconds, then measured the moving opening without input. It clicked near the center, verified the reef was visible and waited another 3.15 seconds before measuring the hero. Sonar had a separate warm-up. Loads, screenshots, navigation and shader initialization were outside the measurement windows.
- The WebGPU samples count calls to `GPUQueue.submit`. The two scenes use one submission per animated frame on both pages. The harness also recorded `requestAnimationFrame` callbacks for comparison. These counts measure submission cadence. They cannot establish when each frame reached a screen or the GPU time per pass.
- The viewport is the browser’s CSS size. The backing columns show the canvas pixel dimensions. Production uses an adaptive budget of 440,000 pixels on SwiftShader. The upstream host renders at the viewport size for DPR 1. This compares the actual renderer choices at matching viewports. It does not isolate language or shader speed.
- The live site renders dynamic terrain, layered textures and full reef lighting. The Blood build combines a projected WebGPU manta and shadow with existing image plates, instanced fish and a moving patch of refracted light above the sunlit reef. The underwater floor and coral shadows are pre-rendered. Their workloads and output differ.
- There was no physical GPU, iPhone, Safari, battery, thermal or display-latency measurement here. The 390×844 run is desktop Chromium with a narrow viewport. Browser results are separate from the earlier CPU-only Wasmtime and native Linux benchmarks.

## Individual samples

| Path | CSS width | Scene | Build | Run | Frames | Seconds | Per second | Median gap | p95 gap |
|---|---:|---|---|---:|---:|---:|---:|---:|---:|
| canvas | 390 | hero | blood | 1 | 234 | 4.000 | 58.50 | 16.7 ms | 18.1 ms |
| canvas | 390 | hero | live | 1 | 232 | 4.009 | 57.87 | 16.7 ms | 23.0 ms |
| canvas | 390 | hero | blood | 2 | 236 | 4.047 | 58.31 | 16.7 ms | 20.7 ms |
| canvas | 390 | hero | live | 2 | 236 | 4.000 | 59.00 | 16.6 ms | 20.3 ms |
| canvas | 390 | opening | blood | 1 | 240 | 4.000 | 60.00 | 16.7 ms | 16.9 ms |
| canvas | 390 | opening | live | 1 | 221 | 4.034 | 54.78 | 16.8 ms | 24.1 ms |
| canvas | 390 | opening | blood | 2 | 240 | 4.000 | 60.00 | 16.7 ms | 17.6 ms |
| canvas | 390 | opening | live | 2 | 200 | 4.002 | 49.97 | 18.3 ms | 29.8 ms |
| canvas | 390 | sonar | blood | 1 | 238 | 4.030 | 59.06 | 16.7 ms | 22.2 ms |
| canvas | 1280 | hero | blood | 1 | 234 | 4.000 | 58.50 | 16.7 ms | 16.9 ms |
| canvas | 1280 | hero | live | 1 | 127 | 4.045 | 31.39 | 31.7 ms | 44.2 ms |
| canvas | 1280 | hero | blood | 2 | 240 | 4.000 | 60.00 | 16.7 ms | 17.1 ms |
| canvas | 1280 | hero | live | 2 | 138 | 4.028 | 34.26 | 26.6 ms | 40.0 ms |
| canvas | 1280 | opening | blood | 1 | 240 | 4.000 | 60.00 | 16.7 ms | 17.8 ms |
| canvas | 1280 | opening | live | 1 | 84 | 4.064 | 20.67 | 46.1 ms | 60.4 ms |
| canvas | 1280 | opening | blood | 2 | 240 | 4.000 | 60.00 | 16.7 ms | 18.4 ms |
| canvas | 1280 | opening | live | 2 | 107 | 4.067 | 26.31 | 35.3 ms | 46.6 ms |
| canvas | 1280 | sonar | blood | 1 | 204 | 4.006 | 50.92 | 18.7 ms | 26.5 ms |
| gpu | 390 | hero | blood | 1 | 57 | 4.000 | 14.25 | 68.3 ms | 141.2 ms |
| gpu | 390 | hero | live | 1 | 12 | 4.000 | 3.00 | 306.4 ms | 710.2 ms |
| gpu | 390 | hero | blood | 2 | 42 | 4.000 | 10.50 | 84.8 ms | 169.6 ms |
| gpu | 390 | hero | live | 2 | 3 | 4.000 | 0.75 | 518.4 ms | 1028.6 ms |
| gpu | 390 | opening | blood | 1 | 41 | 4.000 | 10.25 | 90.2 ms | 178.9 ms |
| gpu | 390 | opening | live | 1 | 43 | 4.000 | 10.75 | 89.8 ms | 102.2 ms |
| gpu | 390 | opening | blood | 2 | 30 | 4.002 | 7.50 | 133.0 ms | 245.0 ms |
| gpu | 390 | opening | live | 2 | 28 | 4.000 | 7.00 | 127.9 ms | 220.1 ms |
| gpu | 390 | sonar | blood | 1 | 35 | 4.000 | 8.75 | 112.8 ms | 196.5 ms |
| gpu | 1280 | hero | blood | 1 | 16 | 4.000 | 4.00 | 251.8 ms | 374.4 ms |
| gpu | 1280 | hero | live | 1 | 11 | 4.000 | 2.75 | 395.2 ms | 691.4 ms |
| gpu | 1280 | hero | blood | 2 | 17 | 4.000 | 4.25 | 237.1 ms | 273.6 ms |
| gpu | 1280 | hero | live | 2 | 10 | 4.003 | 2.50 | 358.9 ms | 443.0 ms |
| gpu | 1280 | opening | blood | 1 | 13 | 4.000 | 3.25 | 302.9 ms | 456.8 ms |
| gpu | 1280 | opening | live | 1 | 30 | 4.000 | 7.50 | 130.5 ms | 216.3 ms |
| gpu | 1280 | opening | blood | 2 | 13 | 4.001 | 3.25 | 312.5 ms | 525.7 ms |
| gpu | 1280 | opening | live | 2 | 23 | 4.000 | 5.75 | 168.8 ms | 267.4 ms |
| gpu | 1280 | sonar | blood | 1 | 17 | 4.003 | 4.25 | 237.1 ms | 420.6 ms |

## Visual fidelity and load

The WebGPU version animates the brightest patch of surface water with the live wave equations. The three backgrounds use wide, square and portrait renders of the site's own reef and its projected coral shadows. The Blood host does not re-light the entire seafloor each frame. Canvas uses the static surface image.

For a visible check, I compared three 1280×800 Chromium screenshots: the public page, the earlier brighter preview and this version. These are individual frames at different phases. Values are 8-bit grayscale (Pillow L, 0 is black). They check the range of light and dark in each region, not pixel identity.

| Region in CSS pixels (x, y) | Live | Earlier preview | Revised preview |
|---|---:|---:|---:|
| Upper water, 98th percentile (64–767, 69–143) | 201 | 134 | 209 |
| Name area, median (384–895, 200–503) | 37 | 84 | 36 |
| Lower water, 5th percentile (346–895, 616–703) | 9 | 13 | 9 |

One additional run summed decoded resource body sizes at the opening and again after entering the reef. The live page loaded 445 kB then 1,858 kB cumulative. The preview loaded 690 kB then 1,257 kB cumulative. These sizes exclude headers; the local server served uncompressed files and the public site used CDN compression. The figures precede the small CSS change that signs the opening with the owner's name. The performance runs used the same Wasm and shaders as the final archive.

## Validation

The native package passed 41 tests; the browser package passed 12 and the lettering generator passed one. Independent builds of the submitted Blood code produced the same frame data over 344 snapshots, including both coffee choices. A stress run read 3,255 frame snapshots in three sessions. Each session's Wasm linear memory remained at 2,359,296 bytes after warm-up. That figure excludes browser, GPU, texture, and compositor memory.

The preview's animation file captures 179 browser frames at controlled 64 ms simulation steps. Playback illustrates the choreography. Use the measurements above to evaluate performance.
