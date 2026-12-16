# Design System Oracle

Describe UI in plain language ("settings page with a profile form and a danger zone"). The app
retrieves the relevant components from a component library, generates TSX that uses only those
components, validates it, and renders it live in a sandbox. Model providers are pluggable:
Claude (Anthropic API) or any OpenAI-compatible API (OpenAI, OpenRouter, Groq, Ollama, LM Studio, vLLM).

**Status:** Phases 0–5 are done: provider layer, ingestion and retrieval, generation, the sandboxed
live preview, validation with a repair loop, and the studio UI (chat, editable code, click-to-edit,
history, export). Shipping (Phase 6) comes next.

## Quick start

```bash
pnpm install
cp .env.example .env      # fill in CHAT_* (and EMBED_* if not using the local default)
pnpm providers:check      # one real call per configured provider: OK/FAIL + latency
pnpm vendor               # clone shadcn/ui at the pinned commit into vendor/
pnpm ingest               # data/components.json, data/tokens.json, data/index.json
pnpm eval:retrieval       # recall@5 per query and overall
pnpm dev                  # http://localhost:3000 (generate + preview), /search
pnpm eval:generation      # plan, generate, validate and repair on the 20 eval queries
pnpm eval:render          # render that output in the preview frame
```

`pnpm test` runs the unit and contract tests, `pnpm test:e2e` the Playwright end-to-end tests (with a fake
model server), `pnpm lint` and `pnpm typecheck` the static checks. `pnpm dev` and `pnpm build` run
`pnpm preview:build` first.

## Providers

Every model call goes through two interfaces in `lib/providers/types.ts`:

- `EmbeddingProvider`: `embed(texts, "document" | "query")`
- `ChatProvider`: `complete(req)` and `stream(req)`, with optional JSON-schema structured output

Config is read and validated (zod) in one place, `lib/config.ts`. Switching provider is a `.env`
change only. Keys stay in server-side env vars; they are never sent to the browser or logged.

| `CHAT_PROVIDER` | Notes |
|---|---|
| `anthropic` | Messages API via `@anthropic-ai/sdk`. Needs `CHAT_API_KEY`. Structured output via a forced tool call. |
| `openai-compat` | Chat Completions via `openai` with `CHAT_BASE_URL`. Key optional (local servers). Structured output via `response_format: json_schema`; if the server rejects it, falls back to a JSON-only prompt. |

| `EMBED_PROVIDER` | Notes |
|---|---|
| `local` (default) | `@huggingface/transformers`, `Xenova/all-MiniLM-L6-v2` unless `EMBED_MODEL` is set. No key. Downloads the model from huggingface.co on first use. |
| `openai-compat` | `POST {EMBED_BASE_URL}/embeddings`: OpenAI, Ollama (`http://localhost:11434/v1`, e.g. `nomic-embed-text`), LM Studio, vLLM. |
| `voyage` | Voyage AI, the embeddings provider Anthropic recommends. Needs `EMBED_API_KEY`. Sends `input_type` document/query. |

To offer more than one chat model in the app, add `CHAT_2_*` to `CHAT_5_*` (same fields as `CHAT_*`), for
example a local Ollama model next to Claude. `GET /api/providers` lists their ids (never keys or URLs) and the
studio shows a model switcher.

`completeJson()` in `lib/providers/structured.ts` validates structured output with zod and retries once
with the validation error. Contract tests (`tests/contract/`) run one suite against every adapter with
HTTP mocked by msw.

## Ingestion and retrieval

- `scripts/vendor.sh` sparse-clones shadcn/ui (new-york-v4 registry, examples, Radix docs, theme CSS)
  at a pinned commit into `vendor/shadcn` (gitignored).
- `pnpm ingest` writes one record per component to `data/components.json`: name, description,
  exports and sub-components, the Radix primitive it wraps, props per exported component
  (react-docgen-typescript, falling back to the TS compiler API) and up to 3 examples. Design tokens
  (CSS variables, light and dark) go to `data/tokens.json`. Each component is embedded from
  name + description + prop names + example summary into `data/index.json`, together with the
  provider `id` and `dimensions`. `pnpm ingest --no-embed` skips the embedding step.
- If the index was built with another provider or dimension count, loading fails with
  "run pnpm ingest".
- `lib/retrieve.ts` is hybrid search: cosine similarity plus a boost (+0.3) for components named in the
  query (kebab-case, PascalCase or plural; half when the name sits inside a longer matched name, such as
  "dialog" in "alert dialog"). It returns the top-k with scores.
- `/search` shows the results with the score breakdown, props tables and an example. It is a plain
  GET form, fully keyboard operable.

## Generation

`lib/generate/pipeline.ts` runs two calls:

1. **Planner** (structured output, zod-validated): splits the request into UI parts, each with candidate
   components from the catalog and a reason. It sees the whole catalog (name + description) and, when an
   index exists, the top semantic search hits. Names not in the catalog are dropped and reported.
2. **Generator** (streamed): gets the full API (exports, props, examples) of only the planned components
   and the design-token classes, and writes one TSX file that default-exports a component, imports only
   those components (plus `react`, `lucide-react`, `sonner`), and uses tokens instead of raw colors.

`POST /api/generate { prompt, provider? }` streams NDJSON: `plan`, `context`, `code` deltas, then `done`
(code, token usage, timings) or `error`. With `revise: { plan, code, feedback }` it skips planning and asks the
generator to update its previous code: the feedback is either a validation report (repair) or the user's
follow-up instruction.

## Live preview

Generated code is untrusted, so it only runs inside `<iframe sandbox="allow-scripts">`: an opaque origin
that can't touch the app's DOM, cookies or storage (set `NEXT_PUBLIC_PREVIEW_URL` to serve the frame from a
separate domain as well). `pnpm preview:build` prebuilds a module registry with React, `lucide-react`,
`sonner` and every vendored component, plus the library's Tailwind theme. In the frame, esbuild-wasm compiles
the TSX, the Tailwind browser compiler generates the classes it uses, and an error boundary catches
render errors. Code goes in and results (rendered, compile error, runtime error) come back via
`postMessage`. The page has mobile/tablet/desktop viewports and a light/dark switch.

## Validation and repair

Every result is checked in the browser before the user sees it as done:

- **Type check** (`lib/validate/typecheck.ts`): the TypeScript compiler runs in a Web Worker against the
  library's own `.d.ts` (emitted from the vendored components) plus React's and lucide-react's types.
  `pnpm preview:build` packs them into `public/preview/build/types.json` (about 7 MB, 1 MB gzipped, loaded on
  the first check).
- **Lint** (`lib/validate/lint.ts`): no raw colors (hex, `rgb()`, Tailwind palette classes like
  `text-red-500`; use tokens), no bare HTML where the library has a component (`<button>`, `<input
  type="checkbox">`, `<table>`, …), only allowed imports, and a default export.
- **Render and accessibility**: the preview frame reports compile and runtime errors and runs axe-core on the
  rendered result. Serious and critical violations count as problems.
- **Network lockdown**: the frame is served with a CSP (`lib/preview-csp.ts`) that allows only its own
  scripts and styles, so generated code can't make requests.

If anything fails, the problems go back to the generator ("Validation found these problems…") and the
result is checked again, up to 3 repairs. The chat shows the problem count per attempt, for example `3 → 1 → 0`.

## Studio

- Chat on the left, the generated code in the middle (editable: changes re-check and re-render after a short
  pause), the preview on the right.
- **Click-to-edit**: "Pick element", then click something in the preview. The preview's copy of the code
  carries the source line of each JSX element, so the next instruction goes to the model scoped to that
  line ("Change only the element that starts at line 23…").
- **Components used**, with links to their docs and the planner's reason for each.
- **History**: a version per turn, "Save version" for manual edits, and restore.
- **Export**: copy the code or download `Generated.tsx`.

## Eval

`eval/queries.json` holds 20 realistic UI requests with the components each should use.
`pnpm eval:retrieval` prints recall@5 per query and overall for the configured embedding provider,
saves `eval/results/retrieval-<provider>.json`, and rebuilds `eval/results/retrieval.md` with one
column per provider run so far. To compare providers, change `EMBED_*`, then `pnpm ingest` and
`pnpm eval:retrieval` again.

`pnpm eval:generation` runs the planner and generator for each query with the configured chat provider, then
the same checks as the app (lint, type check, render and axe in headless Chromium) and up to 3 repairs
(`--retries N`, `--limit N`). It records first-pass and final success, average repairs, component recall and
precision against the expected components, imports that don't exist, tokens and latency
(`eval/results/generation.md`, one row per provider; run it once per `CHAT_*` setting to compare two models). `pnpm eval:render` renders that code in the
real preview frame in headless Chromium and counts what renders (`eval/results/render.md`).

Results so far:

- **Preview runtime:** all 166 library examples that use only allowed imports render
  (`pnpm eval:render --examples`, `eval/results/render-examples.md`).
- **Accessibility of the library itself:** axe finds issues in some of those examples too, mostly
  `color-contrast` (13) and `button-name` (13, icon-only buttons without a label in the examples).
- **Retrieval, generation and the repair loop with real models:** not recorded yet. The cloud environment
  these phases were built in could not reach huggingface.co and had no model keys. Run the evals locally with
  your `.env`. With the fake model server the pipeline works end to end (draft with a lint problem, one
  repair, clean).

## Known limits

- `esbuild.wasm` is about 14 MB and the type bundle about 7 MB (each loaded once, then cached).
- Click-to-edit only finds elements whose component passes unknown props through to the DOM (most of the
  library does). The scope is an instruction to the model, not enforced; check the diff in History.
- Some axe findings come from the library's defaults (for example muted text contrast), so the repair loop
  can spend its retries on problems the model can't fix within the rules.
- History lives in the page only; a reload starts fresh (no database, by design).

- The `form` component has no Radix docs page upstream, so its record has no description.
- `openai-compat` embeddings ignore document/query `kind`; models that want prefixes (nomic, bge) lose a little recall.
- The library's own dependencies (radix-ui, cmdk, recharts, …) are installed at the versions shadcn's
  app uses at the pinned commit.

## License

shadcn/ui is MIT licensed; its license is copied to `vendor/shadcn/LICENSE.md` by `pnpm vendor`.
