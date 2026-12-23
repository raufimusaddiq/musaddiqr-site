#!/usr/bin/env bash
# Stage the built Blood/WebGPU portfolio into a target site directory.
# Usage: scripts/stage-blood.sh <target-site-dir>
# Writes target/assets/blood-<hash>/ and then atomically replaces target/index.html.
# Only private temporary paths created by this run are ever removed.
set -euo pipefail
umask 022
export LC_ALL=C

die() { printf 'stage-blood: %s\n' "$*" >&2; exit 1; }

if [ "$#" -ne 1 ]; then
  die "usage: scripts/stage-blood.sh <target-site-dir>"
fi
target_arg=$1
[ -n "$target_arg" ] || die "target site directory is empty"
[ -d "$target_arg" ] || die "target site directory does not exist: $target_arg"
[ -w "$target_arg" ] || die "target site directory is not writable: $target_arg"
target=$(CDPATH= cd -- "$target_arg" && pwd -P) || die "cannot resolve target site directory"
[ "$target" != "/" ] || die "refusing to stage into /"

repo=$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P) || die "cannot resolve repository root"
web="$repo/web"
dist="$web/dist"
[ -d "$dist" ] && [ -f "$dist/index.html" ] && [ ! -L "$dist/index.html" ] || die "missing built index"
# Verify both pristine upstream sources and the eight reviewed runtime modules.
(cd "$web" && sha256sum -c --quiet host.sha256) || die "upstream source verification failed"
(cd "$dist" && sha256sum -c --quiet "$web/runtime.sha256") || die "browser release verification failed"

# Validate the page before touching the target.
if grep -Eiq 'noindex' "$dist/index.html"; then
  die "web/dist/index.html contains noindex"
fi
if grep -Eiq '<base([[:space:]]|/?>)' "$dist/index.html"; then
  die "web/dist/index.html already contains a <base> element"
fi
head_count=$(awk '
  {
    s = tolower($0)
    while (match(s, /<head([[:space:]]|>)/)) {
      n++
      s = substr(s, RSTART + RLENGTH)
    }
  }
  END { print n + 0 }
' "$dist/index.html")
[ "$head_count" -eq 1 ] || die "web/dist/index.html must contain exactly one <head>"

[ -d "$dist/host" ] && [ ! -L "$dist/host" ] || die "missing web/dist/host"
for dir in notices art; do
  [ -d "$dist/$dir" ] && [ ! -L "$dist/$dir" ] || die "missing web/dist/$dir"
  unsafe=$(find "$dist/$dir" \( -type l -o ! -type f ! -type d \) -print -quit)
  [ -z "$unsafe" ] || die "unsafe entry in web/dist/$dir: $unsafe"
done
actual_host=$(find "$dist/host" -mindepth 1 -maxdepth 1 -printf '%f\n' | sort)
expected_host=$(printf '%s\n' abi.js editor.js host.js render.js trap.js ui.wgsl window.js webgl.js text.js reef.vert reef.frag coral.vert coral.frag solid.frag ridges.frag noise.frag basin.frag | sort)
[ "$actual_host" = "$expected_host" ] \
  || die "web/dist/host must contain the reviewed modules and shaders"

for rel in \
  host/abi.js host/editor.js host/host.js host/render.js host/trap.js host/window.js \
  host/webgl.js host/text.js host/reef.vert host/reef.frag host/coral.vert host/coral.frag host/solid.frag host/ridges.frag host/noise.frag host/basin.frag host/ui.wgsl surface.wasm reef.css; do
  [ -f "$dist/$rel" ] && [ ! -L "$dist/$rel" ] || die "missing web/dist/$rel"
done

# List every staged file by its release-relative name, in stable order.
manifest=$(cd "$dist" && {
  printf '%s\n' \
    host/abi.js host/editor.js host/host.js host/render.js host/trap.js host/window.js \
    host/webgl.js host/text.js host/reef.vert host/reef.frag host/coral.vert host/coral.frag host/solid.frag host/ridges.frag host/noise.frag host/basin.frag host/ui.wgsl surface.wasm reef.css
  find notices art -type f -print
} | sort) || die "cannot list staged files"

mapfile -t files <<< "$manifest"
[ "${#files[@]}" -gt 0 ] || die "no files to stage"
for rel in "${files[@]}"; do
  case "$rel" in
    host/abi.js|host/editor.js|host/host.js|host/render.js|host/trap.js|host/window.js|host/ui.wgsl|host/webgl.js|host/text.js|host/reef.vert|host/reef.frag|host/coral.vert|host/coral.frag|host/solid.frag|host/ridges.frag|host/noise.frag|host/basin.frag)
      ;;
    surface.wasm|reef.css)
      ;;
    notices/*|art/*)
      ;;
    *) die "unexpected staged path: $rel" ;;
  esac
  [ -f "$dist/$rel" ] && [ ! -L "$dist/$rel" ] || die "invalid staged file: web/dist/$rel"
done

# Hash both release-relative names and file contents; keep 16 hex characters.
hash=$( {
  cd "$dist" || exit 1
  while IFS= read -r rel; do
    sha256sum -- "$rel" || exit 1
  done <<< "$manifest"
} | sha256sum | cut -c1-16 ) || die "cannot compute release hash"
[[ $hash =~ ^[0-9a-f]{16}$ ]] || die "invalid release hash: $hash"

assets_dir="$target/assets"
if [ -L "$assets_dir" ] || { [ -e "$assets_dir" ] && [ ! -d "$assets_dir" ]; }; then
  die "target assets path is not a real directory: $assets_dir"
fi
mkdir -p -- "$assets_dir" || die "cannot create $assets_dir"
[ -d "$assets_dir" ] && [ ! -L "$assets_dir" ] || die "target assets path is not a real directory: $assets_dir"

release="$assets_dir/blood-$hash"
tmp_stage=""
tmp_index=""
cleanup() {
  if [ -n "$tmp_stage" ]; then rm -rf -- "$tmp_stage" || true; fi
  if [ -n "$tmp_index" ]; then rm -f -- "$tmp_index" || true; fi
}
trap cleanup EXIT

tmp_stage=$(mktemp -d -- "$assets_dir/.blood-$hash.XXXXXX") || die "cannot create staging directory"
chmod 0755 -- "$tmp_stage" || die "cannot set staging directory permissions"
install -d -m 0755 -- "$tmp_stage/host" "$tmp_stage/notices" "$tmp_stage/art" \
  || die "cannot create staging directories"

for rel in "${files[@]}"; do
  install -d -m 0755 -- "$tmp_stage/$(dirname -- "$rel")" \
    || die "cannot create staging directory for $rel"
  install -m 0644 -- "$dist/$rel" "$tmp_stage/$rel" \
    || die "cannot stage $rel"
done

if [ -L "$release" ] || { [ -e "$release" ] && [ ! -d "$release" ]; }; then
  die "release path is not a regular directory: $release"
fi
if [ -d "$release" ]; then
  unsafe=$(find "$release" \( -type l -o ! -type f ! -type d \) -print -quit)
  [ -z "$unsafe" ] || die "unsafe entry in existing release: $unsafe"
  if ! diff -r "$tmp_stage" "$release" >/dev/null; then
    die "existing release directory does not match staged files: $release"
  fi
else
  mv -T -- "$tmp_stage" "$release" || die "cannot publish release directory: $release"
  tmp_stage=""
fi

index="$target/index.html"
if [ -L "$index" ] || { [ -e "$index" ] && [ ! -f "$index" ]; }; then
  die "target index is not a regular file: $index"
fi
tmp_index=$(mktemp -- "$target/.index.html.XXXXXX") || die "cannot create temporary index"
awk -v base="/assets/blood-$hash/" '
  BEGIN { done = 0 }
  {
    if (!done) {
      s = tolower($0)
      if (match(s, /<head([[:space:]][^>]*)?>/)) {
        end = RSTART + RLENGTH
        rest = substr($0, end + 1)
        print substr($0, 1, end)
        print "  <base href=\"" base "\">"
        if (rest != "") print rest
        done = 1
        next
      }
    }
    print
  }
  END { if (!done) exit 1 }
' "$dist/index.html" > "$tmp_index" || die "cannot render index.html"
chmod 0644 -- "$tmp_index" || die "cannot set index permissions"

base_count=$(grep -Eic '<base([[:space:]]|/?>)' "$tmp_index" || true)
[ "$base_count" -eq 1 ] || die "rendered index must contain exactly one <base>"
grep -Fq -- "<base href=\"/assets/blood-$hash/\">" "$tmp_index" || die "rendered index has wrong base href"
if grep -Eiq 'noindex' "$tmp_index"; then
  die "rendered index contains noindex"
fi

mv -f -- "$tmp_index" "$index" || die "cannot replace $index"
tmp_index=""
printf 'stage-blood: staged %s into %s\n' "$hash" "$target"
