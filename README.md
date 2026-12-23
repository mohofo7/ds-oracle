# Design System Oracle

Describe UI in plain language ("settings page with a profile form and a danger zone"). The app
retrieves the relevant components from a component library (shadcn/ui or Mantine), generates TSX that
uses only those components, checks it (types, lint rules, rendering, accessibility), repairs what fails,
and renders it live in a sandbox. Model providers are pluggable: Claude (Anthropic API) or any
OpenAI-compatible API (OpenAI, OpenRouter, Groq, Ollama, LM Studio, vLLM).

![Studio walkthrough: generate, repair, click-to-edit, dark mode, mobile view](docs/demo.gif)

<sub>Recorded from the running app with Claude Sonnet 5.5 (`DEMO_URL=http://127.0.0.1:3000 pnpm demo:record`,
then cut to the first minute and sped up 1.5×). The request, the repairs and the click-to-edit change are
real model output. `pnpm demo:record` without `DEMO_URL` records against the fake model server instead.</sub>

## Contents

- [Quick start](#quick-start) · [Architecture](#architecture) · [Providers](#providers) · [Libraries](#libraries)
- [Ingestion and retrieval](#ingestion-and-retrieval) · [Generation](#generation) · [Image input](#image-input) · [Fix an existing screen](#fix-an-existing-screen) · [States](#loading-empty-and-error-states) · [Compare layouts](#compare-layouts) · [Your own components](#your-own-components) · [Brand kit](#brand-kit) · [Guidelines](#guidelines) · [Live preview](#live-preview)
- [Validation and repair](#validation-and-repair) · [Studio](#studio) · [Gallery and access](#gallery-and-access)
- [Deploy](#deploy) · [Eval](#eval)
- [Known limits](#known-limits) · [What's next](#whats-next)

## Quick start

```bash
pnpm install
cp .env.example .env      # fill in CHAT_* (and EMBED_* if not using the local default)
pnpm providers:check      # one real call per configured provider: OK/FAIL + latency
pnpm vendor               # clone shadcn/ui, Mantine's docs and the guideline pages at pinned commits into vendor/
pnpm ingest               # data/<library>/components.json, tokens.json, index.json, data/guidelines/
pnpm dev                  # http://localhost:3000 (studio), /search
pnpm eval:retrieval       # recall@5 per query (--library mantine for Mantine; --guidelines for guideline recall@3)
pnpm eval:generation      # plan, generate, validate and repair on the 20 eval queries (--guidelines off|builtin,carbon,...)
pnpm eval:render          # render that output in the preview frame
pnpm gallery              # save full runs to data/gallery.json for the public /gallery page
```

`pnpm test` runs the unit and contract tests, `pnpm test:e2e` the Playwright end-to-end tests (with a fake
model server), `pnpm lint` and `pnpm typecheck` the static checks. `pnpm dev` and `pnpm build` run
`pnpm preview:build` first. `pnpm demo:record` re-records `docs/demo.gif`.

## Architecture

```mermaid
flowchart LR
  subgraph build["Build time"]
    V["pnpm vendor<br/>shadcn/ui + Mantine docs<br/>+ guideline pages<br/>(pinned commits)"] --> I["pnpm ingest<br/>catalog, tokens, guideline<br/>chunks, embeddings"]
    I --> D[("data/#lt;library#gt;/<br/>components.json<br/>tokens.json<br/>index.json")]
    I --> DG[("data/guidelines/<br/>#lt;source#gt;/chunks.json<br/>index.json")]
    V --> P["pnpm preview:build<br/>module registry, theme,<br/>type bundle, worker"]
  end

  subgraph server["Next.js server (keys live here only)"]
    G["POST /api/generate<br/>rate-limited"] --> PL["Planner<br/>structured output"]
    PL --> GE["Generator<br/>streams TSX"]
    R["Hybrid retrieval<br/>cosine + name boost"] --> PL
    D --> R
    D --> PL
    DG --> GR["Guideline retrieval<br/>top 3 per source"]
    PL --> GR
    GR --> GE
    RV["Guideline review<br/>structured output"]
    CP["ChatProvider<br/>anthropic | openai-compat"] --- PL
    CP --- GE
    EP["EmbeddingProvider<br/>local | openai-compat | voyage"] --- R
  end

  subgraph browser["Browser"]
    S["Studio<br/>chat, code, history"] -->|prompt| G
    GE -->|NDJSON stream| S
    S --> W["Analysis worker<br/>type check + lint"]
    S --> F["Sandboxed iframe<br/>esbuild-wasm, render,<br/>axe-core, CSP"]
    W -->|problems| S
    F -->|errors, a11y| S
    S -->|"repair (up to 3)"| G
    S -->|"code with no mechanical problems"| RV
    RV -->|"review findings"| S
  end

  P --> W
  P --> F
```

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

### Setup per provider

Put these in `.env`. Model ids change; take current ones from each provider's model list.

| Setup | Variables |
|---|---|
| Claude | `CHAT_PROVIDER=anthropic` `CHAT_MODEL=<model id>` `CHAT_API_KEY=sk-ant-…` |
| OpenAI | `CHAT_PROVIDER=openai-compat` `CHAT_BASE_URL=https://api.openai.com/v1` `CHAT_MODEL=<model id>` `CHAT_API_KEY=sk-…` |
| OpenRouter | `CHAT_PROVIDER=openai-compat` `CHAT_BASE_URL=https://openrouter.ai/api/v1` `CHAT_MODEL=<vendor/model>` `CHAT_API_KEY=…` |
| Groq | `CHAT_PROVIDER=openai-compat` `CHAT_BASE_URL=https://api.groq.com/openai/v1` `CHAT_MODEL=<model id>` `CHAT_API_KEY=…` |
| Ollama (local, free) | `ollama pull llama3.1`, then `CHAT_PROVIDER=openai-compat` `CHAT_BASE_URL=http://localhost:11434/v1` `CHAT_MODEL=llama3.1` |
| LM Studio (local) | Start its server, then `CHAT_PROVIDER=openai-compat` `CHAT_BASE_URL=http://localhost:1234/v1` `CHAT_MODEL=<loaded model>` |
| Embeddings, local | Nothing to set (default). |
| Embeddings, Voyage | `EMBED_PROVIDER=voyage` `EMBED_MODEL=voyage-3.5` `EMBED_API_KEY=…` |
| Embeddings, Ollama | `ollama pull nomic-embed-text`, then `EMBED_PROVIDER=openai-compat` `EMBED_BASE_URL=http://localhost:11434/v1` `EMBED_MODEL=nomic-embed-text` |

After changing `EMBED_*`, run `pnpm ingest` again: the index records which provider built it and refuses to
load with another. `pnpm providers:check` makes one real call per configured provider.

To offer more than one chat model in the app, add `CHAT_2_*` to `CHAT_5_*` (same fields as `CHAT_*`), for
example a local Ollama model next to Claude. `GET /api/providers` lists their ids (never keys or URLs) and the
studio shows a model switcher.

`completeJson()` in `lib/providers/structured.ts` validates structured output with zod and retries once
with the validation error. Contract tests (`tests/contract/`) run one suite against every adapter with
HTTP mocked by msw.

## Libraries

Both libraries go through the same path: vendor at a pinned commit, ingest into `data/<library>/`, build a
preview runtime and a type bundle, and generate with library-specific style rules. `lib/libraries.ts` lists
them; the studio and `/search` have a library switcher.

| | shadcn/ui | Mantine |
|---|---|---|
| Source | new-york-v4 registry, Radix docs, examples | `@mantine/core` 9.9.1, its docs data and demos |
| Components | 61 | 125 |
| Props from | react-docgen-typescript (TS compiler fallback) | `@mantine/core` declarations, own props only |
| Examples | docs usage + example files (up to 3) | demos that typecheck on their own (up to 3) |
| Imports | `@/components/ui/<name>`, `react`, `lucide-react`, `sonner` | `@mantine/core`, `@mantine/hooks`, `react`, `lucide-react` |
| Styling rules | Tailwind with design-token classes | Mantine style props and theme colors by name |
| Preview | Tailwind browser compiler + theme | Mantine stylesheet + `MantineProvider` |

## Ingestion and retrieval

- `scripts/vendor.sh` sparse-clones shadcn/ui (new-york-v4 registry, examples, Radix docs, theme CSS) and
  `scripts/vendor-mantine.sh` Mantine's docs data and core demos, each at a pinned commit, into `vendor/`
  (gitignored).
- `pnpm ingest` writes one record per component to `data/<library>/components.json`: name, description,
  search keywords (Mantine), exports and sub-components, props per exported component and up to 3 examples.
  Design tokens go to `tokens.json` (shadcn/ui: CSS variables, light and dark; Mantine: theme colors). Each
  component is embedded from name + description + keywords + prop names + example summary into
  `index.json`, together with the provider `id` and `dimensions`. `--library shadcn|mantine` ingests one;
  `--no-embed` skips the embedding step.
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
   and the library's style rules, and writes one TSX file that default-exports a component, imports only
   those components and the library's allowed extras, and uses tokens or theme colors instead of raw colors.

`POST /api/generate { prompt, provider?, library?, guidelines?, image?, source?, states?, variation? }` streams NDJSON: `plan`, `context`, `code` deltas, then
`done` (code, token usage, timings) or `error`. With `revise: { plan, code, feedback }` it skips planning and
asks the generator to update its previous code: the feedback is either a validation report (repair) or the
user's follow-up instruction. With `review: { plan, code }` it makes one guideline-review call instead (see
[Guidelines](#guidelines)).

## Image input

Attach a screenshot, mockup or sketch in the studio ("Attach image", or paste or drop it on the request box)
and the selected library rebuilds that screen. Text is optional with an image; without text the request is
"Rebuild the UI in the attached image."

- **How close to the image**: the image decides what is on screen and where (layout, structure, hierarchy,
  visible text). The library decides how it looks (components, tokens), so the screenshot's colors map to the
  nearest tokens and are never copied as raw values. Where the image breaks an active guideline (an unlabeled
  field, low contrast), the guideline wins. Photos and logos become placeholders built from library components.
- **Where it goes**: the planner and the generator both get the image, and so does every revision of that UI
  (repairs and follow-ups). The guideline review does not. "New" clears it.
- **Models**: every current Claude model reads images. With `openai-compat` it depends on the model (for
  example `llava` or `qwen2.5vl` on Ollama, `gpt-4o` and later on OpenAI). A model that can't read the image
  fails with "The model `<id>` couldn't read the image. Pick a provider with a vision model." and the server's
  own message.
- **Limits and privacy**: PNG, JPEG, WebP or GIF, up to 20 MB. The browser scales the long edge to 1568 px and
  re-encodes larger files as JPEG before upload; the API accepts up to 4 M base64 characters (about 3 MB). The server
  does not store or log images; the browser keeps the screenshot with the saved design.
- API: `image: { mediaType: "image/png" | "image/jpeg" | "image/webp" | "image/gif", data: "<base64>" }`.

## Fix an existing screen

Paste a screen's TSX into the studio's Code panel. It is checked and rendered at once, so you see what breaks the design
system. "Fix this screen" then rewrites it with the selected library, through the same planning, checks and repairs as a
new request. You can add an instruction ("and split it into tabs") or leave it empty.

- **What it keeps**: visible text, fields, actions, state, handlers and layout. Library components the file already
  imports stay available to the model. Your original is saved as v1 in the history, and a failed call leaves your code
  in the editor.
- **One file, on its own**: the preview can't load your app's modules, and generated components take no props. The model
  is told to use inline sample data there and to leave a comment with the original (`// was: useUsers() from "@/hooks/use-users"`),
  so wiring the screen back into your app is manual.
- **Limits**: 30,000 characters, because the rewritten file has to fit in the model's output limit. The code goes to the model
  provider with the first request; the server does not store or log it.
- API: `source: "<tsx>"` next to `prompt`, which may then be empty.

## Loading, empty and error states

With "Include loading, empty and error states" on, the generated component takes an optional `state` prop
(`"ready" | "loading" | "empty" | "error"`, default `ready`) and the preview gets a switch for it. In your app, pass the
real status: `<Orders state={query.isLoading ? "loading" : query.isError ? "error" : "ready"} />`.

- It works for a new request, for a pasted screen, and for a design you already have: turn it on and press Send.
- Every state is rendered and checked with axe, not only the normal one, and problems go into the same repair loop
  ("In the error state: ..."). After a manual edit only the state in view is checked again.
- The model may leave out a state that makes no sense, such as empty on a sign-in form.
- Off by default: the file gets longer, so a request takes more time and tokens.
- API: `states: true` on the first request and on revisions.

## Compare layouts

"Compare 3 layouts" writes three drafts of the same request at once, each with its own layout direction
(`lib/generate/variations.ts`: a focused column, two regions side by side, a compact overview), and shows them next to each
other. Only the draft you pick is checked and repaired, so the extra cost is two more first drafts, not three full turns.
All drafts go into the history, so you can go back to another one later. If one of the calls fails, the others are still
offered. It is for new requests only: an attached image or a pasted screen already decides the layout.
API: `variation: 0 | 1 | 2`.

## Your own components

"Your components" in the studio replaces the library with your own React, TypeScript and Tailwind components. Pick their folder,
and add the global stylesheet if it is somewhere else. The studio shows how many components it can use, which ones it left out
and why, and the import path it found (you can change it). After that everything works as with the built-in libraries: planning,
generation, type checks, repairs, the preview, comparing layouts and fixing a pasted screen.

- **Private:** the source code stays in your browser. The server and the model only get names, props, JSDoc descriptions,
  `@example`s and color names (`system` in the API). Your components are saved with each design and are part of its export file,
  since it can't render without them, so think of that before you share one.
- **How it is read:** the analysis worker uses the TypeScript compiler (`lib/system/read.ts`) and never runs the code. The code
  runs only in the sandboxed preview (`frame-system.html`), like generated code.
- **What components may import:** each other, and the packages in `lib/system/packages.ts` (Radix, Base UI, cva, clsx,
  tailwind-merge, lucide, cmdk, vaul, recharts and the others shadcn/ui uses). `lib/utils` (`cn`) and `hooks/use-mobile` are
  filled in when they are missing. A component that needs anything else is left out.
- **Colors:** `--color-*` in `@theme`, or shadcn's color names. Tailwind 3 style values (`--primary: 222 47% 11%`) are converted.

## Guidelines

Generated UI should follow UX guidelines as well as the component library. Guidelines shape structure,
behavior, hierarchy and wording only. The prompt says that the library's components, tokens and style rules
always win, so Carbon's or GOV.UK's look and component names never replace shadcn/ui or Mantine's. Among
guidelines the order is: pasted > repo custom > built-in > corpora.

| Source | Where it comes from | Default |
|---|---|---|
| Built-in rules | `guidelines/builtin.md`: 20 short rules written in this repo, each with an id (`ux-one-primary`, `ux-confirm-destructive`, …). Small enough to go into the prompt whole. | on |
| IBM Carbon | `pnpm vendor`: component usage and pattern pages of carbon-website | off |
| GOV.UK Design System | `pnpm vendor`: component and pattern pages | off |
| GitHub Primer | `pnpm vendor`: component and UI-pattern pages of primer/design | off |
| Repo custom | `guidelines/custom/*.md` (see the README there) | always used in the app |
| Pasted | A textarea in the studio's Guidelines menu: max 4000 characters, kept for the browser tab only (`sessionStorage`), sent with each request, never logged | used when present |

- **Corpora** need `pnpm vendor` and then `pnpm ingest` (with embeddings; `pnpm ingest --guidelines-only` runs
  just this part). Pages are split at H2/H3 headings into chunks of about 80 to 180 words and embedded with the
  configured provider. Without `data/guidelines/<source>/index.json` a corpus yields nothing and the server
  warns once; generation still works with the built-in rules. An index built with another embedding provider
  is refused like the component index: run `pnpm ingest` again.
- **Retrieval** runs after the planner. The query is the request plus each plan part and its components; each
  enabled source (and repo custom) returns its top 3 chunks above a minimum score, capped at 8 chunks and about
  2,500 tokens in total. Chunks go into the generator prompt under "Design guidelines", each with its id so
  findings can cite it. Pasted text is quoted user content under its own heading and cannot replace the
  system rules.
- **UX lint** (`lib/validate/ux-lint.ts`, on when built-in rules are on): `ux-one-primary` (several primary
  buttons side by side), `ux-confirm-destructive` (a destructive button that is neither inside a confirm
  dialog nor the trigger of one) and `ux-placeholder-label` (a placeholder with no visible label). Source `ux`.
- **Guideline review**: one structured-output model call that lists clear violations of the guidelines that
  were used, at most 5, each citing a guideline id from the list (findings with other ids are dropped).
  Source `guidelines`. It only runs on code that passed typecheck, lint, render and axe, is skipped on the last
  allowed attempt (its findings could not be repaired), and does not run when no guidelines are active. A
  review that fails (bad JSON, provider error) gives no findings and never fails the turn.
- **Problems versus guideline findings.** Mechanical problems (`typecheck`, `lint`, `render`, `axe`) decide
  success. Findings from `ux` and `guidelines` go through the same repair loop, but are counted apart and don't
  make a result fail. The studio shows `2 → 0 → 0 (guidelines: 0 → 1 → 0)`.

The studio's Guidelines menu has the switches for built-in rules, Carbon, GOV.UK and Primer, and the
pasted-text box (repo custom guidelines are always used); "Components and guidelines used" lists what shaped a result, with
links to the docs.

## Live preview

Generated code is untrusted, so it only runs inside `<iframe sandbox="allow-scripts">`: an opaque origin
that can't touch the app's DOM, cookies or storage (set `NEXT_PUBLIC_PREVIEW_URL`, ending in `/`, to serve the
frames from a separate domain as well). `pnpm preview:build` prebuilds a module registry per library (React,
`lucide-react` and the library's components) plus its styles. In the frame, esbuild-wasm compiles the TSX,
an error boundary catches render errors, and the library's providers are mounted (shadcn/ui: Tailwind browser
compiler, `TooltipProvider`, `Toaster`; Mantine: its stylesheet and `MantineProvider`). Code goes in and
results (rendered, compile error, runtime error) come back via `postMessage`. The page has
mobile/tablet/desktop viewports and a light/dark switch.

## Brand kit

Generated designs can look like your organization's product. The studio's Brand panel builds a kit: org
name, primary color, radius, body and heading fonts, a logo, and up to 8 images with a one-line label each.
The kit lives in the browser tab only (`sessionStorage`, key `dso-brand`); there are no accounts and no server
storage. To share a brand, "Export kit" downloads `<org>-brand-kit.json` and a teammate uses "Import kit". "Clear"
removes it.

- **How it applies**: generated code stays brand-neutral. It uses token names as before and imports `Logo`
  and `BrandImage` from the virtual module `@/brand`. The preview frame receives the kit by `postMessage`,
  overrides the library theme (shadcn: CSS variables for primary, ring, radius and fonts, light and dark;
  Mantine: a `createTheme` palette derived from the primary color, with `autoContrast`) and fills `@/brand`. Changing or clearing
  the kit re-skins existing designs without calling the model. A `<BrandImage name="x" />` whose image no
  longer exists renders a placeholder showing its name; `<Logo />` without a logo shows the org name (or a
  "Logo" placeholder when the name is empty). The heading font applies to elements that use `font-heading`.
- **What the model sees**: only the org name, whether there is a logo, and each image's name and label. Colors,
  fonts and image data never leave the browser. The labels are quoted as descriptions, not instructions.
  Without a kit the prompts are unchanged, so evals stay comparable.
- **Mantine color rule**: with a kit, the style rules tell the model to leave `color` unset on primary actions
  and accents so they take the brand color, and to use named colors only for meaning (red for danger, green
  for success, yellow for warning).
- **Contrast**: the text color on primary flips to black or white, whichever contrasts more, and the panel
  warns when the primary color has less than 3:1 contrast against white. With a kit, axe
  `color-contrast` violations are not sent to the model (it can't change the brand color), but the preview's
  status line still counts them.
- **Kit file**: JSON, `version: 1`, at most 2 MB. `name` up to 60 characters. `theme` has `primary` (`#rrggbb`),
  `radius` (`none`, `sm`, `md`, `lg`, `full`), `fontBody` and optional `fontHeading`, each either a built-in
  (`sans`, `serif`, `rounded`, `mono`) or a font file (`family` plus a data URL). Optional `logo` (`data`,
  `alt` up to 120 characters). `images`: up to 8 of `{ name, label, data }`, with unique lowercase names
  (`/^[a-z][a-z0-9-]{0,31}$/`) and labels up to 120 characters. All files are base64 `data:` URLs: images PNG,
  JPEG, WebP or GIF (the logo may also be SVG); fonts WOFF2, WOFF or TTF. Import validates everything and
  rejects other URLs, bad types, duplicates or oversize files with a message, leaving the current kit
  unchanged.
- **Export**: "Download .tsx" saves `Generated.tsx`; with a kit active, "Download brand.tsx" saves `brand.tsx`,
  which implements `@/brand` with the assets inline and exports the theme. Map `@/brand` to it (a `paths` entry
  in `tsconfig.json`), then wire the theme:
  - shadcn/ui: add the exported `brandCss` string after your shadcn theme CSS (a global stylesheet or a
    `<style>` tag in the root layout). It assumes a Tailwind v4 shadcn project with full-color tokens; if your
    `@theme` maps `--font-sans` to another variable (e.g. Geist), set the font there.
  - Mantine: pass `brandTheme` to `<MantineProvider theme={brandTheme}>`. With uploaded fonts, also add
    `brandFontCss` to a global stylesheet or `<style>` tag.
- **Limits**: the gallery and the evals ignore kits. The logo may be SVG; images may not. No custom icon sets
  (icons stay lucide or Tabler-style). A new tab starts without a kit until you import it.

## Validation and repair

Every result is checked in the browser before the user sees it as done:

- **Type check** (`lib/validate/typecheck.ts`): the TypeScript compiler runs in a Web Worker against the
  library's own declarations (emitted from the vendored shadcn/ui components, or `@mantine/core`'s) plus
  React's and lucide-react's types. `pnpm preview:build` packs them into
  `public/preview/build/<library>/types.json` (6 to 7 MB, about 1 MB gzipped, loaded on the first check).
- **Lint** (`lib/validate/lint.ts`): no raw colors (hex, `rgb()`, Tailwind palette classes like
  `text-red-500`), no bare HTML where the library has a component (`<button>`, `<input type="checkbox">`,
  `<table>`, …), only allowed imports, and a default export.
- **Render and accessibility**: the preview frame reports compile and runtime errors and runs axe-core on the
  rendered result. Serious and critical violations count as problems.
- **Network lockdown**: the frames are served with a CSP (`lib/preview-csp.ts`) that allows only their own
  scripts and styles, so generated code can't make requests. The app's own pages allow frames from this site only
  (`frame-src`), so code can't leave by navigating the frame, and `/api/generate` accepts only `application/json`, so code
  in the frame can't post to it. This matters most for imported designs, whose code can come from anyone.

If anything fails, the problems go back to the generator ("Validation found these problems…") and the
result is checked again, up to 3 repairs. The chat shows the problem count per attempt, for example `3 → 1 → 0`.
When no mechanical problem is left, UX lint and the guideline review also feed this loop (see
[Guidelines](#guidelines)).

## Studio

- Chat on the left, the generated code in the middle (editable: changes re-check and re-render after a short
  pause), the preview on the right.
- **Hover and mention**: hovering the preview outlines a component and labels it with its name, source
  line and literal props (`Button · line 23 · variant=outline`). "Pick elements", then click one or more
  to add them as chips (`@Button:23`) above the chat box; the next instruction goes to the model scoped
  to those elements and can refer to them by mention. The preview's copy of the code carries this data on
  each JSX element; the code you see is unchanged.
- **Components used**, with links to their docs and the planner's reason for each.
- **History**: a version per turn, "Save version" for manual edits, and restore.
- **My designs**: every design is saved in this browser (IndexedDB) with its chat, versions, screenshot, model and
  guideline switches. A reload continues where you were, "New" keeps the old design in the list, and the list reopens or
  deletes designs. A turn that is still running is saved when it ends.
- **Continue elsewhere**: "Export design" (under My designs) downloads `<title>.design.json`; "Import design" opens it in
  another browser as a new copy, ready for follow-ups. Viewing and editing need no access code. The file holds
  everything saved with the design, so anyone who gets it can read your requests and see the screenshot. Pasted
  guidelines and the brand kit are not in it (they are kept per tab; export the [brand kit](#brand-kit) separately).
- **Export**: copy the code or download `Generated.tsx` (plus `brand.tsx` with a [brand kit](#brand-kit)).
- **Library and model switchers.**
- **Access code** field when the server requires one (see below).

## Gallery and access

The public site doesn't need to spend your key:

- **Gallery (`/gallery`)**: saved runs of the full pipeline, each with the prompt, the plan, every attempt
  (draft and repairs) with the problems validation found, the code, and a live preview of the chosen attempt.
  It makes no model calls. Fill it with your key locally, then commit `data/gallery.json`:

  ```bash
  pnpm gallery                                          # 6 shadcn/ui and 3 Mantine eval queries
  pnpm gallery --library mantine --ids users-table,faq  # more eval queries by id
  pnpm gallery --library shadcn --prompt "A kanban board with three columns"
  pnpm gallery --library shadcn --ids login --brand eval/brand-kits/quillo.json  # with a brand kit loaded
  ```

  Runs with the same id are replaced, so re-running refreshes them.
- **Access code for live generation**: with `ACCESS_CODE` set, `/api/generate` only answers requests that
  carry that code (`x-access-code`; the studio asks for it and keeps it for the tab only). Without
  `ACCESS_CODE`, live generation is open locally and off on Vercel, where the studio points visitors to the
  gallery. Code checks come after the rate limit, so guessing is rate-limited too. Share the code with the
  people you want to try it, for example a recruiter.

## Deploy

The app deploys to Vercel as is. `vercel.json` vendors both libraries and the guideline pages and runs `pnpm ingest` before
`pnpm build`, so the search index and `data/guidelines/` ship with the app (`./data/**` is traced into the functions); the serverless functions carry only the linux-x64 ONNX
runtime for query embeddings (under 100 MB), and the embedding model downloads to `/tmp` on a cold start.

1. In Vercel, **Add New → Project** and import this repository (framework preset: Next.js; the build and
   install commands come from `vercel.json`).
2. Add environment variables (Settings → Environment Variables):
   - `CHAT_PROVIDER=anthropic`, `CHAT_MODEL=<model id>`, and `CHAT_API_KEY` as a **Sensitive** variable.
   - `ACCESS_CODE` (Sensitive) if you want live generation for people you give the code to. Leave it out for a
     gallery-only site: then the deployment makes no model calls at all, and `CHAT_*` can stay unset.
   - `RATE_LIMIT_PER_10_MIN` and `RATE_LIMIT_PER_DAY` (defaults 40 and 1000 requests to `/api/generate`).
     A turn makes up to 7 model calls: the first draft, up to 3 repairs and a guideline review after each of the
     first 3 attempts. Each review counts as a request.
3. **Cap the key**: create a separate API key for the deployment in a workspace of its own in the Claude
   Console, and set a monthly spend limit on that workspace. The rate limit is in memory per server
   instance, so the spend limit is the hard cap.
4. Run `pnpm gallery` locally and commit `data/gallery.json`, so the public site has runs to show.
5. Deploy. Preview deployments get Vercel's deployment protection by default; turn it off for production
   only if the demo should be public.

## Eval

`eval/queries.json` holds 20 realistic UI requests with the components each should use, per library.
Mantine's expected lists were written by hand; Mantine core has no chart or calendar, so those queries
expect the nearest core components.

`pnpm eval:retrieval [--library mantine]` prints recall@5 per query and overall for the configured embedding
provider, saves `eval/results/retrieval-<library>-<provider>.json`, and rebuilds
`eval/results/retrieval-<library>.md` with one column per provider run so far. To compare providers, change
`EMBED_*`, then `pnpm ingest` and `pnpm eval:retrieval` again.

`pnpm eval:retrieval --guidelines` does the same for guidelines: `eval/guideline-queries.json` lists about 12
requests with the guideline pages each should retrieve per source; it prints recall@3 per source and writes
`eval/results/guidelines-retrieval.md`. It needs `pnpm ingest` with embeddings.

`pnpm eval:generation [--library mantine]` runs the planner and generator for each query with the configured
chat provider, then the same checks as the app (lint, type check, render and axe in headless Chromium) and up
to 3 repairs (`--retries N`, `--limit N`). It records first-pass and final success, average repairs, component
recall and precision against the expected components, imports that don't exist, tokens and latency
(`eval/results/generation-<library>.md`, one row per provider and guideline setting; run it once per `CHAT_*` setting to compare two
models, for example Claude and a local Ollama model). `pnpm eval:render` renders that code in the real preview
frame in headless Chromium and counts what renders (`eval/results/render.md`).

`--guidelines off|builtin|builtin,carbon,govuk,primer` picks the guideline setting (default: built-in only).
`off` means no guidelines at all, repo custom ones included, so it is a true baseline; other settings include
the repo custom files, and the run records which it used. First-pass and final success keep counting mechanical
problems only, so they compare across settings. The same yardstick applies to every setting: after the final
attempt the eval runs UX lint plus a review against the built-in rules, and adds columns for UX lint findings
(first and final attempt) and review findings (final).

Results so far:

- **Preview runtime:** all 166 shadcn/ui examples that use only allowed imports render, and all 244 Mantine
  demos that ingest keeps (`pnpm eval:render --examples`, `eval/results/render-examples.md`).
- **Accessibility of the libraries themselves:** axe finds serious or critical issues in the libraries' own
  examples. shadcn/ui: mostly `color-contrast` (13) and `button-name` (13, icon-only buttons without a label).
  Mantine: 106 of 244 demos, mostly `color-contrast` (80: the default filled shade 6 and `c="dimmed"` text
  miss WCAG AA on white), then `aria-input-field-name` (15) and `button-name` (9). The Mantine prompt tells the
  model to use shade 8 and `gray.7` for that reason.
Real-model results (generation 2026-12-23; Claude Sonnet 5.5 for chat, local all-MiniLM-L6-v2 for
embeddings, built-in guidelines; files in `eval/results/`):

| | shadcn/ui | Mantine |
|---|---:|---:|
| Retrieval recall@5 (search alone; 2026-12-22, after the search changes below) | 0.535 | 0.404 |
| Generation: first-pass success | 25% | 25% |
| Generation: final success (up to 3 repairs) | 95% (19/20) | 100% (20/20) |
| Average repairs | 1.15 | 1.60 |
| Component recall / precision | 0.85 / 0.48 | 0.90 / 0.21 |
| Renders in the preview frame (`pnpm eval:render`, 2026-12-21) | 19/20 | 19/20 |
| Tokens and seconds per query | 52k, 65 s | 68k, 81 s |

- **Search alone is weak, the planner is not.** Recall@5 from embeddings alone was 0.358 (shadcn) and 0.386
  (Mantine): generic parts such as `button`, `card` and `label` rarely ranked in the top 5 for a whole-screen
  request. Three changes raised it to 0.535 and 0.404: the query is also split into its parts ("email", "a sign
  in button") and each component scores the average of its similarity to the whole query and to its best part;
  components used in the top 3 hits' examples get credit (`label` from `input`); and shadcn records get common
  UI words (`lib/ingest/shadcn-keywords.json`, like Mantine's own search tags). On 8 new requests written after
  tuning, shadcn went from 0.25 to 0.49. Mantine gains less: its 100+ components crowd the top 5.
  Final success rose from 85% (shadcn) and 90% (Mantine) on 2026-12-21 to 95% and 100%; that run predates
  both these changes and the 16,000-token generator limit, so the gain is not search alone. The planner, which
  sees the whole catalog with search hints, reaches 0.85 to 0.90 component recall. Low precision means the model uses more components than the expected list, mostly reasonable extras.
- **The repair loop does the work.** Only a fifth to a quarter of drafts are clean; three repairs take that to
  95 to 100%. The commonest first-pass problems are type errors on component props and axe findings.
- **Weakest cases.** The 16,000-token generator limit fixed `project-tabs`, which failed in both libraries
  in the 2026-12-21 run (the file was cut off at 8,000 tokens). Unresolved after 3 repairs: shadcn `chat` (a
  bare `<textarea>`; `Textarea` and `ScrollArea` not used). Mantine `booking` passed with one guideline finding
  left (no confirm step on cancel). Lowest component recall: Mantine `editor-toolbar` (0.33, plain buttons
  instead of `ActionIcon` and `SegmentedControl`), shadcn `dashboard-kpis` (0.50, no `Chart`) and `save-toast`
  (0.50, no `Sonner`). One Mantine guideline review reply had no JSON after a retry; that run went on without it.
- **Guideline retrieval** (`pnpm eval:retrieval --guidelines`, recall@3): Carbon 0.83, GOV.UK 0.67, Primer 0.46.
- **Image input** works with Claude Sonnet 5.5: a screenshot of a sign-up card (name, email, plan select, terms
  checkbox, button) planned the matching `card`, `field`, `input`, `native-select`, `checkbox` and
  `button`, read every label and placeholder, and streamed the file in 16 s. One manual call, not an eval set.
- **Gallery** (`data/gallery.json`, 17 runs, all clean after at most 3 repairs): the default 6 shadcn/ui and 3
  Mantine queries, `project-tabs` in both libraries with the 16,000-token limit (now passing), and 6 runs with
  the fictional Quillo kit in `eval/brand-kits/quillo.json` (login, pricing, settings and a landing hero for
  shadcn/ui; login and pricing for Mantine). Every branded run imports `Logo` from `@/brand`, three use the
  kit's hero image, and the preview shows the kit's teal, round corners and serif headings.
- **Click-to-edit vs. guideline review.** In the demo recording, "Rename it to Update" was applied, then the
  guideline review flagged "Update" as inconsistent with the card's "save" wording and the repair renamed it back
  to "Save changes". Fixed since: the studio now sends the user's follow-up instructions to the review and to the
  repair. In a check with the same rename, the review without them said to rename the button back; with them it said
  to change the toast and hint to "update" instead, and 3 of 3 repairs kept "Update".
- Not measured yet: a second chat provider (for example a local Ollama model) for a provider comparison, and
  generation with guidelines off versus on.

## Known limits

- `esbuild.wasm` is about 14 MB and each type bundle 6 to 7 MB (each loaded once, then cached).
- Hover and mention only find elements whose component passes unknown props through to the DOM (most of both
  libraries do). The scope is an instruction to the model, not enforced; check the diff in History.
- Some axe findings come from the library's defaults (see the results above), so the repair loop can spend its
  retries on them.
- The guideline reviewer is a model grading model output, usually the same model that wrote it, so it shares
  that model's blind spots. A yardstick review that fails reads as 0 findings, which flatters that run.
- A corpus whose index is missing gives no guidance, with one server warning; run `pnpm vendor` and
  `pnpm ingest`.
- Fixing an existing screen has only been tested with a fake model, so how faithfully a real model keeps behavior is
  unmeasured. Compare the result with v1 before you use it.
- Loading, empty and error states have only been tested with a fake model; the evals and the gallery don't use them.
- Comparing layouts has only been tested with a fake model, so how much the three drafts really differ is unverified.
- Your own components have only been tested with a fake model. They can't use `next/*`, images, CSS modules, a Tailwind 3 config
  file or plain JavaScript, and they run with the package versions of this app. The limits are 300 files, 1.5 MB and 150 components.
- A CSS error in an uploaded stylesheet, other than an unknown class in `@apply`, shows as a runtime error in the preview.
- Image input was checked with one real call, not an eval set, so how well screenshots map to components in
  general is unverified.
- An image request that fails for any reason shows the "pick a vision model" hint, since a missing-vision error
  can't be told apart from other errors reliably.
- The rate limit is in memory per server instance (see [Deploy](#deploy)).
- Designs are saved in one browser only; clearing its site data deletes them. Export the ones you want to keep (no
  server database, by design).
- The `form` component has no Radix docs page upstream, so its record has no description.
- `openai-compat` embeddings ignore document/query `kind`; models that want prefixes (nomic, bge) lose a little
  recall.
- Mantine's components outside `@mantine/core` (charts, dates, notifications, spotlight) are not ingested.
- The library's own dependencies (radix-ui, cmdk, recharts, …) are installed at the versions shadcn's app uses
  at the pinned commit.

## What's next

- Run the generation eval with a second provider (a local Ollama model) and publish the comparison.
- Compare embedding providers (local, Voyage, Ollama) on recall@5 for both libraries.
- A strict, shared rate limit (Vercel Firewall rule or a small KV store) for a public demo.
- More Mantine packages (`@mantine/dates`, `@mantine/charts`) through the same ingestion path.
- An image eval: screenshots of known screens with their expected components, scored like the text queries.
- Enforce click-to-edit scope by diffing the model's reply against the selected element's line range.

## License

The project's own code is [MIT licensed](LICENSE). Component data and guideline text derived from other projects
keep their original licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

shadcn/ui and Mantine are MIT licensed; their licenses are copied to `vendor/shadcn/LICENSE.md` and
`vendor/mantine/LICENSE` by `pnpm vendor`.

Guideline pages are vendored by `pnpm vendor` into `vendor/guidelines/<source>/` with each repo's LICENSE; chunks
of them are retrieved into prompts and shown in the studio with a link to the original page.

- IBM Carbon (carbon-design-system/carbon-website): Apache License 2.0. The repo has no NOTICE file; the
  vendored copy keeps its LICENSE.
- GOV.UK Design System (alphagov/govuk-design-system): MIT. Contains public sector information licensed under
  the Open Government Licence v3.0.
- GitHub Primer (primer/design): MIT.

Material Design and Shopify Polaris are left out: Material's guidelines are not in an open repo, and Polaris's
license limits use to Shopify apps.
