#!/usr/bin/env bash
# Vendor Mantine's docs data and core demos into vendor/mantine at the tag matching @mantine/core in package.json.
# Re-run to refresh; change MANTINE_COMMIT (and the @mantine/* versions) to upgrade.
set -euo pipefail
# Keep upstream LF line endings on Windows, where core.autocrlf=true would break frontmatter parsing.
export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.autocrlf GIT_CONFIG_VALUE_0=false

MANTINE_COMMIT=2dbbffe396822bd69c669bebc5604185862b86ab # tag 9.9.1
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="$ROOT/vendor/mantine"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

git -C "$TMP" init -q
git -C "$TMP" remote add origin https://github.com/mantinedev/mantine
git -C "$TMP" sparse-checkout set --no-cone \
  apps/mantine.dev/src/mdx/data/mdx-core-data.ts \
  packages/@docs/demos/src/demos/core \
  LICENSE
git -C "$TMP" fetch -q --depth 1 --filter=blob:none origin "$MANTINE_COMMIT"
git -C "$TMP" checkout -q FETCH_HEAD

rm -rf "$DEST"
mkdir -p "$DEST"
cp "$TMP/apps/mantine.dev/src/mdx/data/mdx-core-data.ts" "$DEST/"
cp -r "$TMP/packages/@docs/demos/src/demos/core" "$DEST/demos"
cp "$TMP/LICENSE" "$DEST/LICENSE"
echo "$MANTINE_COMMIT" > "$DEST/COMMIT"
echo "vendored mantine@$MANTINE_COMMIT into vendor/mantine"
