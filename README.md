# musaddiqr.com

My portfolio: a living reef written in [Blood](web/src) and compiled to WebAssembly.
Everything in the water, from the coral to the 3D models, is drawn by code. The page
uses WebGL2 and falls back to WebGPU, then Canvas 2D.

```
web/src/         the app, its simulation and its tests
web/lettering/   builds the outlines of the name
web/renderer/    WebGL2 renderer and shaders
web/host/        Blood's browser host, unmodified; renderer/host.patch adapts it
web/public/      page shell and styles
art/             fonts, screenshots and share card
site/            static pages served next to the app
scripts/         staging and checks
```

## Build

Needs Blood 0.0.19 with its Clang and wasm-ld toolchain.

```sh
./web/build.sh test                 # tests, lint and web/dist/
scripts/stage-blood.sh site         # site/assets/blood-<hash>/ and site/index.html
python3 scripts/check-blood.py site
```

After changing `web/renderer/webgl.js` or `host.patch`, review the result and refresh
the checksums: `(cd web/dist && sha256sum host/*.js) > web/runtime.sha256`.

Built files are not tracked. Staging adds the new bundle before it switches
`index.html`, so pointing it at the served `site/` folder publishes the build. Remove
the previous `blood-<hash>` folder once the new one is verified.

## Serve

```sh
docker compose -p musaddiqr-site up -d    # http://127.0.0.1:8280
python3 scripts/check-web.py http://127.0.0.1:8280/ chromium    # needs Playwright
```

Open the page with `?fps` to read frame times on a real phone. Nothing is sent anywhere.

Fonts and Blood's host keep their own licenses, in `art/` and `web/notices/`.
