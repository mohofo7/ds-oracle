#!/usr/bin/env bash
# Turn the newest recorded demo video (pnpm demo:record) into docs/demo.gif.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VIDEO="$(ls -t "$ROOT"/test-results/*/video.webm | head -1)"
PALETTE="$(mktemp --suffix .png)"
trap 'rm -f "$PALETTE"' EXIT
FILTERS="fps=8,scale=960:-1:flags=lanczos"
ffmpeg -loglevel error -y -i "$VIDEO" -vf "$FILTERS,palettegen=max_colors=96" "$PALETTE"
ffmpeg -loglevel error -y -i "$VIDEO" -i "$PALETTE" -lavfi "$FILTERS [x]; [x][1:v] paletteuse=dither=bayer:bayer_scale=4" "$ROOT/docs/demo.gif"
echo "docs/demo.gif: $(du -h "$ROOT/docs/demo.gif" | cut -f1)"
