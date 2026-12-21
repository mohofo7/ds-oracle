#!/usr/bin/env bash
# Vendor shadcn/ui (new-york-v4 registry, docs, examples, theme) into vendor/shadcn at a pinned commit.
# Re-run to refresh; change SHADCN_COMMIT to upgrade.
set -euo pipefail
# Keep upstream LF line endings on Windows, where core.autocrlf=true would break frontmatter parsing.
export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.autocrlf GIT_CONFIG_VALUE_0=false

SHADCN_COMMIT=c666d3cf934de461faf5ebfb24717cf06ab3bbd5
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="$ROOT/vendor/shadcn"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

git -C "$TMP" init -q
git -C "$TMP" remote add origin https://github.com/shadcn-ui/ui
git -C "$TMP" sparse-checkout set --no-cone \
  apps/v4/registry/new-york-v4/ui \
  apps/v4/registry/new-york-v4/hooks \
  apps/v4/registry/new-york-v4/examples \
  apps/v4/content/docs/components/radix \
  apps/v4/app/globals.css \
  apps/v4/package.json \
  LICENSE.md
git -C "$TMP" fetch -q --depth 1 origin "$SHADCN_COMMIT"
git -C "$TMP" checkout -q FETCH_HEAD

SRC="$TMP/apps/v4"
rm -rf "$DEST"
mkdir -p "$DEST/lib"
cp -r "$SRC/registry/new-york-v4/ui" "$SRC/registry/new-york-v4/hooks" "$SRC/registry/new-york-v4/examples" "$DEST/"
rm -f "$DEST"/{ui,hooks,examples}/_registry.ts
cp -r "$SRC/content/docs/components/radix" "$DEST/docs"
cp "$SRC/app/globals.css" "$DEST/globals.css"
cp "$SRC/package.json" "$DEST/upstream-package.json"
cp "$TMP/LICENSE.md" "$DEST/LICENSE.md"

# `cn` is a path alias upstream; provide it so the files typecheck on their own.
cat > "$DEST/lib/utils.ts" <<'TS'
import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
TS

cat > "$DEST/tsconfig.json" <<'JSON'
{
  "extends": "../../tsconfig.json",
  "compilerOptions": {
    "baseUrl": ".",
    "paths": {
      "cn": ["./lib/utils.ts"],
      "@/registry/new-york-v4/*": ["./*"],
      "@/lib/utils": ["./lib/utils.ts"]
    }
  },
  "include": ["ui/**/*.tsx", "hooks/**/*.ts", "lib/**/*.ts"]
}
JSON

echo "$SHADCN_COMMIT" > "$DEST/COMMIT"
echo "Vendored shadcn/ui @ ${SHADCN_COMMIT:0:7}: $(ls "$DEST/ui" | wc -l) components, $(ls "$DEST/examples" | wc -l) examples"
