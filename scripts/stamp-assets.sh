#!/bin/sh
# Re-stamp the two asset references in site/index.html with a short content hash.
# Cloudflare caches /assets/* for 4h while the HTML is dynamic, so the ?v= in the
# HTML is the only thing that makes an edited stylesheet or script reach a reader
# immediately. Re-run after changing the section renderer, simulation or styles.
#
# Usage: scripts/stamp-assets.sh [repo-root]
#   With no argument the repo root is resolved from this script's own location,
#   so it works from any working directory.
set -eu

root=${1:-$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)}
index="$root/site/index.html"

[ -f "$index" ] || { echo "stamp-assets: no index.html at $index" >&2; exit 1; }
[ -f "$root/site/assets/style.css" ] || { echo "stamp-assets: no site/assets/style.css under $root" >&2; exit 1; }
stamp() {
  file=$1
  target=$2
  test -f "$root/site/assets/$file"
  grep -Fq "assets/$file" "$target"
  hash=$(sha256sum "$root/site/assets/$file" | cut -c1-10)
  sed -i -E "s|assets/$file([?]v=[0-9a-f]+)?|assets/$file?v=$hash|g" "$target"
}
stamp principles.wgsl "$root/site/assets/sections.js"
stamp workflows.wgsl "$root/site/assets/workflows.js"
stamp workflows.js "$root/site/assets/sections.js"
stamp terrain.wgsl "$root/site/assets/sections.js"
stamp echo.wasm "$root/site/assets/sections.js"
stamp manta-og.jpg "$index"
stamp musaddiqr-story.jpg "$index"
stamp opening.webp "$root/site/assets/sections.css"
stamp opening-mobile.webp "$root/site/assets/sections.css"
stamp terrain.webp "$root/site/assets/sections.css"
stamp sections.js "$index"
stamp sections.css "$index"
css=$(sha256sum "$root/site/assets/style.css" | cut -c1-10)

# The legal pages (/privacy/, /terms/) share style.css and add legal.css.
legal=$(sha256sum "$root/site/assets/legal.css" | cut -c1-10)
for page in "$root/site/privacy/index.html" "$root/site/terms/index.html"; do
  [ -f "$page" ] || continue
  sed -i \
    -e "s|assets/style\.css\(\?v=[0-9a-f]*\)\{0,1\}|assets/style.css?v=$css|g" \
    -e "s|assets/legal\.css\(\?v=[0-9a-f]*\)\{0,1\}|assets/legal.css?v=$legal|g" \
    "$page"
done
printf 'legal.css?v=%s\n' "$legal"

# The videos and posters live in motion/out (mounted at assets/motion/). Their file
# names never change between renders, so they get the same ?v= treatment.
for f in projects.mp4 agents.mp4 projects-poster.jpg agents-poster.jpg; do
  src="$root/motion/out/$f"
  [ -f "$src" ] || continue
  h=$(sha256sum "$src" | cut -c1-10)
  esc=$(printf '%s' "$f" | sed 's/\./\\./g')
  sed -i "s|assets/motion/$esc\(\?v=[0-9a-f]*\)\{0,1\}|assets/motion/$f?v=$h|g" "$index"
  printf '%s?v=%s\n' "$f" "$h"
done
