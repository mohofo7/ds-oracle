# UX guidelines in generation — design

Date: 2026-12-17. Status: draft for approval.

## Intent

Today the generated UI follows the component library (right components, token colors, labels, contrast) but
nothing tells the model, or checks, whether it is *good UI*: clear hierarchy, one primary action, destructive
actions confirmed, empty and error states, sensible form layout, clear wording. The owner wants generated UI to
follow UI/UX guidelines and patterns **while** following the design system.

Why it matters for this project's three goals:

- **Tool they use**: better screens out of the box.
- **Learning RAG**: a second retrieval corpus (guidance, not components), with chunking, cross-source retrieval
  and its own recall eval.
- **Learning evals**: a "guidelines followed" score, with guidelines on versus off, per provider.

## Goals

1. Four switchable guideline sources plus custom guidelines that are always used:
   - **Built-in rules** (on/off): a short rule set written in this repo, drawn from well-known sources
     (Nielsen's heuristics, form and button guidance).
   - **IBM Carbon** (on/off), **GOV.UK Design System** (on/off), **GitHub Primer** (on/off): their usage and
     pattern docs, vendored at a pinned commit, chunked, embedded and retrieved per request.
   - **Custom guidelines**, always on when present, from two places:
     - Markdown files in the repo, `guidelines/custom/*.md`, ingested and retrieved like a corpus. They work on
       the deployed site and in the eval.
     - Text pasted in the studio, kept for the browser tab only, sent with each request.
2. Guidelines shape generation: the relevant guidance goes into the generator prompt.
3. Guidelines are checked and repaired (approach C, chosen by the owner):
   - a **guideline review** model call reports violations of the guidelines that were used, and
   - **deterministic UX lint rules** for the built-in rules that code can check.
   Both feed the existing repair loop next to type check, lint, render and axe problems.
4. The studio shows which guidelines shaped a result and why it was flagged.
5. The eval measures guideline adherence and can compare settings (on versus off, source by source) and providers.

## Non-goals

- No database, no accounts, no saved per-user guidelines (spec ground rule). Pasted guidelines are tab-only.
- No guideline editor in the app; repo custom guidelines are edited as files.
- No visual-style transfer from Carbon, GOV.UK or Primer (their colors, type, spacing scale, components).
- No Material Design (guidelines not in an open repo) and no Shopify Polaris (license limits use to Shopify
  apps).
- No new component library.

## Anti-goals (failure even if it "works")

- Output starts to look like Carbon or GOV.UK instead of shadcn/ui or Mantine, or uses their component names.
- Guidance bloats the prompt so component correctness drops: first-pass success with guidelines on must not
  fall materially below off (the eval shows this).
- The repair loop burns its 3 repairs on subjective nitpicks instead of real problems.
- Pasted text leaks into logs, or becomes a way to run up the owner's key without the access code.

## Constraints

- Keys server-side only, never logged; generated code runs only in the sandboxed frame (unchanged).
- Same embedding provider and index checks as components: a guideline index built with another provider fails
  with "run pnpm ingest".
- Deploys on Vercel as today: guideline vendoring and ingest run in the build (`vercel.json`).
- `/api/generate` keeps its rate limit and access code; every new model call goes through it.
- Licenses verified 2026-12-17 from each repo's LICENSE at HEAD:
  - `carbon-design-system/carbon-website`: Apache 2.0 (keep LICENSE and any NOTICE with the vendored copy).
  - `alphagov/govuk-design-system`: MIT for the repo; GOV.UK content is published under the Open Government
    Licence v3, which needs an attribution line. Credit both in the README.
  - `primer/design`: MIT.

## Approaches considered

| | What | Trade-off |
|---|---|---|
| A | Retrieve guidance into the prompts only; eval grades adherence | Smallest; nothing in the app enforces it |
| B | A + one guideline-review model call per attempt, findings join the repair loop | Enforced and visible; one more call per attempt; review is model judgment |
| **C (picked)** | B + deterministic UX lint rules for the checkable built-in rules | Reliable, free checks for the clear cases; per-library lint code |

The owner picked C.

## Design

### 1. Sources on disk

```
guidelines/
  builtin.md              # the built-in rules, written by us (in git)
  custom/*.md             # owner's custom guidelines (in git; empty dir with a README to start)
vendor/guidelines/        # gitignored, from pnpm vendor
  carbon/  govuk/  primer/
data/guidelines/          # from pnpm ingest
  <source>/chunks.json  <source>/index.json
```

- `scripts/vendor-guidelines.sh` (run by `pnpm vendor`) sparse-clones each repo at a pinned commit, like
  `scripts/vendor.sh`:
  - Carbon: `src/pages/components/*/usage.mdx` and `src/pages/patterns/**` (about 60 pages).
  - GOV.UK: `src/components/*/index.md` and `src/patterns/*/index.md` (about 70 pages).
  - Primer: `content/components/**` and `content/ui-patterns/**` (about 100 pages).
  - plus each LICENSE.
- **Built-in rules** (`guidelines/builtin.md`): about 15 to 25 rules, each a heading with a stable id
  (`ux-one-primary`, `ux-confirm-destructive`, `ux-empty-state`, `ux-error-state`, `ux-label-above-input`,
  `ux-button-verb`, `ux-group-related-fields`, …), one or two sentences each, and a source line. Small enough to
  go into the prompt whole when on (no retrieval).

### 2. Ingestion (`pnpm ingest`)

Extends the existing script; `--guidelines-only` runs just this part.

- Parse each page: drop front matter, imports, JSX/MDX components, Nunjucks tags, code blocks and sections
  about implementation (headings like "Code", "How to use the Nunjucks macro", "Accessibility" stays).
- Chunk by H2/H3 section. A chunk record: `{ id, source, page, heading, text, url }`, where `url` is the public
  docs page. Very short sections merge into the previous one; long ones split at paragraphs (target 80 to 180
  words, because the default local embedding model, MiniLM, reads only about 256 tokens).
- Embed `page title + heading + text` with the configured embedding provider. Write
  `data/guidelines/<source>/chunks.json` and `index.json` (same format and provider check as components).
- Custom repo files go through the same path as source `custom` (H2/H3 chunks, `url` empty).
- Guidelines are library-independent: one index per source, shared by shadcn/ui and Mantine.

### 3. Request and settings

`POST /api/generate` body gains:

```ts
guidelines?: {
  builtin: boolean;                                  // default true
  sources: ("carbon" | "govuk" | "primer")[];        // default []
  custom?: string;                                   // pasted text, max 4000 chars
}
```

Repo custom guidelines are used whenever `data/guidelines/custom` exists. Defaults (my call): built-in on,
corpora off, so cost and prompt size stay as today until the owner opts in.

### 4. Retrieval

After the planner, so the query knows what the UI contains:

- Query = the request plus each plan part's name and purpose and its component titles ("Delete account:
  lets the user remove their account permanently (Alert Dialog, Button)").
- Search each enabled source (and `custom`) with the existing cosine search; take the top 3 per source above a
  minimum score, then cap the total at 8 chunks and about 2,500 tokens.
- Name boost: when a chunk's page is a component of the same kind as a planned component (Carbon "Modal" for
  `dialog`/`alert-dialog`), add a small boost. A small hand-written alias map per source covers this.
- The `context` event gains `guidelines: { id, source, page, heading, url }[]`. Revise and repair turns send the
  same settings, and retrieval is deterministic for the same request and plan, so the same guidelines are
  used across attempts.

### 5. Prompt

The generator system prompt gets a **Design guidelines** section after the style rules:

- Precedence, stated in the prompt: the library's components, tokens and style rules always win; guidelines
  apply to structure, behavior, hierarchy and wording, never to visual style or component choice from another
  system. Among guidelines: pasted custom > repo custom > built-in > corpora.
- Each guideline appears with its id (`carbon/modal#when-to-use`, `ux-confirm-destructive`), so findings and
  the UI can cite it.
- The pasted text goes in as quoted user content under its own heading ("The user's own guidelines"), never as
  system rules beyond the precedence line.

The planner is unchanged (my call: guidance is about how to build each part, which is the generator's job; the
plan's reasons stay about components).

### 6. Checks

**Deterministic UX lint** (in `lib/validate/lint.ts`, on when built-in rules are on), with tests per library:

- `ux-one-primary`: more than one primary button (shadcn: `Button` with no variant or `variant="default"`;
  Mantine: `Button` with no variant or `variant="filled"`) among the children of one container element.
- `ux-confirm-destructive`: a destructive button (shadcn: `variant="destructive"`; Mantine: `color` red) that
  is not inside an `AlertDialog`/`Dialog` (shadcn) or `Modal` (Mantine) and is not the trigger that opens one.
- `ux-placeholder-label`: a text input with a placeholder but no visible label (axe accepts some of these).

These report as a new `source: "ux"` with their rule id. They count as guideline findings, not as
mechanical problems: they don't block the review, and they're shown with the guideline findings.

**Guideline review** (new model call):

- Runs on an attempt only when the mechanical checks (type check, lint, render, axe) found nothing, so it never
  reviews broken code and adds at most one call per attempt. It is skipped on the last allowed attempt, whose
  findings could not be repaired anyway.
- Structured output (`completeJson`, zod): `{ findings: { guideline: string, line?: number, message: string }[] }`,
  at most 5 findings, only clear violations of the listed guidelines, each citing a guideline id from the list.
  Findings with an unknown id are dropped.
- Findings become problems with a new `source: "guidelines"` and go through `repairFeedback` like the others.
- Endpoint: a `review: { plan, code }` mode on `POST /api/generate`, so it shares the rate limit and access
  code. It returns one `review` NDJSON event. The studio and `eval/run.ts` call it.
- When no guidelines are on (built-in off, no corpora, no custom), there is no review call.

**Problems versus guideline findings.** Mechanical problems (`typecheck`, `lint`, `render`, `axe`) decide
success, as today. Guideline findings (`ux`, `guidelines`) are repaired in the same loop, but are counted and
shown separately. A result with only guideline findings left is not a failure: the studio says "No problems
found. 2 guideline findings left." The loop ends when both lists are empty or the 3 repairs are used up.

The repair loop stays at 3 repairs. A turn's worst case grows from 4 to 7 model calls (draft, 3 repairs, and a
review after each of the first 3 attempts). The rate limit defaults stay; the README's rate-limit note is
updated.

### 7. Studio

- A **Guidelines** menu next to the library and model switchers: checkboxes for Built-in rules, Carbon,
  GOV.UK, Primer; the number of repo custom guideline files (read-only); a "Your guidelines" textarea (4,000
  chars, kept in `sessionStorage` like the access code).
- The **Components used** panel becomes **Components and guidelines used**: guidelines grouped by source, each
  with page, heading and a link to the docs.
- The attempts line splits problems by kind, e.g. `3 → 1 → 0 (guidelines: 2 → 0 → 0)`, and each problem
  shows its guideline id.
- The gallery stores the guideline settings and the guidelines used per entry (`pnpm gallery --guidelines
  builtin,carbon`), and shows them.

### 8. Eval

- `pnpm eval:generation --guidelines off|builtin|builtin,carbon,…` (default: the app default, built-in on).
  The setting is part of the run's key, so the markdown table gets one row per provider and setting. In the eval,
  `off` means no guidelines at all, repo custom ones included, so it is a true baseline; other settings include
  the repo custom guidelines, and the run records which custom files it used. (In the app, repo custom guidelines
  are always used.)
- First-pass and final success keep counting mechanical problems only, so they compare fairly across settings.
- **Guideline score, the same yardstick for every setting**: after the final attempt, the eval runs the UX lint
  rules plus a guideline review against the **built-in rules** only, whatever the run used. New columns:
  UX lint findings (first and final), review findings (final), and first-pass and final success as today.
  This makes "off" versus "on" comparable.
- **Guideline retrieval eval**: `eval/guideline-queries.json`, about 12 requests with the guideline pages each
  should retrieve per source. `pnpm eval:retrieval --guidelines` prints recall@3 per source. (My call; it's the
  RAG-learning half and is small.)
- Known limit, written in the README: the reviewer is a model judging model output, usually the same model.
  `REVIEW_*` env vars to use a different model are left for later.

### 9. Docs and deploy

- README: a Guidelines section (sources, switches, precedence, custom files, pasted text), license and
  attribution lines (Carbon Apache 2.0, GOV.UK MIT + OGL v3, Primer MIT), the review step in the architecture
  diagram, the new eval columns.
- `vercel.json` build already runs `pnpm vendor` and `pnpm ingest`; check the guideline vendoring fits the build
  time and that `data/guidelines` ships with the functions.

## Decided by the owner

- Make generated UI follow UX guidelines while following the design system.
- Sources: built-in rules and the corpora each switchable; custom guidelines always used.
- Corpora: Carbon, GOV.UK and Primer, each its own switch.
- Custom guidelines both as repo files and pasted in the studio.
- Approach C: prompt + guideline review in the repair loop + deterministic UX lint rules.

## My calls (open to change)

- Defaults: built-in on, corpora off.
- Retrieval after the planner, generator-only guidance; planner unchanged.
- Review only on attempts that pass the mechanical checks; max 5 findings.
- Review as a mode of `/api/generate`.
- Eval yardstick = built-in rules for every setting; guideline retrieval recall@3 eval.
- The three UX lint rules listed; the rest of the built-in rules are checked by the review only.
- Guideline findings are counted apart from mechanical problems and don't make a result fail; success in the app
  and the eval stays mechanical.
- UX lint findings are their own source (`ux`) and don't block the review.
- No review on the last allowed attempt (worst case 7 model calls per turn); rate-limit defaults unchanged.
- Eval `--guidelines off` excludes repo custom guidelines too; the app always uses them.
- Chunks of 80 to 180 words, to fit the default embedding model.

## Left to the builder

- Exact wording of `guidelines/builtin.md` and the review prompt.
- Parsing details per source (MDX components, Nunjucks), chunk sizes within the target, score threshold.
- The alias map for the name boost.
- UI details of the Guidelines menu within the studio's existing style.
- Which expected pages go in `eval/guideline-queries.json`.
