#!/usr/bin/env bash
# Vendor design-system guideline pages (Carbon, GOV.UK, Primer) into vendor/guidelines/<source> at pinned commits.
# Re-run to refresh; change a *_COMMIT to upgrade.
set -euo pipefail
# Keep upstream LF line endings on Windows, where core.autocrlf=true would break frontmatter parsing.
export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.autocrlf GIT_CONFIG_VALUE_0=false

CARBON_COMMIT=5e9cd1da43c32d3d3b991dc947b427f674da61a8
GOVUK_COMMIT=c19043fa2ed84d06b430c7504340c889cc5099ab
PRIMER_COMMIT=87f799f202ec95df15c99f473c9c0c803da8e6b3
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/vendor/guidelines"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# vendor <name> <repo> <commit> <license files...> -- <sparse patterns...>
vendor() {
  local name=$1 repo=$2 commit=$3; shift 3
  local licenses=() patterns=()
  while [ "$1" != "--" ]; do licenses+=("$1"); shift; done; shift
  patterns=("$@")
  local dir="$TMP/$name"
  mkdir -p "$dir"
  git -C "$dir" init -q
  # Windows: Carbon has file names with quotes outside the sparse set; let checkout skip past them.
  git -C "$dir" config core.protectNTFS false
  git -C "$dir" remote add origin "https://github.com/$repo"
  git -C "$dir" sparse-checkout set --no-cone "${licenses[@]}" "${patterns[@]}"
  git -C "$dir" fetch -q --depth 1 origin "$commit"
  git -C "$dir" checkout -q FETCH_HEAD
  rm -rf "$OUT/$name"
  mkdir -p "$OUT/$name"
  for l in "${licenses[@]}"; do [ -f "$dir/$l" ] && cp "$dir/$l" "$OUT/$name/$l"; done
  echo "$commit" > "$OUT/$name/COMMIT"
  echo "$repo" > "$OUT/$name/REPO"
}

# Copy matching files with the leading prefix stripped, so paths read components/<x>/... and patterns/...
copy_pages() { # <name> <prefix> <find args...>
  local name=$1 prefix=$2; shift 2
  (cd "$TMP/$name/$prefix" && find "$@" -type f -print0 | while IFS= read -r -d '' f; do
    mkdir -p "$OUT/$name/$(dirname "$f")"; cp "$f" "$OUT/$name/$f"
  done)
}

vendor carbon carbon-design-system/carbon-website "$CARBON_COMMIT" LICENSE NOTICE -- \
  'src/pages/components/*/usage.mdx' 'src/pages/patterns/**/*.mdx'
copy_pages carbon src/pages components patterns -name '*.mdx' \( -path 'components/*/usage.mdx' -o -path 'patterns/*' \)

vendor govuk alphagov/govuk-design-system "$GOVUK_COMMIT" LICENSE.txt LICENCE.txt LICENSE -- \
  'src/components/*/index.md' 'src/patterns/*/index.md'
copy_pages govuk src components patterns -name 'index.md'

vendor primer primer/design "$PRIMER_COMMIT" LICENSE LICENSE.md -- \
  'content/components/**/*.mdx' 'content/ui-patterns/**/*.mdx'
copy_pages primer content components ui-patterns -name '*.mdx'

for s in carbon govuk primer; do
  echo "Vendored $s: $(find "$OUT/$s" -name '*.md*' | wc -l) pages"
done
