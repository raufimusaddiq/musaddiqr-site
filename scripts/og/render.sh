#!/bin/sh
# Render the site posters, icons, Open Graph image and Instagram Story.
# Usage: scripts/og/render.sh [path-to-chrome]
set -eu
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
exec python "$here/render.py" "$@"
