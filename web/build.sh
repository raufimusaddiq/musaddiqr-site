#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

opt=${BLOOD_WEB_OPT:-z}
case "$opt" in
  3|s|z) ;;
  *) echo "BLOOD_WEB_OPT must be 3, s or z" >&2; exit 2 ;;
esac

stage=$(mktemp -d .dist.XXXXXX)
trap 'rm -rf "$stage"' EXIT

mkdir -p .build .letters "$stage"/{host,art}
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
  blood build reef --release --opt "$opt" --target wasm32-unknown-unknown --emit cdylib -o "../$stage/surface.wasm"
)
cp host/*.js "$stage/host/"
(cd "$stage" && sha256sum -c ../host.sha256)
cp -R notices "$stage/notices"
cp public/* "$stage/"
cp ../site/assets/{avatar,richmod,moon,chatz,literouter,sorot,inbox}.webp ../site/assets/{musaddiqr-story.jpg,manta-180.png,fonts/dela.woff2} "$stage/art/"
cp plates/{caldera-wide,caldera-tall,wide-deep,tall-deep}.webp "$stage/art/"
cp water/*.webp "$stage/art/"
cp ../native/assets/{17.png,34.png,Dela-OFL.txt} "$stage/art/"
cat ../site/assets/lighting.wgsl src/ui.wgsl >"$stage/host/ui.wgsl"

if [ -e dist ] || [ -L dist ]; then
  old=$(mktemp -d .build/dist.XXXXXX)
  mv dist "$old/"
fi
mv "$stage" dist
trap - EXIT
