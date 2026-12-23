#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
sha256sum -c host.sha256
mkdir -p .build .letters dist/{host,art}
cp lettering/*.blood ../native/outline.blood .letters/
(
  cd .letters
  if [ "${1:-}" = test ]; then
    blood test --release
    blood check
    blood lint
  fi
  blood build --release -o sample
  ./sample
)
cp src/*.blood .build/
for f in geometry wing ledger model models agents layout gallery sonar; do cp "../native/$f.blood" .build/; done
(
  cd .build
  if [ "${1:-}" = test ]; then
    blood test --release
    blood check
    blood lint
  fi
  blood build reef --release --opt 3 --target wasm32-unknown-unknown --emit cdylib -o ../dist/surface.wasm
)
cp host/*.js dist/host/
cp -r notices dist/
cp public/* dist/
cp ../site/assets/{avatar,richmod,moon,chatz,literouter,sorot,inbox}.webp ../site/assets/{musaddiqr-story.jpg,manta-180.png,fonts/dela.woff2} dist/art/
cp ../site/assets/reef/{caldera-wide,caldera-tall,wide-deep,tall-deep}.webp dist/art/
cp water/*.webp dist/art/
cp ../native/assets/{17.png,34.png,Dela-OFL.txt} dist/art/
cat ../site/assets/lighting.wgsl src/ui.wgsl >dist/host/ui.wgsl
