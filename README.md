# Design System Oracle

Describe UI in plain language ("settings page with a profile form and a danger zone"). The app
retrieves the relevant components from a component library, generates TSX that uses only those
components, validates it, and renders it live in a sandbox. Model providers are pluggable:
Claude (Anthropic API) or any OpenAI-compatible API (OpenAI, OpenRouter, Groq, Ollama, LM Studio, vLLM).

**Status:** Phase 0 (provider layer) and Phase 1 (ingestion and retrieval) are done. Generation,
live preview, validation and the product UI come next.

## Quick start

```bash
pnpm install
cp .env.example .env      # fill in CHAT_* (and EMBED_* if not using the local default)
pnpm providers:check      # one real call per configured provider: OK/FAIL + latency
pnpm vendor               # clone shadcn/ui at the pinned commit into vendor/
pnpm ingest               # data/components.json, data/tokens.json, data/index.json
pnpm eval:retrieval       # recall@5 per query and overall
pnpm dev                  # http://localhost:3000/search
```

`pnpm test` runs the unit and contract tests, `pnpm lint` and `pnpm typecheck` the static checks.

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

## Eval

`eval/queries.json` holds 20 realistic UI requests with the components each should use.
`pnpm eval:retrieval` prints recall@5 per query and overall for the configured embedding provider,
saves `eval/results/retrieval-<provider>.json`, and rebuilds `eval/results/retrieval.md` with one
column per provider run so far. To compare providers, change `EMBED_*`, then `pnpm ingest` and
`pnpm eval:retrieval` again.

Results: not recorded yet. The cloud environment this phase was built in could not reach
huggingface.co, and no other embedding key was available. See "Known limits".

## Known limits

- The `form` component has no Radix docs page upstream, so its record has no description.
- `openai-compat` embeddings ignore document/query `kind`; models that want prefixes (nomic, bge) lose a little recall.
- The library's own dependencies (radix-ui, cmdk, recharts, …) are installed at the versions shadcn's
  app uses at the pinned commit, ready for the Phase 3 preview.

## License

shadcn/ui is MIT licensed; its license is copied to `vendor/shadcn/LICENSE.md` by `pnpm vendor`.
